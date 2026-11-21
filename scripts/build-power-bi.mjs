import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { scenariosCsv, scenarioColumns } from '../server/reports.js'
import { calculate } from '../shared/finance.js'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const output = join(root, 'power-bi')
const projectName = 'Cash Flow Lab'
const reportName = projectName + '.Report'
const modelName = projectName + '.SemanticModel'
const definition = reportName + '/definition'
const scenarioTable = 'Scenarios'
const schemaBase = 'https://developer.microsoft.com/json-schemas/fabric/'
const schema = (name, version = '1.0.0') => schemaBase + 'item/report/definition/' + name + '/' + version + '/schema.json'
const percentFormat = '0.00%'
const amountFormat = '#,0.00;(#,0.00);0.00'
const palette = { canvas: '#F2F4F6', ink: '#122237', quiet: '#4F6070', line: '#D6DDE5', blue: '#2867B2', teal: '#007C78', amber: '#B45B22', paper: '#FFFFFF' }

const field = (key, label, kind = 'text') => ({ key, label, kind })
const fields = [
  field('scenario_id', 'Scenario ID'), field('saved_at', 'Saved at UTC', 'datetime'),
  field('tool', 'Tool'), field('issuer', 'Issuer'), field('currency', 'Currency'),
  field('calculation', 'Calculation'), field('primary_label', 'Result label'),
  field('primary_value', 'Result', 'number'), field('primary_unit', 'Result type'),
  field('pv', 'Present value', 'number'), field('fv', 'Future value', 'number'),
  field('pmt', 'Payment', 'number'), field('annual_rate_pct', 'Annual rate', 'percent'),
  field('periods', 'Periods', 'number'), field('bond_face_value', 'Bond face value', 'number'),
  field('bond_coupon_pct', 'Bond coupon', 'percent'), field('bond_price', 'Bond price', 'number'),
  field('bond_ytm_pct', 'Bond yield', 'percent'), field('bond_duration_years', 'Modified duration (years)', 'number'),
  field('dividend_per_share', 'Dividend per share', 'number'), field('dividend_growth_pct', 'Dividend growth', 'percent'),
  field('required_return_pct', 'Required return', 'percent'), field('equity_value', 'Equity value', 'number'),
  field('mean_return_pct', 'Mean return', 'percent'), field('sample_volatility_pct', 'Sample volatility', 'percent'),
  field('annualized_volatility_pct', 'Annualized volatility', 'percent'), field('total_return_pct', 'Total return', 'percent'),
]
const calculatedFields = [field('scenario', 'Scenario'), field('data_source', 'Data source'), field('unit', 'Unit')]
const columns = fields.concat(calculatedFields)
assert.deepEqual(fields.map(({ key }) => key), scenarioColumns)

const tvmSample = (currency, inputs) => ['tvm', 'Sample time value', currency, { frequency: 1, timing: 'end', ...inputs }]
const bondSample = (issuer, couponRate, yieldRate, years) => ['bond', issuer, 'USD', {
  solveFor: 'price', faceValue: 1_000, couponRate, yieldRate, years, frequency: 1,
}]
const equitySample = (issuer, dividend, growthRate, requiredReturn) => ['equity', issuer, 'USD', { dividend, growthRate, requiredReturn }]
const returnSample = (issuer, returns) => ['returns', issuer, 'USD', { returns, periodsPerYear: 12 }]
const seeds = [
  tvmSample('INR', { solveFor: 'pv', fv: 125_000, pmt: 0, rate: 8, periods: 5 }),
  tvmSample('USD', { solveFor: 'fv', pv: -50_000, pmt: 0, rate: 7.5, periods: 8 }),
  tvmSample('INR', { solveFor: 'pmt', pv: 200_000, fv: 0, rate: 7.25, periods: 10 }),
  bondSample('Sample seven-year bond', 6.5, 7.2, 7),
  bondSample('Sample five-year bond', 5.2, 5, 5),
  bondSample('Sample ten-year bond', 4.8, 6.1, 10),
  equitySample('Sample dividend stock A', 1.25, 4, 9.5),
  equitySample('Sample dividend stock B', 2.4, 3.2, 10.5),
  equitySample('Sample dividend stock C', 0.9, 5, 11.5),
  returnSample('Sample return series A', [2.1, -1.5, 3.3, 0.4, -0.7, 1.8]),
  returnSample('Sample return series B', [5.4, -4.5, 2.8, 0.9, -1.8, 4.4]),
  returnSample('Sample return series C', [0.7, 1.4, -0.5, 1.6, -0.9, 0.9]),
].map(([tool, issuerName, currency, inputs], index) => ({
  id: 'sample-' + String(index + 1).padStart(2, '0'),
  createdAt: new Date(Date.UTC(2026, 0, 12 + index, 14)).toISOString(),
  tool, issuerName, currency, inputs, result: calculate(tool, inputs),
}))

const digest = (name) => createHash('sha256').update(projectName + '/' + name).digest('hex')
const objectId = (name) => digest(name).slice(0, 20)
function lineage(name) {
  const id = digest(name)
  return [id.slice(0, 8), id.slice(8, 12), '4' + id.slice(13, 16), 'a' + id.slice(17, 20), id.slice(20, 32)].join('-')
}

function write(relative, content) {
  const target = join(output, relative)
  mkdirSync(dirname(target), { recursive: true })
  writeFileSync(target, content.trimEnd() + '\n', 'utf8')
}

const json = (relative, value) => write(relative, JSON.stringify(value, null, 2))
const mText = (value) => '"' + value.replaceAll('"', '""') + '"'
const mList = (values) => '{' + values.map(mText).join(', ') + '}'

const amountColumns = fields.filter(({ kind }) => kind === 'number' || kind === 'percent').map(({ key }) => key)
const percentColumns = fields.filter(({ kind }) => kind === 'percent').map(({ key }) => key)
const keyList = mList(fields.map(({ key }) => key))
const sampleCsvRows = scenariosCsv(seeds).trimEnd().split('\r\n')
const sourceQuery = [
  'let',
  '    ExpectedColumns = ' + keyList + ',',
  '    SampleCsv = Text.Combine({',
  ...sampleCsvRows.map((row, index) => '        ' + mText(row) + (index === sampleCsvRows.length - 1 ? '' : ',')),
  '    }, "#(lf)"),',
  '    ParseCsv = (content as binary) as table =>',
  '        Table.PromoteHeaders(',
  '            Csv.Document(content, [Delimiter = ",", Encoding = 65001, QuoteStyle = QuoteStyle.Csv]),',
  '            [PromoteAllScalars = true]),',
  '    Normalize = (input as table) as table =>',
  '        let',
  '            Selected = Table.SelectColumns(input, ExpectedColumns),',
  '            ParsedAmounts = Table.TransformColumns(Selected, List.Transform(' + mList(amountColumns) + ',',
  '                (key) => {key, each if _ = null or _ = "" then null else Number.FromText(_, "en-US"), type nullable number})),',
  '            ParsedRates = Table.TransformColumns(ParsedAmounts, List.Transform(' + mList(percentColumns) + ',',
  '                (key) => {key, each if _ = null then null else _ / 100, type nullable number})),',
  '            Timestamp = Table.TransformColumns(ParsedRates, {',
  '                {"saved_at", each DateTimeZone.RemoveZone(DateTimeZone.SwitchZone(DateTimeZone.FromText(_, [Culture = "en-US"]), 0)), type datetime}}),',
  '            TextTypes = Table.TransformColumnTypes(Timestamp, {' + fields.filter(({ kind }) => kind === 'text').map(({ key }) => '{' + mText(key) + ', type text}').join(', ') + '}, "en-US")',
  '        in TextTypes,',
  '    Fetch = () as nullable table =>',
  '        let',
  '            Csv = Web.Contents(ScenarioApiBaseUrl, [RelativePath = "api/reports/scenarios.csv", Timeout = #duration(0, 0, 0, 8), IsRetry = true]),',
  '            Data = Table.Buffer(Normalize(ParseCsv(Csv))),',
  '            ValidRows = Table.RowCount(Table.SelectRows(Data, each [scenario_id] <> null and [scenario_id] <> "" and',
  '                [saved_at] <> null and [primary_value] <> null and List.Contains({"tvm", "bond", "equity", "returns"}, [tool]))),',
  '            HasErrors = not Table.IsEmpty(Table.SelectRowsWithErrors(Data))',
  '        in if HasErrors or ValidRows = 0 or ValidRows <> Table.RowCount(Data) then null else Data,',
  '    Backend = if ScenarioApiBaseUrl = null or Text.Trim(ScenarioApiBaseUrl) = "" then null else (try Fetch() otherwise null),',
  '    Inputs = if Backend = null then Normalize(ParseCsv(Text.ToBinary(SampleCsv, TextEncoding.Utf8))) else Backend,',
  '    Source = Table.AddColumn(Inputs, "data_source", each if Backend = null then "Illustrative samples" else "Saved web app scenarios", type text),',
  '    Units = Table.AddColumn(Source, "unit", each if [primary_unit] = "currency" then [currency] else if [primary_unit] = "percent" then "%" else [primary_unit], type text),',
  '    Scenario = Table.AddColumn(Units, "scenario", each',
  '        (if [issuer] = null or [issuer] = "" then [primary_label] else [issuer]) & " · " &',
  '        DateTime.ToText([saved_at], [Format = "MMM d HH:mm", Culture = "en-US"]) & " · " & Text.End([scenario_id], 6), type text),',
  '    Renamed = Table.RenameColumns(Scenario, {' + columns.map(({ key, label }) => '{' + mText(key) + ', ' + mText(label) + '}').join(', ') + '})',
  'in',
  '    Renamed',
].join('\n')

const aggregate = (column, functionName = 'AVERAGE') => functionName + "('Scenarios'[" + column + '])'
const measures = [
  ['Scenario count', "COALESCE(COUNTROWS('Scenarios'), 0)", '#,0'],
  ['Median bond yield', aggregate('Bond yield', 'MEDIAN'), percentFormat],
  ['Median modified duration', aggregate('Modified duration (years)', 'MEDIAN'), '0.00 "y"'],
  ['Median annualized volatility', aggregate('Annualized volatility', 'MEDIAN'), percentFormat],
  ['Median required return', aggregate('Required return', 'MEDIAN'), percentFormat],
  ['Dataset mode', "CALCULATE(SELECTEDVALUE('Scenarios'[Data source]), REMOVEFILTERS('Scenarios'))", null],
  ...[
    ['Coupon rate', 'Bond coupon'], ['Yield to maturity', 'Bond yield'], ['TVM annual rate', 'Annual rate'],
    ['Average period return', 'Mean return'], ['Compound return', 'Total return'],
    ['Annualized return volatility', 'Annualized volatility'], ['Dividend growth rate', 'Dividend growth'],
    ['Required return rate', 'Required return'],
  ].map(([name, column]) => [name, aggregate(column), percentFormat]),
]

function modelColumn({ label, kind }) {
  const dataType = kind === 'text' ? 'string' : kind === 'datetime' ? 'dateTime' : 'double'
  const format = kind === 'datetime' ? 'yyyy-mm-dd HH:mm' : kind === 'percent' ? percentFormat
    : kind === 'number' ? amountFormat : null
  return {
    name: label, dataType, ...(format ? { formatString: format } : {}),
    lineageTag: lineage('column/' + label), summarizeBy: 'none', sourceColumn: label,
  }
}

function modelMeasure([name, expression, format]) {
  return { name, expression, ...(format ? { formatString: format } : {}), lineageTag: lineage('measure/' + name) }
}

json(projectName + '.pbip', {
  $schema: schemaBase + 'pbip/pbipProperties/1.0.0/schema.json', version: '1.0',
  artifacts: [{ report: { path: reportName } }], settings: { enableAutoRecovery: true },
})
json(reportName + '/definition.pbir', {
  $schema: schemaBase + 'item/report/definitionProperties/2.0.0/schema.json', version: '4.0',
  datasetReference: { byPath: { path: '../' + modelName } },
})
json(modelName + '/definition.pbism', {
  $schema: schemaBase + 'item/semanticModel/definitionProperties/1.0.0/schema.json',
  version: '4.0', settings: { qnaEnabled: false },
})
json(modelName + '/model.bim', {
  compatibilityLevel: 1601,
  model: {
    culture: 'en-US', sourceQueryCulture: 'en-US', defaultPowerBIDataSourceVersion: 'powerBI_V3',
    discourageImplicitMeasures: true,
    dataAccessOptions: { legacyRedirects: true, returnErrorValuesAsNull: true },
    annotations: [
      { name: '__PBI_TimeIntelligenceEnabled', value: '0' },
      { name: 'PBI_QueryOrder', value: JSON.stringify(['ScenarioApiBaseUrl', scenarioTable]) },
    ],
    expressions: [{
      name: 'ScenarioApiBaseUrl', kind: 'm',
      expression: '"http://127.0.0.1:5174" meta [IsParameterQuery = true, Type = "Text", IsParameterQueryRequired = false]',
      lineageTag: lineage('Parameter/ScenarioApiBaseUrl'),
      annotations: [{ name: 'PBI_ResultType', value: 'Text' }],
    }],
    tables: [{
      name: scenarioTable, lineageTag: lineage('table'),
      columns: columns.map(modelColumn), measures: measures.map(modelMeasure),
      partitions: [{ name: scenarioTable, mode: 'import', source: { type: 'm', expression: sourceQuery.split('\n') } }],
      annotations: [{ name: 'PBI_ResultType', value: 'Table' }],
    }],
  },
})

const themeFile = 'CashFlowLab.json'
json(reportName + '/StaticResources/RegisteredResources/' + themeFile, {
  name: projectName, dataColors: [palette.blue, palette.teal, palette.amber, '#7767A9'],
  background: palette.canvas, foreground: palette.ink, tableAccent: palette.blue,
})
json(definition + '/version.json', { $schema: schema('versionMetadata'), version: '2.0.0' })
json(definition + '/report.json', {
  $schema: schema('report'), layoutOptimization: 'None',
  themeCollection: {
    baseTheme: { name: 'CY24SU06', reportVersionAtImport: '5.55', type: 'SharedResources' },
    customTheme: { name: projectName, reportVersionAtImport: '5.55', type: 'RegisteredResources' },
  },
  resourcePackages: [
    { name: 'SharedResources', type: 'SharedResources', items: [{ name: 'CY24SU06', path: 'BaseThemes/CY24SU06.json', type: 'BaseTheme' }] },
    { name: 'RegisteredResources', type: 'RegisteredResources', items: [{ name: projectName, path: themeFile, type: 'CustomTheme' }] },
  ],
})

const column = (name, source = { Entity: scenarioTable }) => ({ Column: { Expression: { SourceRef: source }, Property: name } })
const measure = (name) => ({ Measure: { Expression: { SourceRef: { Entity: scenarioTable } }, Property: name } })
const literal = (value) => ({ Literal: { Value: typeof value === 'string' ? "'" + value.replaceAll("'", "''") + "'" : String(value) } })
const expression = (value) => ({ expr: literal(value) })
const formatNumber = (value) => ({ expr: { Literal: { Value: value + 'D' } } })
const fill = (color) => ({ solid: { color: expression(color) } })
const style = (properties) => [{ properties }]

function toolFilter(id, tools) {
  return {
    name: 'Filter' + objectId(id), field: column('Tool'), type: 'Categorical',
    howCreated: 'User', isLockedInViewMode: true,
    filter: {
      Version: 2, From: [{ Name: 's', Entity: scenarioTable, Type: 0 }],
      Where: [{ Condition: { In: {
        Expressions: [column('Tool', { Source: 's' })], Values: tools.map((tool) => [literal(tool)]),
      } } }],
    },
  }
}

const layer = new Map()
function addVisual(page, key, position, visual, tool) {
  const name = objectId(page + '/' + key)
  const z = (layer.get(page) ?? 0) + 1000
  layer.set(page, z)
  json(definition + '/pages/' + page + '/visuals/' + name + '/visual.json', {
    $schema: schema('visualContainer'), name,
    position: { ...position, z, tabOrder: z },
    ...(tool ? { filterConfig: { filters: [toolFilter(page + '/' + key, [tool])] } } : {}),
    visual,
  })
}

function textbox(page, key, position, copy) {
  addVisual(page, key, position, {
    visualType: 'textbox',
    objects: { general: style({ paragraphs: copy.map(({ content, size, color, heading }) => ({
      horizontalTextAlignment: 'left',
      textRuns: [{ value: content, textStyle: { fontFamily: heading ? 'Segoe UI Semibold' : 'Segoe UI', fontSize: size + 'px', color } }],
    })) }) },
    visualContainerObjects: { background: style({ show: expression(false) }) },
  })
}

function chrome(title) {
  return {
    title: style({ show: expression(true), text: expression(title), fontColor: fill(palette.ink), fontSize: formatNumber(14) }),
    background: style({ show: expression(true), color: fill(palette.paper) }),
    border: style({ show: expression(true), color: fill(palette.line) }),
  }
}

function projection(value, active = false) {
  const binding = value.Column ?? value.Measure
  return { field: value, queryRef: scenarioTable + '.' + binding.Property, nativeQueryRef: binding.Property, ...(active ? { active } : {}) }
}

const box = (x, y, width, height) => ({ x, y, width, height })
function card(page, key, x, width, title, metric) {
  addVisual(page, key, box(x, 111, width, 86), {
    visualType: 'card',
    query: { queryState: { Values: { projections: [projection(measure(metric))] } } },
    objects: {
      labels: style({ color: fill(palette.ink), fontSize: formatNumber(22) }),
      categoryLabels: style({ show: expression(false) }),
    },
    visualContainerObjects: chrome(title),
  })
}

function chart(page, key, kind, title, x, labels, tool) {
  const scenario = column('Scenario')
  addVisual(page, key, box(x, 217, 604, 270), {
    visualType: kind,
    query: {
      queryState: { Category: { projections: [projection(scenario, true)] }, Y: { projections: labels.map((name) => projection(measure(name))) } },
      sortDefinition: { sort: [{ field: scenario, direction: 'Ascending' }] },
    },
    visualContainerObjects: chrome(title),
  }, tool)
}

function table(page) {
  const list = ['Saved at UTC', 'Scenario', 'Tool', 'Calculation', 'Result label', 'Result', 'Unit', 'Currency'].map((name) => column(name))
  addVisual(page, 'scenario-table', box(28, 505, 1224, 172), {
    visualType: 'tableEx',
    query: {
      queryState: { Values: { projections: list.map((value) => projection(value)) } },
      sortDefinition: { sort: [{ field: list[0], direction: 'Descending' }] },
    },
    objects: { columnHeaders: style({ autoSizeColumnWidth: expression(true) }), total: style({ totals: expression(false) }) },
    visualContainerObjects: chrome('Scenario ledger'),
  })
}

const fixedIncomePage = objectId('fixed-income-tvm')
const quantitativePage = objectId('quant-equity')
json(definition + '/pages/pages.json', {
  $schema: schema('pagesMetadata'), pageOrder: [fixedIncomePage, quantitativePage], activePageName: fixedIncomePage,
})

function page(id, title, subtitle, tools, cards, footer) {
  json(definition + '/pages/' + id + '/page.json', {
    $schema: schema('page'), name: id, displayName: title, displayOption: 'FitToPage', height: 736, width: 1280,
    filterConfig: { filters: [toolFilter(id, tools)] },
    objects: { background: style({ color: fill(palette.canvas), transparency: formatNumber(0) }) },
  })
  textbox(id, 'heading', box(25, 20, 930, 78), [
    { content: title, size: 36, color: palette.ink, heading: true },
    { content: subtitle, size: 16, color: palette.quiet },
  ])
  card(id, 'dataset-mode', 958, 294, 'Data source', 'Dataset mode')
  const cardPositions = [[28, 230], [278, 316], [614, 324]]
  cards.forEach(([title, metric], index) => card(id, metric, ...cardPositions[index], title, metric))
  table(id)
  textbox(id, 'caption', box(25, 692, 1226, 35), [{ content: footer, size: 13, color: palette.quiet }])
}

page(fixedIncomePage, 'Fixed Income & TVM', 'Bond yield and duration alongside time value of money assumptions.',
  ['bond', 'tvm'], [['Scenarios', 'Scenario count'], ['Median yield to maturity', 'Median bond yield'], ['Median modified duration', 'Median modified duration']],
  'Rate charts use percentages. Monetary outputs retain their original currency in the ledger.')
chart(fixedIncomePage, 'bond-rates', 'clusteredColumnChart', 'Bond coupon and yield to maturity', 28, ['Coupon rate', 'Yield to maturity'], 'bond')
chart(fixedIncomePage, 'tvm-rates', 'columnChart', 'Time value of money annual rates', 648, ['TVM annual rate'], 'tvm')

page(quantitativePage, 'Quant & Equity', 'Historical return scenarios and dividend valuation assumptions.',
  ['returns', 'equity'], [['Scenarios', 'Scenario count'], ['Median annualized volatility', 'Median annualized volatility'], ['Median required return', 'Median required return']],
  'Mean returns use the input frequency. Total return compounds across the input sample. Volatility is annualized as shown.')
chart(quantitativePage, 'return-statistics', 'clusteredColumnChart', 'Return and volatility scenarios', 28, ['Average period return', 'Compound return', 'Annualized return volatility'], 'returns')
chart(quantitativePage, 'equity-rates', 'clusteredColumnChart', 'Dividend growth and required return', 648, ['Dividend growth rate', 'Required return rate'], 'equity')

write('README.md', [
  '# Cash Flow Lab Power BI report', '',
  'Extract the entire archive and open `Cash Flow Lab.pbip` in a current version of Power BI Desktop on Windows. The project includes two report pages, its editable semantic model, and twelve embedded illustrative scenarios.', '',
  'If Desktop asks to enable the enhanced report format, enable **Store reports using enhanced metadata format (PBIR)** under **File → Options and settings → Options → Preview features** and restart Desktop, or use a current Desktop release.', '',
  '## Reflect changes from the web app', '',
  '1. Run Cash Flow Lab on `http://127.0.0.1:5174` and save a scenario in the app. Open `http://127.0.0.1:5174/api/reports/scenarios.csv` to confirm that the saved row is present.',
  '2. Open the Power BI project and select **Home → Refresh**. If prompted for Web credentials, choose **Anonymous** for the local endpoint.',
  '3. Check **Data source** on either page. **Saved web app scenarios** means the report imported the current backend rows. **Illustrative samples** means the endpoint returned no usable rows or could not be read.', '',
  'Power BI imports a copy at refresh time. Save the updated calculation in the web app, then refresh the report to see the change. The ledger shows the result, its unit, and the source currency for each scenario.', '',
  'Under **Transform data → Edit parameters**, set `ScenarioApiBaseUrl` to the backend origin if your app uses a different local port or a hosted HTTPS address. The report appends `/api/reports/scenarios.csv`. Set the parameter to an empty value to use the embedded sample data offline.', '',
  '## Power BI Service', '',
  'For scheduled refresh, publish the report and configure source credentials and refresh on its semantic model. An endpoint reachable only inside your network needs a configured on-premises data gateway on a machine that can reach it. A hosted HTTPS endpoint must be reachable from the service and use supported credentials. Set the source parameter and confirm an on-demand refresh shows saved web app scenarios before enabling a schedule.', '',
  '[Microsoft Learn: Power BI data refresh](https://learn.microsoft.com/power-bi/connect-data/refresh-data) · [Microsoft Learn: On-premises gateways](https://learn.microsoft.com/power-bi/connect-data/service-gateway-onprem)',
].join('\n'))

const archiveFolder = join(root, 'public')
const archive = join(archiveFolder, 'power-bi.zip')
const entries = [projectName + '.pbip', reportName, modelName, 'README.md']
mkdirSync(archiveFolder, { recursive: true })
if (process.platform === 'win32') {
  execFileSync('tar', ['-acf', archive, '--exclude=.pbi', '-C', output, ...entries], { stdio: 'inherit' })
} else {
  execFileSync('zip', ['-qr', archive, ...entries, '-x', '*/.pbi/*'], { cwd: output, stdio: 'inherit' })
}
console.log('Built the two-page Cash Flow Lab Power BI project with ' + seeds.length + ' offline sample scenarios.')
