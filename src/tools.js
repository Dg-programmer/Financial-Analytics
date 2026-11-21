const frequencies = [[1, 'Annual'], [2, 'Semiannual'], [4, 'Quarterly'], [12, 'Monthly'], [52, 'Weekly'], [365, 'Daily']]
const choice = (key, label, options) => ({ key, label, options })
const number = (key, label, unit = '', step = 'any') => ({ key, label, unit, step })

export const tools = {
  tvm: {
    short: 'TVM',
    name: 'Time value of money',
    description: 'See how a starting amount and regular payments grow over time.',
    sample: { solveFor: 'fv', pv: -10000, fv: 0, pmt: -1000, rate: 8, periods: 5, frequency: 1, timing: 'end' },
    fields: [
      choice('solveFor', 'Calculate', [['fv', 'Future value'], ['pv', 'Present value'], ['pmt', 'Payment per period'], ['rate', 'Annual interest rate'], ['periods', 'Number of periods']]),
      number('pv', 'Present value', 'money'), number('fv', 'Future value', 'money'), number('pmt', 'Payment per period', 'money'),
      number('rate', 'Annual interest rate', '%'), number('periods', 'Total periods'),
      choice('frequency', 'Payment frequency', frequencies), choice('timing', 'Payments happen', [['end', 'At the end of a period'], ['begin', 'At the beginning of a period']]),
    ],
    hint: 'Use negative amounts for money you pay and positive amounts for money you receive.',
    questions: ['What does this result mean?', 'How does increasing my payment change the result?'],
  },
  bond: {
    short: 'Bonds',
    name: 'Bond valuation',
    description: 'See what a bond is worth today or find the yield at a given price.',
    sample: { solveFor: 'price', faceValue: 10000, couponRate: 8, yieldRate: 7, years: 5, frequency: 2, marketPrice: 10000 },
    fields: [
      choice('solveFor', 'Calculate', [['price', 'Bond price'], ['ytm', 'Yield to maturity']]),
      number('faceValue', 'Face value', 'money'), number('couponRate', 'Annual coupon rate', '%'),
      number('yieldRate', 'Annual yield', '%'), number('marketPrice', 'Market price', 'money'),
      number('years', 'Years to maturity'), choice('frequency', 'Coupon frequency', frequencies.slice(0, 4)),
    ],
    hint: 'The coupon sets the payment. The yield is the return implied by the price.',
    questions: ['Why is the bond above or below face value?', 'What happens to the price if the yield rises?'],
  },
  equity: {
    short: 'Dividend equity',
    name: 'Dividend equity',
    description: 'Estimate the value of a share from its dividend and expected growth.',
    sample: { dividend: 5, growthRate: 4, requiredReturn: 10 },
    fields: [number('dividend', 'Most recent dividend per share', 'money'), number('growthRate', 'Annual dividend growth', '%'), number('requiredReturn', 'Required annual return', '%')],
    hint: 'The required return must be greater than the expected dividend growth rate.',
    questions: ['What does this share value mean?', 'Why must the required return exceed growth?'],
  },
  returns: {
    short: 'Returns',
    name: 'Investment returns',
    description: 'Compare an average return with what you earned after compounding.',
    sample: { returns: [12, -8, 14, 7, 9], periodsPerYear: 1 },
    fields: [
      { key: 'returns', label: 'Returns in order (%)', textarea: true },
      choice('periodsPerYear', 'Returns were recorded', frequencies),
    ],
    hint: 'Enter one percentage per period, separated by commas or new lines.',
    questions: ['Why are the average returns different?', 'What does the annualized return tell me?'],
  },
}

export const toolOrder = Object.keys(tools)

export function toDraft(inputs) {
  return { ...inputs, ...(Array.isArray(inputs.returns) ? { returns: inputs.returns.join(', ') } : {}) }
}

export function exampleFor(tool, issuer) {
  return toDraft({ ...tools[tool].sample, ...(tool === 'tvm' ? {} : issuer?.[tool] ?? {}) })
}

export function visibleFields(tool, inputs) {
  return tools[tool].fields.filter(({ key }) => {
    if (tool === 'tvm') return key !== inputs.solveFor
    if (tool === 'bond') return key !== (inputs.solveFor === 'ytm' ? 'yieldRate' : 'marketPrice')
    return true
  })
}

export function normalizeInputs(tool, values, includeOptional = false) {
  const fields = includeOptional ? tools[tool].fields : visibleFields(tool, values)
  const parsed = {}
  for (const { key } of fields) {
    const value = values[key]
    if (key === 'returns') {
      const parts = Array.isArray(value) ? value : String(value ?? '').split(/[,\n]+/)
      const filtered = parts.map((item) => String(item).trim()).filter(Boolean)
      if (!filtered.length || filtered.some((item) => !Number.isFinite(Number(item)))) return null
      parsed[key] = filtered.map(Number)
    } else if (key === 'solveFor' || key === 'timing') {
      if (!value) return null
      parsed[key] = value
    } else {
      if (value === '' || value === null || value === undefined || !Number.isFinite(Number(value))) return null
      parsed[key] = Number(value)
    }
  }
  return parsed
}

export const moneySymbol = (currency) => ({ INR: '₹', USD: '$', EUR: '€' }[currency] ?? currency)

export function formatValue(value, unit, currency, compact = false) {
  if (!Number.isFinite(value)) return '—'
  if (unit === 'currency') {
    return new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en-US', {
      style: 'currency', currency,
      notation: compact ? 'compact' : 'standard',
      minimumFractionDigits: compact ? 0 : 2,
      maximumFractionDigits: compact ? 1 : 2,
    }).format(value)
  }
  const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: compact ? 1 : 2 }).format(value)
  return unit === 'percent' ? `${number}%` : number
}
