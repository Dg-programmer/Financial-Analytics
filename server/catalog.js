export const currencies = ['INR', 'USD', 'EUR']

export const sampleIssuers = [
  {
    id: 'meridian-consumer',
    name: 'Meridian Consumer',
    currency: 'INR',
    kind: 'sample',
    bond: { solveFor: 'price', faceValue: 1000, couponRate: 8, yieldRate: 8, years: 5, frequency: 2, marketPrice: 1000 },
    equity: { dividend: 6, growthRate: 4, requiredReturn: 10 },
    returns: { returns: [2.1, -1.2, 3.4, 0.7, -2.5, 2.8], periodsPerYear: 12 },
  },
  {
    id: 'northline-infrastructure',
    name: 'Northline Infrastructure',
    currency: 'INR',
    kind: 'sample',
    bond: { solveFor: 'price', faceValue: 1000, couponRate: 7.5, yieldRate: 8.25, years: 6, frequency: 2, marketPrice: 965 },
    equity: { dividend: 8, growthRate: 3, requiredReturn: 10.5 },
    returns: { returns: [1.2, -2, 4.1, -1.5, 2.1, 3.2], periodsPerYear: 12 },
  },
  {
    id: 'harbor-utilities',
    name: 'Harbor Utilities',
    currency: 'INR',
    kind: 'sample',
    bond: { solveFor: 'price', faceValue: 1000, couponRate: 7.25, yieldRate: 7, years: 8, frequency: 2, marketPrice: 1015 },
    equity: { dividend: 12, growthRate: 2.5, requiredReturn: 9 },
    returns: { returns: [0.5, 1.1, -0.9, 0.7, 1.6, -0.4], periodsPerYear: 12 },
  },
]
