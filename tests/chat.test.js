import assert from 'node:assert/strict'
import test from 'node:test'
import { chatHistoryInput } from '../server/app.js'
import { explainScenario, geminiConfig } from '../server/assistant.js'
import { sampleIssuers } from '../server/catalog.js'
import { calculate } from '../shared/finance.js'

const issuer = sampleIssuers[0]
const inputs = { ...issuer.bond, yieldRate: 11 }
const context = {
  tool: 'bond', issuer, inputs, result: calculate('bond', inputs), question: 'What about the latest price?',
}
const mockKey = 'local-test-placeholder'
const gemini = geminiConfig({ GEMINI_API_KEY: mockKey })
const conversation = [
  { role: 'user', text: ' What happened at the old yield? ' },
  { role: 'assistant', text: ' At the old yield the price was 1,000. ' },
]

test('Gemini receives bounded history in order with fresh calculation data', async () => {
  const history = chatHistoryInput(conversation)
  const reply = await explainScenario({ ...context, history }, gemini, async (url, request) => {
    assert.equal(new URL(url).origin, 'https://generativelanguage.googleapis.com')
    assert.equal(request.headers['x-goog-api-key'], mockKey)
    assert.equal(request.redirect, 'error')
    assert.ok(!request.body.includes(mockKey))
    assert.ok(!url.includes(mockKey))

    const { contents } = JSON.parse(request.body)
    assert.deepEqual(contents.slice(0, 2), [
      { role: 'user', parts: [{ text: conversation[0].text.trim() }] },
      { role: 'model', parts: [{ text: conversation[1].text.trim() }] },
    ])
    assert.equal(contents[2].role, 'user')
    const latest = JSON.parse(contents[2].parts[0].text)
    assert.equal(latest.question, context.question)
    assert.equal(latest.scenario.inputs.yieldRate, 11)
    assert.equal(latest.scenario.result.output.value, context.result.primary.value)

    return Response.json({ candidates: [{ content: { parts: [
      { thought: true, text: 'Hidden thought' }, { text: 'Answer for the current yield.' },
    ] } }] })
  })

  assert.deepEqual(reply, { answer: 'Answer for the current yield.', mode: 'gemini' })
})

test('history parsing permits omitted history and rejects oversized or malformed exchanges', () => {
  assert.deepEqual(chatHistoryInput(undefined), [])
  assert.equal(chatHistoryInput([...conversation, ...conversation, ...conversation]).length, 6)
  const invalidHistories = [
    null, [conversation[0]], [conversation[1], conversation[0]],
    [...conversation, ...conversation, ...conversation, ...conversation],
    [{ role: 'user', text: 'a'.repeat(501) }, conversation[1]],
    [conversation[0], { role: 'assistant', text: 'a'.repeat(1_201) }],
  ]
  for (const history of invalidHistories) {
    assert.throws(() => chatHistoryInput(history), { status: 400, message: /chat exchange|chat history/i })
  }
})

test('blank credentials keep local chat usable without calling Gemini', async () => {
  let providerCalls = 0
  const reply = await explainScenario(context, { key: ' ', model: gemini.model }, async () => { providerCalls += 1 })
  assert.equal(reply.mode, 'local')
  assert.equal(reply.reason, 'missing-key')
  assert.match(reply.answer, /Bond price/)
  assert.equal(providerCalls, 0)
})

test('timeout, model configuration, and provider failures produce local answers without raw errors', async () => {
  for (const [status, reason] of [[404, 'provider-configuration'], [429, 'provider-quota'], [503, 'provider-unavailable'], [504, 'provider-timeout']]) {
    const reply = await explainScenario(context, gemini, async () => new Response('provider private response', { status }))
    assert.equal(reply.mode, 'local')
    assert.equal(reply.reason, reason)
    assert.ok(!reply.answer.includes('provider private response'))
  }
  const timeout = await explainScenario(context, gemini, async () => { throw new DOMException('Timeout', 'TimeoutError') })
  assert.equal(timeout.reason, 'provider-timeout')
  const invalidJson = await explainScenario(context, gemini, async () => new Response('not JSON'))
  assert.equal(invalidJson.reason, 'provider-unavailable')
})

test('safety-blocked and thought-only responses never become chat answers', async () => {
  for (const body of [
    { promptFeedback: { blockReason: 'SAFETY' } },
    { candidates: [{ finishReason: 'SAFETY', content: { parts: [{ text: 'Blocked partial answer' }] } }] },
  ]) {
    const reply = await explainScenario(context, gemini, async () => Response.json(body))
    assert.equal(reply.mode, 'local')
    assert.equal(reply.reason, 'provider-blocked')
    assert.ok(!reply.answer.includes('Blocked partial answer'))
  }
  const thought = await explainScenario(context, gemini, async () => Response.json({
    candidates: [{ content: { parts: [{ thought: true, text: 'Hidden thought' }] } }],
  }))
  assert.equal(thought.reason, 'provider-unavailable')
  assert.ok(!thought.answer.includes('Hidden thought'))
})
