import { useId } from 'react'
import { formatValue } from '../tools.js'
import '../formula-guide.css'

function Equation({ children }) {
  return <math display="block"><mrow>{children}</mrow></math>
}

function Symbols({ entries }) {
  return <dl className="formula-guide-symbols">{entries.map(([symbol, meaning]) => (
    <div key={symbol}><dt><var>{symbol}</var></dt><dd>{meaning}</dd></div>
  ))}</dl>
}

function WorkedExample({ children }) {
  return <div className="formula-guide-example"><h4>Using your inputs</h4><ol>{children}</ol></div>
}

const tvmSteps = {
  fv: 'Find the future value that balances the starting amount and the regular payments.',
  pv: 'Find today’s amount that balances the future value and the regular payments.',
  pmt: 'Find the equal payment that balances the starting and ending amounts.',
  rate: 'Find the interest rate per period that balances the cash flows, then convert it to a nominal annual rate.',
  periods: 'Find how many periods the amounts need to grow until the cash flows balance.',
}

function TimeValue({ inputs, primary, metric, shown }) {
  return <>
    <p>Move every cash flow to the end of the last period so the amounts can be compared. The starting amount grows for the full term. The regular payments grow from the dates they are made.</p>
    <div className="formula-guide-equations">
      <Equation><mi>PV</mi><mo>×</mo><mi>G</mi><mo>+</mo><mi>PMT</mi><mo>×</mo><mi>A</mi><mo>+</mo><mi>FV</mi><mo>=</mo><mn>0</mn></Equation>
      <div className="formula-guide-equation-set">
        <Equation><mi>G</mi><mo>=</mo><msup><mrow><mo>(</mo><mn>1</mn><mo>+</mo><mi>i</mi><mo>)</mo></mrow><mi>n</mi></msup></Equation>
        <Equation><mi>A</mi><mo>=</mo><mfrac><mrow><msup><mrow><mo>(</mo><mn>1</mn><mo>+</mo><mi>i</mi><mo>)</mo></mrow><mi>n</mi></msup><mo>−</mo><mn>1</mn></mrow><mi>i</mi></mfrac><mo>×</mo><msup><mrow><mo>(</mo><mn>1</mn><mo>+</mo><mi>i</mi><mo>)</mo></mrow><mi>d</mi></msup></Equation>
      </div>
    </div>
    <Symbols entries={[
      ['PV', 'Present value, the cash flow at the start.'],
      ['PMT', 'The equal cash flow paid or received each period.'],
      ['FV', 'Future value, the final cash flow apart from regular payments.'],
      ['i', 'Interest per period as a decimal. Divide the annual rate by payments per year.'],
      ['n', 'Total number of payment periods.'],
      ['d', '0 for payments at the end of a period, 1 for payments at the beginning.'],
      ['G', 'Growth factor for the starting amount.'],
      ['A', 'Growth factor for the series of regular payments.'],
    ]}/>
    <p className="formula-guide-note">Use negative amounts for cash you pay and positive amounts for cash you receive. At zero interest <var>G</var> is 1 and <var>A</var> is <var>n</var>.</p>
    {inputs && <WorkedExample>
      <li>{inputs.solveFor === 'rate'
        ? <>Use the timing and cash amounts to find the rate for one payment period. Convert it to a nominal annual rate using {shown(inputs.frequency)} payments per year.</>
        : <>Use a nominal annual rate of <strong>{shown(inputs.rate, 'percent')}</strong> with <strong>{shown(inputs.frequency)}</strong> {inputs.frequency === 1 ? 'payment' : 'payments'} per year to get the rate per period.</>}</li>
      <li>Payments occur at the <strong>{inputs.timing === 'begin' ? 'start' : 'end'}</strong> of each period. {inputs.solveFor !== 'periods' && <>Apply that timing over <strong>{metric('periods')}</strong> periods.</>}</li>
      <li>{tvmSteps[inputs.solveFor]} The {inputs.solveFor === 'rate' ? 'annual rate' : 'result'} is <strong>{primary}</strong>.</li>
    </WorkedExample>}
  </>
}

function BondValue({ inputs, primary, metric, shown }) {
  return <>
    <p>Discount each coupon to today and add the present value of the face value repaid at maturity. The last payment contains both the last coupon and the face value.</p>
    <div className="formula-guide-equations">
      <Equation>
        <mi>P</mi><mo>=</mo><munderover><mo>∑</mo><mrow><mi>t</mi><mo>=</mo><mn>1</mn></mrow><mi>N</mi></munderover>
        <mfrac><mi>C</mi><msup><mrow><mo>(</mo><mn>1</mn><mo>+</mo><mi>i</mi><mo>)</mo></mrow><mi>t</mi></msup></mfrac><mo>+</mo>
        <mfrac><mi>F</mi><msup><mrow><mo>(</mo><mn>1</mn><mo>+</mo><mi>i</mi><mo>)</mo></mrow><mi>N</mi></msup></mfrac>
      </Equation>
    </div>
    <Symbols entries={[
      ['P', 'Bond price today, measured on a coupon date.'],
      ['C', 'Coupon per payment. Multiply face value by the annual coupon rate and divide by payments per year.'],
      ['F', 'Face value repaid at maturity.'],
      ['i', 'Yield per coupon period. Divide the nominal annual yield by payments per year.'],
      ['t', 'The period in which a coupon is due.'],
      ['N', 'Total number of coupons left.'],
    ]}/>
    <p className="formula-guide-note">If the bond’s price is known, solve for the yield that makes the discounted cash flows equal that price. A higher yield makes the same future payments worth less today.</p>
    {inputs && <WorkedExample>
      <li>Split the <strong>{shown(inputs.couponRate, 'percent')}</strong> annual coupon on <strong>{shown(inputs.faceValue, 'currency')}</strong> face value into {shown(inputs.frequency)} {inputs.frequency === 1 ? 'payment' : 'payments'} per year. Each coupon is <strong>{metric('couponPayment')}</strong>.</li>
      <li>{inputs.solveFor === 'ytm'
        ? <>Set the price to <strong>{shown(inputs.marketPrice, 'currency')}</strong> and find the yield that fits. The nominal annual yield is <strong>{primary}</strong>.</>
        : <>Discount the coupons and the face value using a nominal annual yield of <strong>{metric('ytm')}</strong>. The price today is <strong>{primary}</strong>.</>}</li>
    </WorkedExample>}
  </>
}

function EquityValue({ inputs, primary, metric, shown }) {
  return <>
    <p>Estimate next year’s dividend, then value a stream of dividends that grows at the same rate each year. This is the Gordon growth model.</p>
    <div className="formula-guide-equations formula-guide-equation-set">
      <Equation><msub><mi>V</mi><mn>0</mn></msub><mo>=</mo><mfrac><msub><mi>D</mi><mn>1</mn></msub><mrow><mi>r</mi><mo>−</mo><mi>g</mi></mrow></mfrac></Equation>
      <Equation><msub><mi>D</mi><mn>1</mn></msub><mo>=</mo><msub><mi>D</mi><mn>0</mn></msub><mo>×</mo><mo>(</mo><mn>1</mn><mo>+</mo><mi>g</mi><mo>)</mo></Equation>
    </div>
    <Symbols entries={[
      ['V₀', 'Estimated value per share today.'],
      ['D₀', 'Most recent annual dividend per share.'],
      ['D₁', 'Expected dividend per share next year.'],
      ['r', 'Required annual return as a decimal.'],
      ['g', 'Expected annual dividend growth as a decimal.'],
    ]}/>
    <p className="formula-guide-note">The required return must exceed the growth rate. A smaller gap makes the value more sensitive to either rate.</p>
    {inputs && <WorkedExample>
      <li>Grow the last dividend of <strong>{shown(inputs.dividend, 'currency')}</strong> by <strong>{metric('growthRate')}</strong> to get <strong>{metric('nextDividend')}</strong> for next year.</li>
      <li>Convert the required return of <strong>{metric('requiredReturn')}</strong> and growth rate of <strong>{metric('growthRate')}</strong> to decimals. Divide the next dividend by their difference to get <strong>{primary}</strong> per share.</li>
    </WorkedExample>}
  </>
}

function InvestmentReturns({ inputs, primary, metric }) {
  return <>
    <p>Multiply the growth factors because each period starts with the previous period’s balance. The geometric mean is the constant return per period that would produce the same ending balance.</p>
    <div className="formula-guide-equations formula-guide-equation-set">
      <Equation><mi>G</mi><mo>=</mo><munderover><mo>∏</mo><mrow><mi>t</mi><mo>=</mo><mn>1</mn></mrow><mi>n</mi></munderover><mo>(</mo><mn>1</mn><mo>+</mo><msub><mi>r</mi><mi>t</mi></msub><mo>)</mo></Equation>
      <Equation><mi>R</mi><mo>=</mo><mi>G</mi><mo>−</mo><mn>1</mn></Equation>
      <Equation><mi>g</mi><mo>=</mo><msup><mi>G</mi><mrow><mn>1</mn><mo>/</mo><mi>n</mi></mrow></msup><mo>−</mo><mn>1</mn></Equation>
    </div>
    <Symbols entries={[
      ['rₜ', 'Return for period t as a decimal. A 12% return gives a growth factor of 1.12.'],
      ['n', 'The number of returns over equally spaced periods.'],
      ['G', 'Combined growth factor over all periods.'],
      ['R', 'Total compounded return across all periods.'],
      ['g', 'Geometric mean return per period.'],
    ]}/>
    {inputs && <WorkedExample>
      <li>Multiply the growth factors for your <strong>{metric('observations')}</strong> periods. Subtract 1 to get a total compounded return of <strong>{metric('totalReturn')}</strong>.</li>
      <li>Take the root corresponding to the number of periods, then subtract 1. Your constant equivalent return per period is <strong>{primary}</strong>.</li>
    </WorkedExample>}
    <details className="formula-guide-extra">
      <summary>Arithmetic mean and sample volatility</summary>
      <div className="formula-guide-equations formula-guide-equation-set">
        <Equation><mover><mi>r</mi><mo>¯</mo></mover><mo>=</mo><mfrac><mrow><munderover><mo>∑</mo><mrow><mi>t</mi><mo>=</mo><mn>1</mn></mrow><mi>n</mi></munderover><msub><mi>r</mi><mi>t</mi></msub></mrow><mi>n</mi></mfrac></Equation>
        <Equation><mi>s</mi><mo>=</mo><msqrt><mfrac><mrow><munderover><mo>∑</mo><mrow><mi>t</mi><mo>=</mo><mn>1</mn></mrow><mi>n</mi></munderover><msup><mrow><mo>(</mo><msub><mi>r</mi><mi>t</mi></msub><mo>−</mo><mover><mi>r</mi><mo>¯</mo></mover><mo>)</mo></mrow><mn>2</mn></msup></mrow><mrow><mi>n</mi><mo>−</mo><mn>1</mn></mrow></mfrac></msqrt></Equation>
      </div>
      <p>The arithmetic mean <var>r̄</var> is the sum of the returns divided by their count. Sample volatility <var>s</var> measures how spread out the returns are around that mean. Annualizing it by multiplying by the square root of periods per year assumes equally spaced, uncorrelated returns.</p>
    </details>
  </>
}

const guides = { tvm: TimeValue, bond: BondValue, equity: EquityValue, returns: InvestmentReturns }

export default function FormulaGuide({ result, inputs, currency }) {
  const heading = useId()
  const Guide = guides[result?.tool]
  if (!Guide) return null
  const shown = (value, unit = 'number') => formatValue(value, unit, currency)
  const metric = (key) => {
    const entry = result.metrics.find((item) => item.key === key)
    return shown(entry?.value, entry?.unit)
  }
  const primary = shown(result.primary.value, result.primary.unit)

  return <section className="formula-guide" aria-labelledby={heading}>
    <h3 id={heading}>How the calculation works</h3>
    <Guide inputs={inputs} primary={primary} metric={metric} shown={shown}/>
  </section>
}
