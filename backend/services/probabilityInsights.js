/**
 * Probabilistic spending insights via bootstrap resampling of daily totals.
 * No external ML libs — Monte Carlo style simulation for transparency and deployability.
 */

const DEFAULT_ITERATIONS = 5000;

function localDateKey(d) {
  const x = new Date(d);
  const y = x.getFullYear();
  const m = String(x.getMonth() + 1).padStart(2, "0");
  const day = String(x.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/**
 * @param {Array<{ date: Date, amount: number }>} records
 * @param {number} lookbackDays
 * @returns {number[]} one total per calendar day (zeros included), oldest → newest
 */
function buildDailyTotals(records, lookbackDays) {
  const byDay = {};
  for (const r of records) {
    const key = localDateKey(r.date);
    const amt = Number(r.amount) || 0;
    byDay[key] = (byDay[key] || 0) + amt;
  }

  const dailyTotals = [];
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - (lookbackDays - 1));

  for (let i = 0; i < lookbackDays; i++) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    dailyTotals.push(byDay[localDateKey(d)] || 0);
  }
  return dailyTotals;
}

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = (sorted.length - 1) * (p / 100);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

/**
 * Bootstrap: sum of `horizonDays` independent draws from daily totals.
 */
function bootstrapTotals(dailyTotals, horizonDays, iterations = DEFAULT_ITERATIONS) {
  if (!dailyTotals.length || horizonDays < 1) return [];
  const samples = [];
  const n = dailyTotals.length;
  for (let i = 0; i < iterations; i++) {
    let sum = 0;
    for (let d = 0; d < horizonDays; d++) {
      sum += dailyTotals[Math.floor(Math.random() * n)];
    }
    samples.push(sum);
  }
  samples.sort((a, b) => a - b);
  return samples;
}

/**
 * Paired bootstrap: same historical day index for expense + income each simulated day (preserves co-movement).
 */
function bootstrapPaired(expenseDaily, incomeDaily, horizonDays, iterations = DEFAULT_ITERATIONS) {
  if (!expenseDaily.length || horizonDays < 1) return { expense: [], income: [], net: [] };
  const n = expenseDaily.length;
  const inc = incomeDaily && incomeDaily.length === n ? incomeDaily : new Array(n).fill(0);
  const expense = [];
  const income = [];
  const net = [];
  for (let i = 0; i < iterations; i++) {
    let eSum = 0;
    let iSum = 0;
    for (let d = 0; d < horizonDays; d++) {
      const j = Math.floor(Math.random() * n);
      eSum += expenseDaily[j];
      iSum += inc[j] || 0;
    }
    expense.push(eSum);
    income.push(iSum);
    net.push(iSum - eSum);
  }
  expense.sort((a, b) => a - b);
  income.sort((a, b) => a - b);
  net.sort((a, b) => a - b);
  return { expense, income, net };
}

function summaryFromSamples(samples) {
  if (!samples.length) {
    return {
      mean: 0,
      p10: 0,
      p25: 0,
      p50: 0,
      p75: 0,
      p90: 0,
      min: 0,
      max: 0,
    };
  }
  const sum = samples.reduce((a, b) => a + b, 0);
  return {
    mean: sum / samples.length,
    p10: percentile(samples, 10),
    p25: percentile(samples, 25),
    p50: percentile(samples, 50),
    p75: percentile(samples, 75),
    p90: percentile(samples, 90),
    min: samples[0],
    max: samples[samples.length - 1],
  };
}

function fractionOver(samples, threshold) {
  if (!samples.length || threshold == null || Number.isNaN(Number(threshold))) return null;
  const t = Number(threshold);
  let c = 0;
  for (const s of samples) if (s > t) c++;
  return c / samples.length;
}

function reliabilityScore(dailyTotals, lookbackDays, horizonDays) {
  const nonzero = dailyTotals.filter((x) => x > 0).length;
  const density = nonzero / Math.max(lookbackDays, 1);
  const horizonRatio = Math.min(horizonDays / Math.max(lookbackDays, 1), 1);
  const raw = 0.45 * Math.min(density * 2, 1) + 0.35 * Math.min(nonzero / 30, 1) + 0.2 * (1 - horizonRatio);
  return Math.round(Math.min(1, Math.max(0, raw)) * 1000) / 1000;
}

/**
 * @param {object} opts
 * @param {number[]} opts.expenseDaily
 * @param {number[]} [opts.incomeDaily] — same length as lookback; optional for net outlook
 * @param {number} opts.lookbackDays
 * @param {number} opts.horizonDays
 * @param {number|null} [opts.budget]
 */
function runProbabilityInsights(opts) {
  const {
    expenseDaily,
    incomeDaily,
    lookbackDays,
    horizonDays,
    budget,
    iterations = DEFAULT_ITERATIONS,
  } = opts;

  const hasIncome =
    incomeDaily &&
    incomeDaily.length === expenseDaily.length &&
    incomeDaily.some((x) => x > 0);

  let expenseSamples;
  let expenseForecast;
  let pOverBudget;
  let netOutlook = null;

  if (hasIncome) {
    const paired = bootstrapPaired(expenseDaily, incomeDaily, horizonDays, iterations);
    expenseSamples = paired.expense;
    expenseForecast = summaryFromSamples(paired.expense);
    pOverBudget = fractionOver(paired.expense, budget);
    const netSamples = paired.net;
    netOutlook = {
      forecast: summaryFromSamples(netSamples),
      /** Fraction of simulations where (income − expenses) < 0 */
      probabilityDeficit: netSamples.filter((x) => x < 0).length / netSamples.length,
    };
  } else {
    expenseSamples = bootstrapTotals(expenseDaily, horizonDays, iterations);
    expenseForecast = summaryFromSamples(expenseSamples);
    pOverBudget = fractionOver(expenseSamples, budget);
  }

  return {
    method: hasIncome ? "monte_carlo_bootstrap_paired" : "monte_carlo_bootstrap",
    iterations,
    lookbackDays,
    horizonDays,
    expenseForecast,
    probabilityOverBudget: pOverBudget,
    budget: budget != null ? Number(budget) : null,
    reliabilityScore: reliabilityScore(expenseDaily, lookbackDays, horizonDays),
    netOutlook,
    sampleCount: expenseSamples.length,
  };
}

module.exports = {
  buildDailyTotals,
  bootstrapTotals,
  bootstrapPaired,
  summaryFromSamples,
  runProbabilityInsights,
  localDateKey,
};
