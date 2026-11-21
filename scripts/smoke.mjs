import assert from 'node:assert/strict'

const base = new URL(process.argv[2] ?? 'http://127.0.0.1:5174')

async function request(path, expected = 200, body, method = 'POST') {
  const response = await fetch(new URL(path, base), {
    ...(body === undefined ? {} : { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(12_000),
  })
  assert.equal(response.status, expected, path + ': ' + await response.clone().text())
  return response
}

const json = async (...arguments_) => (await request(...arguments_)).json()
const nearly = (actual, expected, tolerance = 0.005) =>
  assert.ok(Math.abs(actual - expected) < tolerance, 'Expected ' + expected + ', received ' + actual)

assert.match(await (await request('/')).text(), /Cash Flow Lab/)
assert.equal((await json('/api/health')).status, 'ok')
const { issuers } = await json('/api/issuers')
const sample = issuers.find((issuer) => issuer.id === 'meridian-consumer')
const { id, kind, ...original } = sample
assert.equal(kind, 'sample')
const bond = { tool: 'bond', issuerId: id, inputs: sample.bond }
const par = await json('/api/calculate', 200, bond)
nearly(par.result.primary.value, 1000)
const bumped = await json('/api/calculate', 201, { ...bond, inputs: { ...sample.bond, yieldRate: 10 }, save: true })
nearly(bumped.result.primary.value, 922.7826507082)
const impliedYield = await json('/api/calculate', 200, {
  ...bond, inputs: { ...sample.bond, solveFor: 'ytm', marketPrice: bumped.result.primary.value },
})
nearly(impliedYield.result.primary.value, 10)
const equity = await json('/api/calculate', 200, { tool: 'equity', issuerId: id, inputs: sample.equity })
nearly(equity.result.primary.value, 104)
const tvm = await json('/api/calculate', 200, {
  tool: 'tvm', issuerId: id,
  inputs: { solveFor: 'fv', pv: -1000, pmt: 0, rate: 10, periods: 2, frequency: 1, timing: 'end' },
})
nearly(tvm.result.primary.value, 1210)
const returns = await json('/api/calculate', 200, {
  tool: 'returns', issuerId: id, inputs: { returns: [10, -10], periodsPerYear: 12 },
})
nearly(returns.result.metrics.find(({ key }) => key === 'totalReturn').value, -1)
await json('/api/calculate', 422, {
  tool: 'equity', issuerId: id, inputs: { ...sample.equity, growthRate: 10 },
})

const company = { ...original, name: 'QA Company' }
const custom = (await json('/api/issuers', 201, company)).issuer
const revised = (await json('/api/issuers/' + custom.id, 200, { ...company, name: 'QA Company Update' }, 'PUT')).issuer
assert.equal(revised.name, 'QA Company Update')
const refreshed = await json('/api/issuers')
assert.ok(refreshed.issuers.some((issuer) => issuer.id === custom.id))
const configuration = await json('/api/config')
if (!configuration.geminiEnabled) {
  const chat = await json('/api/chat', 200, { ...bond, question: 'What is YTM?' })
  assert.equal(chat.mode, 'local')
  assert.match(chat.answer, /discount rate/i)
}

const { history } = await json('/api/history')
assert.ok(history.some((entry) => entry.id === bumped.scenario.id))
const csv = await (await request(configuration.csvUrl)).text()
assert.ok(csv.includes(bumped.scenario.id))
assert.ok(csv.includes('bond_ytm_pct'))
const archive = new Uint8Array(await (await request(configuration.powerBiProjectUrl)).arrayBuffer())
assert.deepEqual([...archive.subarray(0, 4)], [80, 75, 3, 4])

console.log('Verified four calculators, issuer creation and editing, quote sensitivity, persisted scenarios, chat, CSV, and the Power BI download.')
