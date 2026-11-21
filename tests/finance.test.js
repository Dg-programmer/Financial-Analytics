import assert from "node:assert/strict";
import test from "node:test";
import { calculate } from "../shared/finance.js";

function close(actual, expected, tolerance = 1e-9) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} differs from ${expected} by more than ${tolerance}`);
}

function metric(result, key) {
  return result.metrics.find((observation) => observation.key === key)?.value;
}

const tvm = { frequency: 1, timing: "end" };
const bond = { faceValue: 1_000, couponRate: 6, years: 2, frequency: 2 };

test("TVM discounts a lump sum and accepts an omitted solved field", () => {
  const result = calculate("tvm", { ...tvm, solveFor: "pv", fv: 121, pmt: 0, rate: 10, periods: 2 });
  close(result.primary.value, -100);
  close(result.series.points[0].value, 100);
  close(result.series.points.at(-1).value, 121);
  assert.equal(result.primary.unit, "currency");
});

test("TVM distinguishes end and beginning payment timing", () => {
  const input = { ...tvm, solveFor: "fv", pv: 0, pmt: -100, rate: 10, periods: 3 };
  close(calculate("tvm", input).primary.value, 331);
  close(calculate("tvm", { ...input, timing: "begin" }).primary.value, 364.1);
});

test("TVM solves a monthly amortizing payment with a nominal annual rate", () => {
  const result = calculate("tvm", {
    ...tvm, solveFor: "pmt", pv: 100_000, fv: 0, rate: 6, periods: 360, frequency: 12,
  });
  close(result.primary.value, -599.5505251527569);
  close(metric(result, "effectiveRate"), 6.167781186449918);
  close(result.series.points.at(-1).value, 0, 1e-7);
});

test("TVM solves for a nominal annual rate including zero and negative rates", () => {
  const terms = { ...tvm, solveFor: "rate", pv: -1_000, pmt: 0, periods: 2 };
  close(calculate("tvm", { ...terms, fv: 1_020.1, frequency: 12 }).primary.value, 12);
  close(calculate("tvm", { ...terms, fv: 1_000 }).primary.value, 0);
  close(calculate("tvm", { ...terms, fv: 810 }).primary.value, -10);
});

test("TVM solves period counts with due payments and uses the zero-rate limit", () => {
  const terms = { ...tvm, solveFor: "periods", pv: -100, pmt: -25 };
  close(calculate("tvm", { ...terms, fv: 198.515625, rate: 5, timing: "begin" }).primary.value, 3);
  close(calculate("tvm", { ...terms, fv: 175, rate: 0 }).primary.value, 3);
});

test("TVM handles fractional solved periods and a near-zero annual rate", () => {
  const terms = { ...tvm, pv: -100, pmt: -25, rate: 1e-9 };
  const result = calculate("tvm", { ...terms, solveFor: "fv", periods: 2.5 });
  close(result.primary.value, 162.5, 1e-7);
  close(calculate("tvm", { ...terms, solveFor: "periods", fv: result.primary.value }).primary.value, 2.5);
  close(result.series.points.at(-1).x, 2.5);
});

test("TVM rejects invalid, ambiguous, and indeterminate inputs", () => {
  assert.throws(() => calculate("tvm", { ...tvm, solveFor: "rate", pv: -100, pmt: 230, fv: -362, periods: 2 }), /multiple rates/);
  assert.throws(() => calculate("tvm", { ...tvm, solveFor: "rate", pv: 100, pmt: 25, fv: 10, periods: 2 }), /No rate/);
  assert.throws(() => calculate("tvm", { ...tvm, solveFor: "pmt", pv: -100, fv: 100, periods: 0, rate: 10 }), /zero periods/);
  assert.throws(() => calculate("tvm", { ...tvm, solveFor: "fv", pv: -100, pmt: 0, periods: 1, rate: -100 }), /above/);
});

test("Bond prices a coupon bond at par and reconciles to cash-flow present values", () => {
  const result = calculate("bond", { ...bond, solveFor: "price", yieldRate: 6 });
  close(result.primary.value, 1_000);
  close(metric(result, "couponPayment"), 30);
  assert.equal(result.series.points.length, 4);
  close(result.series.points.at(-1).value, 1_030);
  close(result.series.points.reduce((total, point) => total + point.secondary, 0), 1_000);
  assert.ok(result.sensitivity.points[0].value > result.sensitivity.points.at(-1).value);
});

test("Bond present values reflect different coupon and discount rates", () => {
  const result = calculate("bond", { ...bond, solveFor: "price", years: 3, couponRate: 5, yieldRate: 8 });
  const payments = [25, 25, 25, 25, 25, 1_025];
  const expected = payments.reduce((total, value, index) => total + value / (1.04 ** (index + 1)), 0);
  close(result.primary.value, expected);
  close(calculate("bond", { ...bond, solveFor: "ytm", years: 3, couponRate: 5, marketPrice: expected }).primary.value, 8);
});

test("Bond finds negative or positive zero-coupon YTM and duration", () => {
  for (const marketPrice of [800, 1_100]) {
    const result = calculate("bond", { ...bond, solveFor: "ytm", couponRate: 0, years: 5, frequency: 1, marketPrice });
    const expectedRate = (1_000 / marketPrice) ** (1 / 5) - 1;
    close(result.primary.value, expectedRate * 100);
    close(metric(result, "price"), marketPrice);
    close(metric(result, "duration"), 5 / (1 + expectedRate));
    close(metric(result, "convexity"), 30 / (1 + expectedRate) ** 2);
  }
});

test("Bond validates whole coupon periods and a positive market price", () => {
  assert.throws(() => calculate("bond", { ...bond, solveFor: "price", yieldRate: 5, years: 2.1 }), /whole number of coupon periods/);
  assert.throws(() => calculate("bond", { ...bond, solveFor: "ytm", marketPrice: 0 }), /greater than zero/);
});

test("Gordon valuation discounts D1 and shows lower value at a higher required return", () => {
  const result = calculate("equity", { dividend: 2, growthRate: 5, requiredReturn: 8 });
  close(result.primary.value, 70);
  close(metric(result, "nextDividend"), 2.1);
  close(result.series.points[1].value, 2.1);
  close(result.sensitivity.points.find((point) => point.x === 8).value, 70);
  assert.ok(result.sensitivity.points[0].value > result.sensitivity.points.at(-1).value);
});

test("Gordon valuation rejects a non-converging model and explains a zero dividend", () => {
  assert.throws(() => calculate("equity", { dividend: 2, growthRate: 8, requiredReturn: 8 }), /greater than dividend growth/);
  const result = calculate("equity", { dividend: 0, growthRate: 2, requiredReturn: 4 });
  assert.equal(result.primary.value, 0);
  assert.ok(result.warnings[0].includes("zero starting dividend"));
});

test("Return statistics use multiplicative compounding and sample volatility", () => {
  const result = calculate("returns", { returns: [20, -10], periodsPerYear: 12 });
  close(metric(result, "mean"), 5);
  close(metric(result, "sampleVolatility"), Math.sqrt(450));
  close(metric(result, "annualizedVolatility"), Math.sqrt(450 * 12));
  close(metric(result, "totalReturn"), 8);
  close(metric(result, "annualizedReturn"), (1.08 ** 6 - 1) * 100);
  close(metric(result, "maximumDrawdown"), 10);
  close(result.primary.value, (Math.sqrt(1.08) - 1) * 100);
  close(result.series.points.at(-1).value, 108);
});

test("Return statistics preserve zero wealth after a total loss and reject out-of-domain values", () => {
  const result = calculate("returns", { returns: [-100, 30], periodsPerYear: 12 });
  assert.equal(result.primary.value, -100);
  assert.equal(metric(result, "maximumDrawdown"), 100);
  assert.equal(result.series.points.at(-1).value, 0);
  assert.throws(() => calculate("returns", { returns: [-100.01, 1], periodsPerYear: 12 }), /Return 1/);
  assert.throws(() => calculate("returns", { returns: [5], periodsPerYear: 12 }), /between 2/);
});
