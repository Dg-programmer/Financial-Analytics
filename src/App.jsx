import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react'
import { exampleFor, formatValue, moneySymbol, normalizeInputs, toolOrder, tools, toDraft, visibleFields } from './tools.js'
import ChatDock from './components/ChatDock.jsx'
import FormulaGuide from './components/FormulaGuide.jsx'
import MovableChat from './components/MovableChat.jsx'
import { ThemeToggle } from './components/ThemeToggle.jsx'

const CashFlowChart = lazy(() => import('./components/CashFlowChart.jsx'))
const views = [
  ['calculator', 'Calculators'], ['history', 'Saved scenarios'], ['research', 'Power BI'],
]
const defaultConfig = { powerBiEmbedUrl: null, powerBiProjectUrl: '/power-bi.zip', csvUrl: '/api/reports/scenarios.csv', geminiEnabled: false }
const themeKey = 'cash-flow-lab.theme'

function savedTheme() {
  try {
    return window.localStorage.getItem(themeKey) === 'dark' ? 'dark' : 'light'
  } catch {
    return 'light'
  }
}

async function api(url, options) {
  const response = await fetch(url, options)
  const body = await response.json().catch(() => null)
  if (!body || !response.ok) throw new Error(body?.error ?? `Request failed (${response.status}).`)
  return body
}

function request(body, method = 'POST') {
  return { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
}

function BrandMark() {
  return <span className="brand-mark" aria-hidden="true"><i/><i/><i/></span>
}

function InputField({ field, value, currency, prefix, onChange }) {
  const { key, label, options, textarea, unit, step } = field
  const id = `${prefix}-${key}`
  return <div className={`field ${textarea ? 'full-width' : ''}`}>
    <label htmlFor={id}>{label}</label>
    {options ? <select id={id} value={value} onChange={(event) => onChange(key, event.target.value)}>
      {options.map(([option, text]) => <option key={option} value={option}>{text}</option>)}
    </select> : textarea ? <textarea id={id} rows={4} value={value ?? ''} onChange={(event) => onChange(key, event.target.value)} placeholder="12, -8, 14, 7, 9"/>
      : <div className="number-field"><input id={id} type="number" step={step} value={value ?? ''} onChange={(event) => onChange(key, event.target.value)}/>{unit && <span aria-hidden="true">{unit === 'money' ? moneySymbol(currency) : unit}</span>}</div>}
  </div>
}

function IssuerEditor({ issuer, onClose, onSave }) {
  const [name, setName] = useState(issuer?.kind === 'custom' ? issuer.name : '')
  const [currency, setCurrency] = useState(issuer?.currency ?? 'INR')
  const [draft, setDraft] = useState(() => Object.fromEntries(toolOrder.slice(1).map((id) => [id, exampleFor(id, issuer)])))
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const handleKey = (event) => { if (event.key === 'Escape' && !busy) onClose() }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [onClose, busy])

  const submit = async (event) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const values = Object.fromEntries(toolOrder.slice(1).map((id) => [id, normalizeInputs(id, draft[id], true)]))
      if (!name.trim() || Object.values(values).some((value) => !value)) throw new Error('Enter a name and valid example values.')
      const editing = issuer?.kind === 'custom'
      const { issuer: saved } = await api(editing ? `/api/issuers/${encodeURIComponent(issuer.id)}` : '/api/issuers', request({ name: name.trim(), currency, ...values }, editing ? 'PUT' : 'POST'))
      onSave(saved)
    } catch (failure) {
      setError(failure.message)
    } finally {
      setBusy(false)
    }
  }

  return <div className="modal-backdrop" onClick={(event) => { if (event.target === event.currentTarget && !busy) onClose() }}>
    <div className="issuer-editor" role="dialog" aria-modal="true" aria-labelledby="issuer-title">
      <div className="section-heading"><div><h2 id="issuer-title">{issuer?.kind === 'custom' ? 'Edit issuer' : 'Add example issuer'}</h2><p>Save reusable starting values for the calculators.</p></div><button type="button" className="plain-button" onClick={onClose} disabled={busy} aria-label="Close issuer editor">Close</button></div>
      <form onSubmit={submit}>
        <div className="field-grid editor-basics">
          <div className="field"><label htmlFor="issuer-name">Issuer name</label><input id="issuer-name" autoFocus value={name} onChange={(event) => setName(event.target.value)} required maxLength={80} placeholder="Example Holdings"/></div>
          <div className="field"><label htmlFor="issuer-currency">Currency</label><select id="issuer-currency" value={currency} onChange={(event) => setCurrency(event.target.value)}><option value="INR">INR (₹)</option><option value="USD">USD ($)</option><option value="EUR">EUR (€)</option></select></div>
        </div>
        {toolOrder.slice(1).map((id) => <details className="editor-details" key={id}><summary>{tools[id].name} defaults</summary><div className="field-grid">
          {tools[id].fields.map((field) => <InputField key={field.key} field={field} prefix={`issuer-${id}`} value={draft[id][field.key]} currency={currency} onChange={(key, value) => setDraft((old) => ({ ...old, [id]: { ...old[id], [key]: value } }))}/>)}
        </div></details>)}
        {error && <p className="error-note" role="alert">{error}</p>}
        <div className="modal-actions"><button type="button" className="secondary-button" onClick={onClose} disabled={busy}>Cancel</button><button type="submit" className="primary-button" disabled={busy}>{busy ? 'Saving…' : 'Save issuer'}</button></div>
      </form>
    </div>
  </div>
}

function Inputs({ tool, raw, issuer, issuers, onIssuer, onEditIssuer, onChange, onReset }) {
  const definition = tools[tool]
  return <section className="input-panel" aria-labelledby="inputs-heading">
    <div className="section-heading"><h2 id="inputs-heading">Inputs</h2><button className="plain-button" type="button" onClick={onReset}>Reset inputs</button></div>
    <div className="issuer-control">
      <div className="field"><label htmlFor="case-issuer">Example issuer</label><select id="case-issuer" value={issuer?.id ?? ''} onChange={(event) => onIssuer(event.target.value)} disabled={!issuers.length}>
        {!issuers.length && <option value="">Loading examples…</option>}
        {issuers.map((entry) => <option key={entry.id} value={entry.id}>{entry.name} · {entry.currency}</option>)}
      </select></div>
      <div className="issuer-actions">{issuer?.kind === 'custom' && <button type="button" className="plain-button" onClick={() => onEditIssuer(issuer)}>Edit issuer</button>}<button type="button" className="plain-button" onClick={() => onEditIssuer(null)}>+ Add issuer</button></div>
    </div>
    <div className="field-grid">
      {visibleFields(tool, raw).map((field) => <InputField key={field.key} field={field} value={raw[field.key]} currency={issuer?.currency ?? 'INR'} prefix={tool} onChange={onChange}/>)}
    </div>
    <p className="input-hint">{definition.hint}</p>
  </section>
}

function ValueTable({ series, currency }) {
  const discounted = series.points.some((point) => Number.isFinite(point.secondary))
  return <div className="table-scroll"><table className="data-table">
    <thead><tr><th scope="col">{series.xLabel}</th><th scope="col">{discounted ? 'Cash flow' : series.yLabel}</th>{discounted && <th scope="col">Discounted present value</th>}</tr></thead>
    <tbody>{series.points.map((point, index) => <tr key={`${point.x}-${index}`}><th scope="row">{point.label}</th><td>{formatValue(point.value, series.unit, currency)}</td>{discounted && <td>{formatValue(point.secondary, series.unit, currency)}</td>}</tr>)}</tbody>
  </table></div>
}

function Outcome({ result, previousResult, inputs, busy, error, currency, saving, saveNote, onSave, theme }) {
  const display = result ?? (busy ? previousResult : null)
  const pending = Boolean(display && !result)
  const metrics = display?.metrics.filter((metric) => metric.label !== display.primary.label
    && !(display.primary.label === 'Yield to maturity' && metric.key === 'ytm'))
  const unit = display?.series?.unit
  const format = useCallback((number) => formatValue(number, unit, currency), [unit, currency])
  const formatAxis = useCallback((number) => formatValue(number, unit, currency, true), [unit, currency])

  return <section className="result-panel" aria-labelledby="result-heading" aria-busy={busy}>
    <div className="result-head">
      <div><h2 id="result-heading">{display?.primary.label ?? 'Result'}</h2><output className="result-value">{result ? formatValue(result.primary.value, result.primary.unit, currency) : '—'}</output></div>
      <button className="result-save" type="button" onClick={onSave} disabled={!result || saving}>{saving ? 'Saving…' : 'Save scenario'}</button>
    </div>
    {saveNote && <p className={saveNote.error ? 'error-note result-note' : 'success-note result-note'} role="status">{saveNote.text}</p>}
    {!display ? <div className="result-placeholder" role={error ? 'alert' : 'status'}><strong>{error ? 'Check your inputs' : busy ? 'Calculating…' : 'Enter values to calculate'}</strong>{error && <p>{error}</p>}</div> :
      <div className="outcome-body">
        {pending && <p className="outcome-pending" role="status">Calculating…</p>}
        <div className={pending ? 'outcome-awaiting' : undefined} aria-hidden={pending} inert={pending}>
          {!!metrics.length && <dl className="result-metrics">{metrics.map(({ key, label, value, unit: metricUnit }) => <div key={key}><dt>{label}</dt><dd>{formatValue(value, metricUnit, currency)}</dd></div>)}</dl>}
          {!!display.warnings?.length && <ul className="warnings">{display.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul>}
          <Suspense fallback={<div className="chart-placeholder" role="status">Loading chart…</div>}><CashFlowChart points={display.series.points} format={format} formatAxis={formatAxis} title={display.series.label} secondaryLabel={display.tool === 'bond' ? 'Discounted present value' : ''} theme={theme}/></Suspense>
          <FormulaGuide result={display} inputs={result ? inputs : null} currency={currency}/>
          <details className="result-details"><summary>View chart data</summary><ValueTable series={display.series} currency={currency}/></details>
          {display.sensitivity && <details className="result-details"><summary>{display.sensitivity.label}</summary><ValueTable series={display.sensitivity} currency={currency}/></details>}
        </div>
      </div>}
  </section>
}

function scenarioTime(value) {
  const parsed = new Date(value)
  return Number.isFinite(parsed.getTime()) ? new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' }).format(parsed) : value
}

function History({ history, busy, error, openError, onOpen, onCalculator }) {
  return <section className="secondary-pane" aria-labelledby="history-heading">
    <div className="section-heading"><div><h2 id="history-heading">Saved scenarios</h2><p>Open an earlier case and change its inputs.</p></div><button type="button" className="secondary-button" onClick={onCalculator}>Open calculators <span aria-hidden="true">↗</span></button></div>
    {openError && <p className="error-note" role="alert">{openError}</p>}
    {error ? <p className="error-note" role="alert">{error}</p> : busy && !history.length ? <p className="empty-note" role="status">Loading saved scenarios…</p> : !history.length ? <p className="empty-note">Calculate a result and select Save scenario to keep it here.</p> : <div className="table-scroll"><table className="data-table history-table">
      <thead><tr><th scope="col">Calculator</th><th scope="col">Issuer</th><th scope="col">Result</th><th scope="col">Saved</th><th scope="col"><span className="sr-only">Open</span></th></tr></thead>
      <tbody>{history.map((item) => <tr key={item.id}><th scope="row">{tools[item.tool]?.short ?? item.tool}</th><td>{item.issuerName}</td><td>{formatValue(item.result.primary.value, item.result.primary.unit, item.currency)}</td><td><time dateTime={item.createdAt}>{scenarioTime(item.createdAt)}</time></td><td><button className="plain-button" type="button" onClick={() => onOpen(item)}>Reopen <span aria-hidden="true">↗</span></button></td></tr>)}</tbody>
    </table></div>}
  </section>
}

function Research({ config, history, busy, error }) {
  return <section className="secondary-pane" aria-labelledby="research-heading">
    <div className="section-heading"><div><h2 id="research-heading">Power BI research</h2><p>Compare the scenarios you save in the lab.</p></div>{!error && <span className="research-count">{busy ? 'Refreshing…' : `${history.length} saved`}</span>}</div>
    {error && <p className="error-note" role="alert">{error}</p>}
    {config.powerBiEmbedUrl && <iframe className="power-bi-frame" src={config.powerBiEmbedUrl} title="Published Power BI report" loading="lazy" allowFullScreen/>}
    <div className="research-downloads">
      <a className="secondary-button" href={config.powerBiProjectUrl} download>Download editable report <span aria-hidden="true">↓</span></a>
      <a className="secondary-button" href={config.csvUrl} download>Download scenario CSV <span aria-hidden="true">↓</span></a>
    </div>
    <div className="research-guide"><h3>Refresh the report</h3><ol>
      <li>Save a scenario in the calculator.</li>
      <li>Extract the report and open <code>Cash Flow Lab.pbip</code> in Power BI Desktop.</li>
      <li>Under <strong>Transform data → Edit parameters</strong>, set <code>ScenarioApiBaseUrl</code> to <code>{window.location.origin}</code>.</li>
      <li>Select <strong>Home → Refresh</strong> to load the updated scenarios. If asked for credentials on a local connection, choose <strong>Anonymous</strong>.</li>
    </ol></div>
  </section>
}

export default function App() {
  const [view, setView] = useState('calculator')
  const [theme, setTheme] = useState(savedTheme)
  const [chatOpen, setChatOpen] = useState(false)
  const closeChat = useCallback(() => setChatOpen(false), [])
  const [tool, setTool] = useState('tvm')
  const [issuers, setIssuers] = useState([])
  const [selected, setSelected] = useState('')
  const [raw, setRaw] = useState(() => exampleFor('tvm'))
  const [config, setConfig] = useState(defaultConfig)
  const [latest, setLatest] = useState(null)
  const [history, setHistory] = useState([])
  const [historyBusy, setHistoryBusy] = useState(false)
  const [historyError, setHistoryError] = useState('')
  const [historyOpenError, setHistoryOpenError] = useState('')
  const [issuerError, setIssuerError] = useState('')
  const [issuerAttempt, setIssuerAttempt] = useState(0)
  const [editor, setEditor] = useState(null)
  const [saving, setSaving] = useState(false)
  const [saveNote, setSaveNote] = useState(null)

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme
    try {
      window.localStorage.setItem(themeKey, theme)
    } catch {
      // The current page still uses the selected theme when storage is unavailable.
    }
  }, [theme])

  function toggleTheme() {
    setTheme((current) => current === 'dark' ? 'light' : 'dark')
  }

  useEffect(() => {
    const controller = new AbortController()
    api('/api/config', { signal: controller.signal }).then(setConfig).catch(() => {})
    return () => controller.abort()
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    setIssuerError('')
    api('/api/issuers', { signal: controller.signal }).then(({ issuers: list }) => {
      if (controller.signal.aborted) return
      setIssuers(list)
      setSelected((id) => id || list[0]?.id || '')
      if (!list.length) setIssuerError('No example issuers are available.')
    }).catch((failure) => { if (!controller.signal.aborted) setIssuerError(failure.message) })
    return () => controller.abort()
  }, [issuerAttempt])

  useEffect(() => {
    if (view !== 'history' && view !== 'research') return
    const controller = new AbortController()
    setHistoryBusy(true)
    setHistoryError('')
    setHistoryOpenError('')
    api('/api/history', { signal: controller.signal }).then(({ history: list }) => {
      if (!controller.signal.aborted) setHistory(list)
    }).catch((failure) => { if (!controller.signal.aborted) setHistoryError(failure.message) }).finally(() => {
      if (!controller.signal.aborted) setHistoryBusy(false)
    })
    return () => controller.abort()
  }, [view])

  const issuer = issuers.find((entry) => entry.id === selected)
  const inputs = useMemo(() => normalizeInputs(tool, raw), [tool, raw])
  const calculateBody = issuer && inputs ? JSON.stringify({ tool, issuerId: issuer.id, inputs }) : null
  const current = calculateBody && latest?.key === calculateBody ? latest : null

  useEffect(() => {
    if (!calculateBody) return
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      api('/api/calculate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: calculateBody, signal: controller.signal })
        .then(({ result }) => { if (!controller.signal.aborted) setLatest({ key: calculateBody, result }) })
        .catch((failure) => { if (!controller.signal.aborted) setLatest({ key: calculateBody, error: failure.message }) })
    }, 230)
    return () => { window.clearTimeout(timer); controller.abort() }
  }, [calculateBody])

  function chooseTool(next) {
    if (next === tool) return
    setTool(next)
    setRaw(exampleFor(next, issuer))
    setSaveNote(null)
  }

  function chooseIssuer(id) {
    setSelected(id)
    setRaw(exampleFor(tool, issuers.find((entry) => entry.id === id)))
    setSaveNote(null)
  }

  function openScenario(item) {
    if (!tools[item.tool]) return
    const origin = issuers.find((entry) => entry.id === item.issuerId)
    if (!origin) {
      setHistoryOpenError('The original issuer for this scenario is unavailable.')
      return
    }
    if (origin.currency !== item.currency) {
      setHistoryOpenError(`This scenario was saved in ${item.currency}. ${origin.name} now uses ${origin.currency}. Restore the issuer’s original currency to reopen it.`)
      return
    }
    setHistoryOpenError('')
    setTool(item.tool)
    setSelected(item.issuerId)
    setRaw({ ...exampleFor(item.tool, origin), ...toDraft(item.inputs) })
    setSaveNote(null)
    setView('calculator')
  }

  async function save() {
    if (!issuer || !inputs || !current?.result || saving) return
    setSaving(true)
    setSaveNote(null)
    try {
      const { scenario } = await api('/api/calculate', request({ tool, issuerId: issuer.id, inputs, save: true }))
      if (!scenario) throw new Error('The scenario could not be saved.')
      setHistory((old) => [scenario, ...old.filter((entry) => entry.id !== scenario.id)])
      setSaveNote({ text: 'Scenario saved.' })
    } catch (failure) {
      setSaveNote({ text: failure.message, error: true })
    } finally {
      setSaving(false)
    }
  }

  function saveIssuer(saved) {
    setIssuers((entries) => [...entries.filter((entry) => entry.id !== saved.id), saved])
    setSelected(saved.id)
    setRaw(exampleFor(tool, saved))
    setSaveNote(null)
    setEditor(null)
  }

  const definition = tools[tool]
  return <>
    <header className="lab-header" inert={Boolean(editor)}><div className="shell lab-masthead">
      <button type="button" className="lab-brand" onClick={() => setView('calculator')}><BrandMark/> <span>Cash Flow <strong>Lab</strong></span></button>
      <nav aria-label="Cash Flow Lab">{views.map(([id, name]) => <button type="button" key={id} className={view === id ? 'is-active' : ''} aria-current={view === id ? 'page' : undefined} onClick={() => setView(id)}>{name}</button>)}</nav>
      <ThemeToggle theme={theme} onToggle={toggleTheme}/>
    </div></header>
    <main className="shell lab-main" inert={Boolean(editor)}>
      {view === 'calculator' ? <>
        <nav className="tool-nav" aria-label="Calculators">{toolOrder.map((id) => <button key={id} type="button" className={tool === id ? 'is-active' : ''} aria-pressed={tool === id} onClick={() => chooseTool(id)}>{tools[id].short}</button>)}</nav>
        <div className="lab-intro"><div><h1>{definition.name}</h1><p>{definition.description}</p></div>{issuer?.kind === 'sample' && <span className="example-badge">Fictional issuer</span>}</div>
        {issuerError && <div className="issuer-error" role="alert"><p>{issuerError}</p><button className="plain-button" type="button" onClick={() => setIssuerAttempt((attempt) => attempt + 1)}>Retry</button></div>}
        <div className="workbench">
          <Inputs tool={tool} raw={raw} issuer={issuer} issuers={issuers} onIssuer={chooseIssuer} onEditIssuer={(existing) => { closeChat(); setEditor({ issuer: existing }) }} onChange={(key, value) => { setRaw((previous) => ({ ...previous, [key]: value })); setSaveNote(null) }} onReset={() => { setRaw(exampleFor(tool, issuer)); setSaveNote(null) }}/>
          <Outcome result={current?.result ?? null} previousResult={latest?.result?.tool === tool ? latest.result : null} inputs={inputs} busy={Boolean(calculateBody && !current)} error={current?.error ?? (issuer && !inputs ? 'Enter a valid number for each input.' : '')} currency={issuer?.currency ?? 'INR'} saving={saving} saveNote={saveNote} onSave={() => void save()} theme={theme}/>
        </div>
      </> : view === 'history' ? <History history={history} busy={historyBusy} error={historyError} openError={historyOpenError} onCalculator={() => setView('calculator')} onOpen={openScenario}/>
        : <Research config={config} history={history} busy={historyBusy} error={historyError}/>}
    </main>
    <MovableChat open={chatOpen} onToggle={() => setChatOpen((open) => !open)} disabled={Boolean(editor)}>
      <ChatDock open={chatOpen} onClose={closeChat} tool={tool} issuer={issuer} inputs={current?.result ? inputs : null} geminiEnabled={config.geminiEnabled} theme={theme} onToggleTheme={toggleTheme}/>
    </MovableChat>
    {editor && <IssuerEditor issuer={editor.issuer ?? (issuer ? { ...issuer, kind: 'sample' } : null)} onClose={() => setEditor(null)} onSave={saveIssuer}/>}
  </>
}
