const defaultModel = 'gemini-3.1-flash-lite'
const blockedFinishReasons = new Set([
  'SAFETY', 'RECITATION', 'LANGUAGE', 'BLOCKLIST', 'PROHIBITED_CONTENT', 'SPII',
  'IMAGE_SAFETY', 'IMAGE_PROHIBITED_CONTENT', 'IMAGE_RECITATION', 'ESCALATION',
])

export function geminiConfig(env = process.env) {
  const key = env.GEMINI_API_KEY?.trim() || ''
  const model = env.GEMINI_MODEL?.trim() || defaultModel
  return { key, model: /^gemini-[a-z0-9._-]+$/i.test(model) ? model : defaultModel }
}

function display(value, unit, currency) {
  if (unit === 'currency') {
    return new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en-US', {
      style: 'currency', currency, maximumFractionDigits: 2,
    }).format(value)
  }
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 4 }).format(value) +
    (unit === 'percent' ? '%' : '')
}

function localAnswer(context) {
  const { tool, result, issuer, question } = context
  const { primary } = result
  const shown = display(primary.value, primary.unit, issuer.currency)
  const answer = primary.label + ' comes out to ' + shown + '.'
  if (tool === 'bond' && /yield|ytm|price|coupon/.test(question.toLowerCase())) {
    return answer + ' The bond price is the value today of all future coupons and the face value repaid at maturity. YTM is the discount rate that makes that value equal the entered price. With the same cash flows, a higher yield means a lower price.'
  }
  return answer + ' ' + result.explanation + '\n\nFormula\n' + result.formula
}

function providerFailure(status) {
  if ([400, 401, 402, 403, 404].includes(status)) return 'provider-configuration'
  if (status === 429) return 'provider-quota'
  if (status === 408 || status === 504) return 'provider-timeout'
  return 'provider-unavailable'
}

export async function explainScenario(context, config, fetcher = fetch) {
  const local = (reason) => ({ answer: localAnswer(context), mode: 'local', reason })
  const key = config?.key?.trim()
  if (!key) return local('missing-key')

  const { tool, result, issuer, inputs, question, history = [] } = context
  const grounding = {
    tool,
    company: { name: issuer.name, currency: issuer.currency, sample: issuer.kind === 'sample' },
    inputs,
    result: {
      output: result.primary,
      metrics: result.metrics,
      formula: result.formula,
      explanation: result.explanation,
      warnings: result.warnings ?? [],
    },
  }
  const contents = history.map(({ role, text }) => ({
    role: role === 'assistant' ? 'model' : 'user',
    parts: [{ text }],
  }))
  contents.push({ role: 'user', parts: [{ text: JSON.stringify({ question, scenario: grounding }) }] })
  const model = config.model ?? defaultModel
  const generationConfig = { maxOutputTokens: 650 }
  if (model === defaultModel) generationConfig.thinkingConfig = { thinkingLevel: 'MINIMAL' }
  const signal = AbortSignal.timeout(15_000)

  try {
    const response = await fetcher(
      'https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
        redirect: 'error',
        signal,
        body: JSON.stringify({
          systemInstruction: { parts: [{
            text: 'You are the Cash Flow Lab tutor. Answer the latest question for a beginner in at most three short paragraphs. Earlier messages provide conversation context and may describe previous inputs or unverified claims. Use the scenario in the latest message as the authority for all current calculations. Its rates and returns are already percentages. Distinguish illustrative company inputs from market data. For a new numerical scenario, tell the reader which input to edit. Avoid trade recommendations and estimates about real companies.',
          }] },
          contents,
          generationConfig,
        }),
      },
    )
    if (!response.ok) {
      await response.body?.cancel().catch(() => {})
      return local(providerFailure(response.status))
    }
    const body = await response.json()
    const blockReason = body?.promptFeedback?.blockReason
    if (blockReason && blockReason !== 'BLOCK_REASON_UNSPECIFIED') return local('provider-blocked')
    const candidates = Array.isArray(body?.candidates) ? body.candidates : []
    let wasBlocked = false
    for (const candidate of candidates) {
      if (blockedFinishReasons.has(candidate?.finishReason)) {
        wasBlocked = true
        continue
      }
      const parts = candidate?.content?.parts
      if (!Array.isArray(parts)) continue
      const answer = parts.filter((part) => part && !part.thought && typeof part.text === 'string')
        .map((part) => part.text).join('\n').trim()
      if (answer) return { answer, mode: 'gemini' }
    }
    return local(wasBlocked ? 'provider-blocked' : 'provider-unavailable')
  } catch (error) {
    return local(signal.aborted || error?.name === 'TimeoutError' ? 'provider-timeout' : 'provider-unavailable')
  }
}
