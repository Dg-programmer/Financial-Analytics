export const scenarioColumns = [
  'scenario_id', 'saved_at', 'tool', 'issuer', 'currency', 'calculation', 'primary_label',
  'primary_value', 'primary_unit', 'pv', 'fv', 'pmt', 'annual_rate_pct', 'periods',
  'bond_face_value', 'bond_coupon_pct', 'bond_price', 'bond_ytm_pct', 'bond_duration_years',
  'dividend_per_share', 'dividend_growth_pct', 'required_return_pct', 'equity_value',
  'mean_return_pct', 'sample_volatility_pct', 'annualized_volatility_pct', 'total_return_pct',
]

function scenarioRow(scenario) {
  const { id, createdAt, tool, issuerName, currency, inputs, result } = scenario
  const metrics = Object.fromEntries(result.metrics.map(({ key, value }) => [key, value]))
  const tvm = tool === 'tvm'
  const bond = tool === 'bond'
  const equity = tool === 'equity'
  const returns = tool === 'returns'
  const resolved = (field) => inputs.solveFor === field ? result.primary.value : inputs[field]

  return [
    id, createdAt, tool, issuerName, currency,
    inputs.solveFor ?? (equity ? 'gordon-growth' : 'return-statistics'),
    result.primary.label, result.primary.value, result.primary.unit,
    tvm ? resolved('pv') : null,
    tvm ? resolved('fv') : null,
    tvm ? resolved('pmt') : null,
    tvm ? resolved('rate') : null,
    tvm ? resolved('periods') : null,
    bond ? inputs.faceValue : null,
    bond ? inputs.couponRate : null,
    bond ? metrics.price ?? (inputs.solveFor === 'price' ? result.primary.value : inputs.marketPrice) : null,
    bond ? metrics.ytm ?? (inputs.solveFor === 'ytm' ? result.primary.value : inputs.yieldRate) : null,
    bond ? metrics.duration : null,
    equity ? inputs.dividend : null,
    equity ? inputs.growthRate : null,
    equity ? inputs.requiredReturn : null,
    equity ? result.primary.value : null,
    returns ? metrics.mean : null,
    returns ? metrics.sampleVolatility : null,
    returns ? metrics.annualizedVolatility : null,
    returns ? metrics.totalReturn : null,
  ]
}

function csvCell(value) {
  if (value == null) return ''
  if (typeof value === 'number') return String(value)
  const text = String(value)
  const safeText = /^\s*[=+\-@\t\r]/.test(text) ? "'" + text : text
  return '"' + safeText.replaceAll('"', '""') + '"'
}

export function scenariosCsv(history) {
  return [scenarioColumns.join(','), ...history.map((scenario) => scenarioRow(scenario).map(csvCell).join(','))]
    .join('\r\n') + '\r\n'
}
