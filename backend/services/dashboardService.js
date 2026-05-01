const mongoose = require("mongoose");
const ExpenseSchema = require("../models/ExpenseModel");
const IncomeSchema = require("../models/IncomeModel");
const { parseDashboardPreset, startOfDay, endOfDay } = require("./dateRanges");

async function sumInRange(Model, userId, start, end, expensePersonalOnly) {
  const uid = new mongoose.Types.ObjectId(userId);
  const match = { userId: uid, date: { $gte: start, $lte: end } };
  if (expensePersonalOnly) match.scope = "personal";
  const agg = await Model.aggregate([
    { $match: match },
    { $group: { _id: null, total: { $sum: "$amount" }, count: { $sum: 1 } } },
  ]);
  return agg[0] || { total: 0, count: 0 };
}

async function categoryExpenseBreakdown(userId, start, end, limit = 8) {
  const uid = new mongoose.Types.ObjectId(userId);
  return ExpenseSchema.aggregate([
    {
      $match: {
        userId: uid,
        scope: "personal",
        date: { $gte: start, $lte: end },
      },
    },
    {
      $group: {
        _id: "$category",
        total: { $sum: "$amount" },
        count: { $sum: 1 },
      },
    },
    { $sort: { total: -1 } },
    { $limit: limit },
    { $project: { category: "$_id", total: 1, count: 1, _id: 0 } },
  ]);
}

async function dailyTimeline(Model, userId, start, end, expensePersonalOnly) {
  const uid = new mongoose.Types.ObjectId(userId);
  const match = { userId: uid, date: { $gte: start, $lte: end } };
  if (expensePersonalOnly) match.scope = "personal";
  return Model.aggregate([
    { $match: match },
    {
      $group: {
        _id: {
          y: { $year: "$date" },
          m: { $month: "$date" },
          d: { $dayOfMonth: "$date" },
        },
        total: { $sum: "$amount" },
      },
    },
    { $sort: { "_id.y": 1, "_id.m": 1, "_id.d": 1 } },
    {
      $project: {
        date: {
          $dateFromParts: {
            year: "$_id.y",
            month: "$_id.m",
            day: "$_id.d",
          },
        },
        total: 1,
        _id: 0,
      },
    },
  ]);
}

function pctChange(current, previous) {
  if (previous === 0) return current === 0 ? 0 : 100;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

function mergeDailySeries(expDaily, incDaily, tlStart, tlEnd) {
  const expMap = new Map();
  expDaily.forEach((row) => {
    const k = new Date(row.date).toISOString().slice(0, 10);
    expMap.set(k, row.total);
  });
  const incMap = new Map();
  incDaily.forEach((row) => {
    const k = new Date(row.date).toISOString().slice(0, 10);
    incMap.set(k, row.total);
  });
  const out = [];
  const cur = new Date(tlStart);
  cur.setHours(0, 0, 0, 0);
  const end = new Date(tlEnd);
  while (cur <= end) {
    const k = cur.toISOString().slice(0, 10);
    out.push({
      date: new Date(cur).toISOString(),
      expense: expMap.get(k) || 0,
      income: incMap.get(k) || 0,
    });
    cur.setDate(cur.getDate() + 1);
  }
  return out;
}

function lastNMonthWindows(n, now = new Date()) {
  const windows = [];
  for (let i = n - 1; i >= 0; i -= 1) {
    const first = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const last = new Date(first.getFullYear(), first.getMonth() + 1, 0, 23, 59, 59, 999);
    const label = first.toLocaleString("en", { month: "short" });
    windows.push({
      start: startOfDay(first),
      end: last,
      label,
      year: first.getFullYear(),
      month: first.getMonth() + 1,
    });
  }
  return windows;
}

async function sixMonthBars(userId, now) {
  const windows = lastNMonthWindows(6, now);
  const results = [];
  for (const w of windows) {
    // eslint-disable-next-line no-await-in-loop
    const [ex, inc] = await Promise.all([
      sumInRange(ExpenseSchema, userId, w.start, w.end, true),
      sumInRange(IncomeSchema, userId, w.start, w.end, false),
    ]);
    results.push({
      label: w.label,
      year: w.year,
      month: w.month,
      expense: Math.round(ex.total * 100) / 100,
      income: Math.round(inc.total * 100) / 100,
      net: Math.round((inc.total - ex.total) * 100) / 100,
    });
  }
  return results;
}

function parseIsoDateOnly(value) {
  if (!value || typeof value !== "string") return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

async function recentTransactions(userId, limit = 8) {
  const uid = new mongoose.Types.ObjectId(userId);
  const [expRows, incRows] = await Promise.all([
    ExpenseSchema.find({ userId: uid, scope: "personal" })
      .sort({ date: -1 })
      .limit(limit)
      .select("title amount date category description")
      .lean(),
    IncomeSchema.find({ userId: uid })
      .sort({ date: -1 })
      .limit(limit)
      .select("title amount date category description")
      .lean(),
  ]);
  const merged = [
    ...expRows.map((r) => ({
      id: String(r._id),
      type: "expense",
      title: r.title,
      amount: r.amount,
      date: r.date.toISOString(),
      category: r.category,
      description: r.description || "",
    })),
    ...incRows.map((r) => ({
      id: String(r._id),
      type: "income",
      title: r.title,
      amount: r.amount,
      date: r.date.toISOString(),
      category: r.category,
      description: r.description || "",
    })),
  ];
  merged.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  return merged.slice(0, limit);
}

async function biggestExpenseThisPeriod(userId, start, end) {
  const uid = new mongoose.Types.ObjectId(userId);
  const row = await ExpenseSchema.findOne({
    userId: uid,
    scope: "personal",
    date: { $gte: start, $lte: end },
  })
    .sort({ amount: -1 })
    .select("title amount date category")
    .lean();
  if (!row) return null;
  return {
    title: row.title,
    amount: row.amount,
    date: row.date.toISOString(),
    category: row.category,
  };
}

async function buildDashboard({
  userId,
  preset: rawPreset,
  timelineDays: rawTimelineDays,
  chartFrom: rawChartFrom,
  chartTo: rawChartTo,
}) {
  const preset = rawPreset || "month";
  const { label, current, previous } = parseDashboardPreset(preset);

  const timelineDays = Math.min(
    90,
    Math.max(7, parseInt(String(rawTimelineDays || "30"), 10) || 30)
  );
  const now = new Date();
  let tlStart;
  let tlEnd;
  const fromD = parseIsoDateOnly(rawChartFrom);
  const toD = parseIsoDateOnly(rawChartTo);
  if (fromD && toD) {
    const a = startOfDay(fromD);
    const b = endOfDay(toD);
    if (a <= b) {
      const spanDays = Math.ceil((b.getTime() - a.getTime()) / 86400000) + 1;
      if (spanDays > 0 && spanDays <= 90) {
        tlStart = a;
        tlEnd = b;
      }
    }
  }
  if (!tlStart || !tlEnd) {
    tlStart = new Date(now);
    tlStart.setHours(0, 0, 0, 0);
    tlStart.setDate(tlStart.getDate() - (timelineDays - 1));
    tlEnd = new Date(now);
    tlEnd.setHours(23, 59, 59, 999);
  }
  const timelineSpanDays =
    Math.max(1, Math.round((tlEnd.getTime() - tlStart.getTime()) / 86400000) + 1);

  const [
    expCur,
    expPrev,
    incCur,
    incPrev,
    categories,
    expDaily,
    incDaily,
    monthlyBars,
    biggest,
    recentTx,
  ] = await Promise.all([
    sumInRange(ExpenseSchema, userId, current.start, current.end, true),
    sumInRange(ExpenseSchema, userId, previous.start, previous.end, true),
    sumInRange(IncomeSchema, userId, current.start, current.end, false),
    sumInRange(IncomeSchema, userId, previous.start, previous.end, false),
    categoryExpenseBreakdown(userId, current.start, current.end, 12),
    dailyTimeline(ExpenseSchema, userId, tlStart, tlEnd, true),
    dailyTimeline(IncomeSchema, userId, tlStart, tlEnd, false),
    sixMonthBars(userId, now),
    biggestExpenseThisPeriod(userId, current.start, current.end),
    recentTransactions(userId, 8),
  ]);

  const netCur = incCur.total - expCur.total;
  const netPrev = incPrev.total - expPrev.total;

  const periodDays = Math.max(
    1,
    Math.round((current.end.getTime() - current.start.getTime()) / 86400000) + 1
  );
  const avgDailyExpense = Math.round((expCur.total / periodDays) * 100) / 100;

  const mergedDaily = mergeDailySeries(expDaily, incDaily, tlStart, tlEnd);

  const savingsRatePrevious =
    incPrev.total > 0
      ? Math.round(((incPrev.total - expPrev.total) / incPrev.total) * 1000) / 1000
      : null;

  return {
    preset: label,
    period: {
      current: {
        start: current.start.toISOString(),
        end: current.end.toISOString(),
      },
      previous: {
        start: previous.start.toISOString(),
        end: previous.end.toISOString(),
      },
    },
    summary: {
      income: {
        total: incCur.total,
        transactions: incCur.count,
        changePercent: pctChange(incCur.total, incPrev.total),
      },
      expense: {
        total: expCur.total,
        transactions: expCur.count,
        changePercent: pctChange(expCur.total, expPrev.total),
      },
      net: {
        total: netCur,
        changePercent: pctChange(netCur, netPrev),
      },
      savingsRate:
        incCur.total > 0
          ? Math.round((netCur / incCur.total) * 1000) / 1000
          : null,
      savingsRatePrevious,
    },
    insights: {
      avgDailyExpense,
      periodDays,
      biggestExpense: biggest,
    },
    topExpenseCategories: categories,
    monthlyComparison: monthlyBars,
    timeline: {
      days: timelineSpanDays,
      expenses: expDaily,
      income: incDaily,
      mergedDaily,
    },
    recentTransactions: recentTx,
  };
}

module.exports = {
  buildDashboard,
};

