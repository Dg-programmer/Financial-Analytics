import express from 'express'
import { calculate } from '../shared/finance.js'
import { explainScenario } from './assistant.js'
import { currencies, sampleIssuers } from './catalog.js'
import { scenariosCsv } from './reports.js'

const fields = Object.freeze({
  tvm: ['solveFor', 'pv', 'fv', 'pmt', 'rate', 'periods', 'frequency', 'timing'],
  bond: ['solveFor', 'faceValue', 'couponRate', 'yieldRate', 'years', 'frequency', 'marketPrice'],
  equity: ['dividend', 'growthRate', 'requiredReturn'],
  returns: ['returns', 'periodsPerYear'],
})

class HttpError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

function asObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function calculateInput(tool, value) {
  if (!Object.hasOwn(fields, tool)) throw new HttpError(400, 'Choose time value, bonds, equity, or returns.')
  if (!asObject(value)) throw new HttpError(400, 'Enter the calculation inputs.')
  return Object.fromEntries(fields[tool].filter((name) => Object.hasOwn(value, name)).map((name) => [name, value[name]]))
}

function issuerInput(value) {
  if (!asObject(value)) throw new HttpError(400, 'Enter a company profile.')
  const name = typeof value.name === 'string' ? value.name.trim() : ''
  const currency = value.currency
  if (name.length < 2 || name.length > 80 || /[\x00-\x1f\x7f]/.test(name)) {
    throw new HttpError(400, 'Use a company name of 2 to 80 printable characters.')
  }
  if (!currencies.includes(currency)) throw new HttpError(400, 'Choose INR, USD, or EUR.')
  const bond = calculateInput('bond', value.bond)
  const equity = calculateInput('equity', value.equity)
  const returns = calculateInput('returns', value.returns)
  calculate('bond', bond)
  calculate('equity', equity)
  calculate('returns', returns)
  return { name, currency, bond, equity, returns }
}

function embedUrl(value) {
  try {
    const url = new URL(value)
    return url.origin === 'https://app.powerbi.com' && url.pathname === '/view' && url.searchParams.has('r')
      ? url.href : null
  } catch {
    return null
  }
}

function createChatQuota() {
  const buckets = new Map()
  return (visitor) => {
    const now = Date.now()
    for (const [id, bucket] of buckets) {
      if (bucket.end <= now) buckets.delete(id)
    }
    const bucket = buckets.get(visitor) ?? { used: 0, end: now + 60_000 }
    if (bucket.used >= 10 || (!buckets.has(visitor) && buckets.size >= 1_000)) return false
    bucket.used += 1
    buckets.set(visitor, bucket)
    return true
  }
}

export function chatHistoryInput(value) {
  if (value === undefined) return []
  if (!Array.isArray(value) || value.length > 6 || value.length % 2 !== 0) {
    throw new HttpError(400, 'Send up to three completed chat exchanges.')
  }
  return value.map((message, index) => {
    const role = index % 2 === 0 ? 'user' : 'assistant'
    const maximum = role === 'user' ? 500 : 1_200
    const text = asObject(message) && typeof message.text === 'string' ? message.text.trim() : ''
    if (message?.role !== role || !text || text.length > maximum) {
      throw new HttpError(400, 'Chat history must alternate between a question and its reply within the length limits.')
    }
    return { role, text }
  })
}

export function createApp({ store, gemini, powerBiEmbedUrl, fetcher } = {}) {
  const app = express()
  const quota = createChatQuota()
  const geminiEnabled = Boolean(gemini?.key?.trim())
  const allIssuers = () => [...sampleIssuers, ...store.issuers]
  app.disable('x-powered-by')
  app.use('/api', express.json({ limit: '32kb' }))
  app.use('/api', (_request, response, next) => {
    response.set('cache-control', 'no-store')
    response.set('x-content-type-options', 'nosniff')
    next()
  })

  function scenario(body) {
    if (!asObject(body)) throw new HttpError(400, 'Send calculation inputs as JSON.')
    const { tool, issuerId } = body
    if (typeof tool !== 'string') throw new HttpError(400, 'Choose a calculation tool.')
    const issuer = allIssuers().find(({ id }) => id === issuerId)
    if (!issuer) throw new HttpError(404, 'Select a company in the workspace.')
    const inputs = calculateInput(tool, body.inputs)
    const result = calculate(tool, inputs)
    return { tool, issuer, inputs, result }
  }

  app.get('/api/health', (_request, response) => response.json({ status: 'ok' }))
  app.get('/api/config', (_request, response) => response.json({
    geminiEnabled,
    powerBiEmbedUrl: embedUrl(powerBiEmbedUrl),
    powerBiProjectUrl: '/power-bi.zip',
    csvUrl: '/api/reports/scenarios.csv',
  }))
  app.get('/api/issuers', (_request, response) => response.json({ issuers: allIssuers() }))
  app.post('/api/issuers', async (request, response) => {
    response.status(201).json({ issuer: await store.createIssuer(issuerInput(request.body)) })
  })
  app.put('/api/issuers/:id', async (request, response) => {
    if (!store.issuers.some(({ id }) => id === request.params.id)) throw new HttpError(404, 'Select a custom company to edit.')
    response.json({ issuer: await store.updateIssuer(request.params.id, issuerInput(request.body)) })
  })
  app.post('/api/calculate', async (request, response) => {
    const { tool, issuer, inputs, result } = scenario(request.body)
    if (request.body.save !== true) return response.json({ result })
    const saved = await store.saveScenario({
      tool, issuerId: issuer.id, issuerName: issuer.name, currency: issuer.currency, inputs, result,
    })
    response.status(201).json({ result, scenario: saved })
  })
  app.get('/api/history', (_request, response) => response.json({ history: store.history }))
  app.get('/api/reports/scenarios.csv', (_request, response) => {
    response.set({
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': 'attachment; filename="cash-flow-scenarios.csv"',
    }).send(scenariosCsv(store.history))
  })
  app.post('/api/chat', async (request, response) => {
    const question = typeof request.body?.question === 'string' ? request.body.question.trim() : ''
    if (!question || question.length > 500) throw new HttpError(400, 'Enter a question of up to 500 characters.')
    const history = chatHistoryInput(request.body?.history)
    const data = scenario(request.body)
    if (geminiEnabled && !quota(request.ip ?? 'local')) {
      throw new HttpError(429, 'Wait a minute before sending another Gemini question.')
    }
    response.json(await explainScenario({ ...data, question, history }, gemini, fetcher))
  })

  app.use('/api', (_request, _response, next) => next(new HttpError(404, 'This API route was not found.')))
  app.use((error, _request, response, _next) => {
    const status = error instanceof HttpError ? error.status : error instanceof RangeError ? 422 :
      [400, 413, 415].includes(error.status) ? error.status : 500
    const message = status === 500 ? 'Cash Flow Lab could not complete this request.' :
      error.type === 'entity.parse.failed' ? 'Send valid JSON.' :
      error.type === 'entity.too.large' ? 'This request is too large.' : error.message
    if (status === 500) console.error(error.message)
    response.status(status).json({ error: message })
  })
  return app
}
