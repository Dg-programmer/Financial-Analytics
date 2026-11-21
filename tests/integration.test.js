import assert from 'node:assert/strict'
import { mkdtemp, rm, rmdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { calculate } from '../shared/finance.js'
import { explainScenario, geminiConfig } from '../server/assistant.js'
import { sampleIssuers } from '../server/catalog.js'
import { scenarioColumns, scenariosCsv } from '../server/reports.js'
import { createStore } from '../server/storage.js'

test('concurrent company and scenario saves survive a server restart', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'cash-flow-lab-test-'))
  try {
    const store = await createStore(directory)
    const { name, currency, bond, equity, returns } = sampleIssuers[0]
    const [first, second] = await Promise.all([
      store.createIssuer({ name, currency, bond, equity, returns }),
      store.createIssuer({ name: 'Custom Company B', currency, bond, equity, returns }),
    ])
    assert.notEqual(first.id, second.id)
    await store.updateIssuer(first.id, { name: 'Revised Company', currency, bond, equity, returns })
    const result = calculate('bond', bond)
    const row = await store.saveScenario({
      tool: 'bond', issuerId: first.id, issuerName: 'Revised Company', currency, inputs: bond, result,
    })
    const restarted = await createStore(directory)
    assert.equal(restarted.issuers[0].name, 'Revised Company')
    assert.equal(restarted.issuers.length, 2)
    assert.deepEqual(restarted.history, [row])
  } finally {
    await rm(join(directory, 'workspace.json'), { force: true })
    await rmdir(directory)
  }
})

test('Power BI CSV contains calculated scenario data and protects text formulas', () => {
  const issuer = sampleIssuers[0]
  const inputs = { ...issuer.bond, yieldRate: 10 }
  const result = calculate('bond', inputs)
  const csv = scenariosCsv([{
    id: 'sample', createdAt: '2026-11-21T10:00:00.000Z', tool: 'bond',
    issuerName: '=Company "A"', currency: issuer.currency, inputs, result,
  }])
  const [header, row] = csv.trimEnd().split('\r\n')
  assert.equal(header, scenarioColumns.join(','))
  assert.ok(row.includes('"' + "'=Company " + '""A"""'))
  assert.ok(row.includes(String(result.primary.value)))
  assert.equal(scenariosCsv([]), scenarioColumns.join(',') + '\r\n')
})

test('Gemini request keeps the key in headers and grounds the prompt in an actual calculation', async () => {
  const issuer = sampleIssuers[0]
  const inputs = issuer.bond
  const context = { tool: 'bond', issuer, inputs, result: calculate('bond', inputs), question: 'What does YTM mean?' }
  const mockKey = 'local-test-placeholder'
  const config = geminiConfig({ GEMINI_API_KEY: mockKey })
  const result = await explainScenario(context, config, async (url, request) => {
    assert.equal(new URL(url).hostname, 'generativelanguage.googleapis.com')
    assert.ok(url.endsWith('gemini-3.1-flash-lite:generateContent'))
    assert.equal(request.headers['x-goog-api-key'], mockKey)
    assert.ok(!request.body.includes(mockKey))
    const grounding = JSON.parse(JSON.parse(request.body).contents[0].parts[0].text)
    assert.equal(grounding.scenario.result.output.value, context.result.primary.value)
    return Response.json({ candidates: [{ content: { parts: [{ text: 'Example answer.' }] } }] })
  })
  assert.deepEqual(result, { answer: 'Example answer.', mode: 'gemini' })
  const fallback = await explainScenario(context, config, async () => new Response('', { status: 429 }))
  assert.equal(fallback.mode, 'local')
  assert.equal(fallback.reason, 'provider-quota')
  assert.match(fallback.answer, /discount rate/i)
})
