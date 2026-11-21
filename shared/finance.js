const RATE_LOG_LIMIT = 18;
const MAX_TVM_PERIODS = 12_000;
const MAX_BOND_PAYMENTS = 1_200;
const MAX_RETURN_OBSERVATIONS = 10_000;
const pointFormatter = new Intl.NumberFormat("en-US", { maximumFractionDigits: 4 });

function finite(value, label) {
  if (!Number.isFinite(value)) throw new RangeError(`${label} must be a finite number.`);
  return value;
}

function within(value, label, minimum, maximum) {
  finite(value, label);
  if (value < minimum || value > maximum) {
    throw new RangeError(`${label} must be between ${minimum} and ${maximum}.`);
  }
  return value;
}

function positive(value, label) {
  finite(value, label);
  if (value <= 0) throw new RangeError(`${label} must be greater than zero.`);
  return value;
}

function annualFrequency(value, label) {
  within(value, label, 1, 366);
  if (!Number.isInteger(value)) throw new RangeError(`${label} must be a whole number.`);
  return value;
}

function periodicRate(annualPercent, frequency, label) {
  const rate = finite(annualPercent, label) / 100 / frequency;
  if (rate <= -1) throw new RangeError(`${label} must give a periodic rate above −100%.`);
  return rate;
}

function verifyResult(value) {
  if (!Number.isFinite(value)) throw new RangeError("This combination exceeds the calculator’s numerical range.");
  return value === 0 ? 0 : value;
}

function choice(value, choices, label) {
  if (!choices.includes(value)) throw new RangeError(`Select a valid ${label}.`);
  return value;
}

function amount(label, value, unit) {
  return { label, value: verifyResult(value), unit };
}

const metric = (key, label, value, unit) => ({ key, ...amount(label, value, unit) });
const series = (label, xLabel, yLabel, unit, points) => ({ label, xLabel, yLabel, unit, points });
const formatPoint = (value) => pointFormatter.format(value);
const nonzeroProduct = (value, factor) => (value === 0 ? 0 : value * factor);

function oppositeSigns(first, second) {
  return (first < 0 && second > 0) || (first > 0 && second < 0);
}

function bisect(evaluate, lower, upper) {
  let lowerValue = evaluate(lower);
  const upperValue = evaluate(upper);
  if (lowerValue === 0) return lower;
  if (upperValue === 0) return upper;
  if (!oppositeSigns(lowerValue, upperValue)) return null;

  for (let step = 0; step < 100; step += 1) {
    const middle = lower + (upper - lower) / 2;
    const middleValue = evaluate(middle);
    if (middleValue === 0 || middle === lower || middle === upper) return middle;
    if (oppositeSigns(lowerValue, middleValue)) {
      upper = middle;
    } else {
      lower = middle;
      lowerValue = middleValue;
    }
  }
  return lower + (upper - lower) / 2;
}

function tvmFactors(rate, periods, timing, discount = false) {
  const exponent = periods * Math.log1p(rate) * (discount ? -1 : 1);
  const lumpSum = Math.exp(exponent);
  const annuity = rate === 0 ? periods : Math.expm1(exponent) / (discount ? -rate : rate);
  return { lumpSum, annuity: annuity * (timing === "begin" ? 1 + rate : 1) };
}

function tvmAccumulated(pv, pmt, rate, periods, timing) {
  const factors = tvmFactors(rate, periods, timing);
  return -(nonzeroProduct(pv, factors.lumpSum) + nonzeroProduct(pmt, factors.annuity));
}

function solveTvmRate({ pv, pmt, fv, periods, timing }) {
  if (periods === 0) throw new RangeError("A rate cannot be determined with zero periods.");
  const scale = Math.max(Math.abs(pv), Math.abs(pmt), Math.abs(fv));
  if (scale === 0) throw new RangeError("A rate cannot be determined from zero cash flows.");
  const present = pv / scale;
  const payment = pmt / scale;
  const future = fv / scale;

  function residual(logGross) {
    const rate = Math.expm1(logGross);
    // Discount for positive rates and compound for negative rates so the lump-sum factor stays bounded.
    const factors = tvmFactors(rate, periods, timing, logGross >= 0);
    if (logGross >= 0) return present + payment * factors.annuity + future * factors.lumpSum;
    return present * factors.lumpSum + payment * factors.annuity + future;
  }

  const samples = 360;
  const roots = [];
  let previousRate = -RATE_LOG_LIMIT;
  let previousValue = residual(previousRate);
  for (let step = 1; step <= samples; step += 1) {
    const logGross = -RATE_LOG_LIMIT + (2 * RATE_LOG_LIMIT * step) / samples;
    const value = residual(logGross);
    if (value === 0) {
      roots.push(logGross);
    } else if (oppositeSigns(previousValue, value)) {
      roots.push(bisect(residual, previousRate, logGross));
    }
    if (roots.length > 1) throw new RangeError("These cash flows produce multiple rates. Review the cash-flow signs.");
    previousRate = logGross;
    previousValue = value;
  }
  if (roots.length === 0) throw new RangeError("No rate fits the entered cash flows in the supported range.");
  return Math.expm1(roots[0]);
}

function solveTvmPeriods({ pv, pmt, fv, timing }, rate) {
  const scale = Math.max(Math.abs(pv), Math.abs(pmt), Math.abs(fv));
  if (scale === 0) throw new RangeError("Periods cannot be determined from zero cash flows.");
  const present = pv / scale;
  const payment = pmt / scale;
  const remaining = -(present + fv / scale);
  const adjustedPayment = payment * (timing === "begin" ? 1 + rate : 1);
  const denominator = present * rate + adjustedPayment;
  if (denominator === 0) throw new RangeError("These cash flows do not determine a unique period count.");

  const periods = rate === 0
    ? remaining / denominator
    : Math.log1p((remaining * rate) / denominator) / Math.log1p(rate);
  if (!Number.isFinite(periods) || periods < 0) {
    throw new RangeError("The cash flows and rate do not give a non-negative period count.");
  }
  return within(periods, "Periods", 0, MAX_TVM_PERIODS);
}

function percentageScenarios(center, calculateValue, isValid) {
  const points = [];
  for (let step = -6; step <= 6; step += 1) {
    const x = center + step / 2;
    if (!isValid(x)) continue;
    const value = calculateValue(x);
    if (Number.isFinite(value)) points.push({ x, label: `${formatPoint(x)}%`, value });
  }
  return points;
}

function calculateTvm(input) {
  const solveFor = choice(input.solveFor, ["pv", "fv", "pmt", "rate", "periods"], "TVM output");
  const timing = choice(input.timing, ["end", "begin"], "payment timing");
  const frequency = annualFrequency(input.frequency, "Payments per year");
  const cashFlows = {
    pv: solveFor === "pv" ? 0 : finite(input.pv, "Present value"),
    fv: solveFor === "fv" ? 0 : finite(input.fv, "Future value"),
    pmt: solveFor === "pmt" ? 0 : finite(input.pmt, "Payment"),
    periods: solveFor === "periods" ? 0 : within(input.periods, "Periods", 0, MAX_TVM_PERIODS),
    timing,
  };
  const rate = solveFor === "rate"
    ? solveTvmRate(cashFlows)
    : periodicRate(input.rate, frequency, "Nominal annual rate");

  if (solveFor === "pv") {
    const discounted = tvmFactors(rate, cashFlows.periods, timing, true);
    cashFlows.pv = -(nonzeroProduct(cashFlows.fv, discounted.lumpSum) + nonzeroProduct(cashFlows.pmt, discounted.annuity));
  }
  if (solveFor === "fv") cashFlows.fv = tvmAccumulated(cashFlows.pv, cashFlows.pmt, rate, cashFlows.periods, timing);
  if (solveFor === "pmt") {
    if (cashFlows.periods === 0) throw new RangeError("A payment cannot be determined with zero periods.");
    if (rate >= 0) {
      const discounted = tvmFactors(rate, cashFlows.periods, timing, true);
      cashFlows.pmt = -(cashFlows.pv + nonzeroProduct(cashFlows.fv, discounted.lumpSum)) / discounted.annuity;
    } else {
      const accumulated = tvmFactors(rate, cashFlows.periods, timing);
      cashFlows.pmt = -(nonzeroProduct(cashFlows.pv, accumulated.lumpSum) + cashFlows.fv) / accumulated.annuity;
    }
  }
  if (solveFor === "periods") cashFlows.periods = solveTvmPeriods(cashFlows, rate);

  const { pv, fv, pmt, periods } = cashFlows;
  const annualRate = rate * frequency * 100;
  const results = {
    pv: ["Present value", pv, "currency"],
    fv: ["Future value", fv, "currency"],
    pmt: ["Payment per period", pmt, "currency"],
    rate: ["Nominal annual rate", annualRate, "percent"],
    periods: ["Number of periods", periods, "number"],
  };
  const intervals = Math.min(100, Math.ceil(periods));
  const points = Array.from({ length: intervals + 1 }, (_, index) => {
    const x = intervals === 0 ? 0 : (periods * index) / intervals;
    return { x, label: `Period ${formatPoint(x)}`, value: verifyResult(tvmAccumulated(pv, pmt, rate, x, timing)) };
  });
  const scenarios = percentageScenarios(annualRate, (scenario) => (
    tvmAccumulated(pv, pmt, scenario / 100 / frequency, periods, timing)
  ), (scenario) => scenario / 100 / frequency > -1);
  return {
    tool: "tvm",
    title: "Time value of money",
    primary: amount(...results[solveFor]),
    metrics: [
      metric("pv", ...results.pv), metric("fv", ...results.fv), metric("pmt", ...results.pmt),
      metric("rate", ...results.rate), metric("periods", ...results.periods),
      metric("effectiveRate", "Effective annual rate", Math.expm1(frequency * Math.log1p(rate)) * 100, "percent"),
    ],
    formula: "PV × (1 + i)^n + PMT × A(i, n) × (1 + i)^d + FV = 0. A(i, n) = [(1 + i)^n − 1] / i, or n when i = 0.",
    explanation: "Divide the nominal annual rate by payments per year to get i. The number of payments is n, and d is 1 for beginning payments or 0 for end payments. Enter outflows as negative and inflows as positive. The balance chart shows the future value that would settle the cash flows at each period.",
    series: series("Accumulated balance", "Payment period", "Balance", "currency", points),
    sensitivity: series("Future value by annual rate", "Nominal annual rate (%)", "Future value", "currency", scenarios),
  };
}

function priceBond(faceValue, couponPayment, periods, rate) {
  const factors = tvmFactors(rate, periods, "end", true);
  return nonzeroProduct(couponPayment, factors.annuity) + faceValue * factors.lumpSum;
}

function calculateBond(input) {
  const solveFor = choice(input.solveFor, ["price", "ytm"], "bond output");
  const faceValue = positive(input.faceValue, "Face value");
  const couponRate = within(input.couponRate, "Annual coupon rate", 0, 1_000);
  const frequency = annualFrequency(input.frequency, "Coupon payments per year");
  const years = positive(input.years, "Years to maturity");
  const exactPeriods = years * frequency;
  const periods = Math.round(exactPeriods);
  if (periods < 1 || Math.abs(exactPeriods - periods) > 1e-8) {
    throw new RangeError("Maturity must contain a whole number of coupon periods.");
  }
  within(periods, "Coupon periods", 1, MAX_BOND_PAYMENTS);
  const couponPayment = verifyResult(faceValue * (couponRate / 100 / frequency));

  let rate;
  if (solveFor === "ytm") {
    const marketPrice = positive(input.marketPrice, "Market price");
    const logGross = bisect((log) => priceBond(faceValue, couponPayment, periods, Math.expm1(log)) - marketPrice,
      -RATE_LOG_LIMIT, RATE_LOG_LIMIT);
    if (logGross === null) throw new RangeError("The market price implies a yield outside the supported range.");
    rate = Math.expm1(logGross);
  } else {
    rate = periodicRate(input.yieldRate, frequency, "Yield to maturity");
  }

  const price = verifyResult(priceBond(faceValue, couponPayment, periods, rate));
  if (price <= 0) throw new RangeError("The calculated price is too small to represent.");
  const nominalYield = rate * 100 * frequency;
  let macaulayDuration = 0;
  let convexity = 0;
  const points = Array.from({ length: periods }, (_, index) => {
    const period = index + 1;
    const x = period / frequency;
    const value = verifyResult(couponPayment + (period === periods ? faceValue : 0));
    const presentValue = verifyResult(nonzeroProduct(value, Math.exp(-period * Math.log1p(rate))));
    const weight = presentValue / price;
    macaulayDuration += x * weight;
    convexity += x * (x + 1 / frequency) * weight;
    return { x, label: `${formatPoint(x)} yr`, value, secondary: presentValue };
  });
  const modifiedDuration = macaulayDuration / (1 + rate);
  convexity /= (1 + rate) ** 2;
  const scenarios = percentageScenarios(nominalYield, (scenario) => (
    priceBond(faceValue, couponPayment, periods, scenario / 100 / frequency)
  ), (scenario) => scenario / 100 / frequency > -1);

  return {
    tool: "bond",
    title: "Fixed-rate bond valuation",
    primary: solveFor === "price" ? amount("Bond price", price, "currency") : amount("Yield to maturity", nominalYield, "percent"),
    metrics: [
      metric("price", "Bond price", price, "currency"),
      metric("ytm", "Nominal annual yield", nominalYield, "percent"),
      metric("couponPayment", "Coupon per payment", couponPayment, "currency"),
      metric("duration", "Modified duration", modifiedDuration, "number"),
      metric("macaulayDuration", "Macaulay duration (years)", macaulayDuration, "number"),
      metric("convexity", "Convexity", convexity, "number"),
    ],
    formula: "Price = Σ [Coupon / (1 + y/m)^t] + Face value / (1 + y/m)^N. Coupon = Face value × annual coupon rate / m.",
    explanation: "A coupon-date valuation discounts each coupon and the maturity payment. Here y is the nominal annual yield, m is the payment frequency, and N is the total number of coupons remaining. Solving for yield finds the rate whose discounted cash flows equal the market price. Modified duration approximates the price response to a small yield change.",
    series: series("Cash flows and present values", "Years", "Cash flow and present value", "currency", points),
    sensitivity: series("Bond price by yield", "Nominal annual yield (%)", "Bond price", "currency", scenarios),
  };
}

function calculateEquity(input) {
  const dividend = within(input.dividend, "Most recent dividend", 0, Number.MAX_VALUE);
  const growth = periodicRate(input.growthRate, 1, "Dividend growth");
  const requiredReturn = periodicRate(input.requiredReturn, 1, "Required return");
  if (requiredReturn <= growth) throw new RangeError("Required return must be greater than dividend growth.");

  const nextDividend = verifyResult(dividend * (1 + growth));
  const value = nextDividend / (requiredReturn - growth);
  const points = Array.from({ length: 11 }, (_, year) => ({
    x: year, label: year === 0 ? "Most recent" : `Year ${year}`,
    value: verifyResult(nonzeroProduct(dividend, (1 + growth) ** year)),
  }));
  const warnings = [];
  if (requiredReturn - growth < 0.01) warnings.push("A spread below one percentage point makes the valuation highly sensitive to either rate.");
  if (dividend === 0) warnings.push("A zero starting dividend implies zero dividends and zero value under constant growth.");
  const scenarios = percentageScenarios(input.requiredReturn, (scenario) => (
    nextDividend / (scenario / 100 - growth)
  ), (scenario) => scenario / 100 > growth);

  return {
    tool: "equity",
    title: "Gordon growth valuation",
    primary: amount("Value per share", value, "currency"),
    metrics: [
      metric("nextDividend", "Next annual dividend", nextDividend, "currency"),
      metric("growthRate", "Annual dividend growth", input.growthRate, "percent"),
      metric("requiredReturn", "Required annual return", input.requiredReturn, "percent"),
      metric("discountSpread", "Return less growth", (requiredReturn - growth) * 100, "percent"),
    ],
    formula: "Value per share = D₁ / (r − g). D₁ = D₀ × (1 + g).",
    explanation: "Grow the most recent annual dividend D₀ by g to get next year’s dividend D₁. Then discount a perpetual stream of dividends that grow at the same rate. The required return r must be higher than growth for the series to converge.",
    series: series("Projected annual dividends", "Years", "Dividend per share", "currency", points),
    sensitivity: series("Value by required return", "Required annual return (%)", "Value per share", "currency", scenarios),
    warnings,
  };
}

function calculateReturns(input) {
  const observations = input.returns;
  if (!Array.isArray(observations) || observations.length < 2 || observations.length > MAX_RETURN_OBSERVATIONS) {
    throw new RangeError(`Enter between 2 and ${MAX_RETURN_OBSERVATIONS} periodic returns.`);
  }
  const periodsPerYear = annualFrequency(input.periodsPerYear, "Periods per year");
  let mean = 0;
  let sumSquaredDifferences = 0;
  let logWealth = 0;
  let peakLogWealth = 0;
  let largestDrawdown = 0;
  const points = [{ x: 0, label: "Start", value: 100 }];

  for (let index = 0; index < observations.length; index += 1) {
    const period = index + 1;
    const value = within(observations[index], `Return ${period}`, -100, Number.MAX_VALUE) / 100;
    const delta = value - mean;
    mean += delta / period;
    sumSquaredDifferences += delta * (value - mean);

    logWealth += Math.log1p(value);
    peakLogWealth = Math.max(peakLogWealth, logWealth);
    largestDrawdown = Math.max(largestDrawdown, -Math.expm1(logWealth - peakLogWealth));
    points.push({ x: period, label: `Period ${period}`, value: verifyResult(Math.exp(logWealth) * 100) });
  }

  const count = observations.length;
  const geometricMean = Math.expm1(logWealth / count) * 100;
  const sampleVolatility = Math.sqrt(Math.max(0, sumSquaredDifferences / (count - 1))) * 100;
  return {
    tool: "returns",
    title: "Return and risk statistics",
    primary: amount("Geometric mean return", geometricMean, "percent"),
    metrics: [
      metric("mean", "Arithmetic mean return", mean * 100, "percent"),
      metric("sampleVolatility", "Sample volatility per period", sampleVolatility, "percent"),
      metric("totalReturn", "Total compounded return", Math.expm1(logWealth) * 100, "percent"),
      metric("annualizedReturn", "Annualized compounded return", Math.expm1(logWealth * (periodsPerYear / count)) * 100, "percent"),
      metric("annualizedVolatility", "Annualized sample volatility", sampleVolatility * Math.sqrt(periodsPerYear), "percent"),
      metric("maximumDrawdown", "Maximum drawdown", largestDrawdown * 100, "percent"),
      metric("observations", "Observations", count, "number"),
    ],
    formula: "Total return = ∏(1 + rᵢ) − 1. Geometric mean = [∏(1 + rᵢ)]^(1/n) − 1. Sample volatility = √[Σ(rᵢ − mean)² / (n − 1)].",
    explanation: "Each periodic return compounds from the previous balance. Geometric mean is the constant periodic return that produces the same final value. Annualized volatility scales sample volatility by the square root of periods per year, assuming equally spaced, uncorrelated returns.",
    series: series("Growth of 100", "Observation", "Wealth index", "number", points),
  };
}

export function calculate(tool, input) {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new RangeError("Enter inputs for the selected calculator.");
  }
  switch (tool) {
    case "tvm": return calculateTvm(input);
    case "bond": return calculateBond(input);
    case "equity": return calculateEquity(input);
    case "returns": return calculateReturns(input);
    default: throw new RangeError("Select a supported finance calculator.");
  }
}
