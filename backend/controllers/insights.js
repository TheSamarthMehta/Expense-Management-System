const mongoose = require("mongoose");
const ExpenseSchema = require("../models/ExpenseModel");
const IncomeSchema = require("../models/IncomeModel");
const {
  buildDailyTotals,
  runProbabilityInsights,
} = require("../services/probabilityInsights");
const { respondHttpError } = require("../utils/errorResponder");

function parseIntParam(v, fallback, min, max) {
  const n = parseInt(String(v), 10);
  if (Number.isNaN(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

exports.getProbabilityInsights = async (req, res) => {
  try {
    const uid = new mongoose.Types.ObjectId(req.userId);
    const horizonDays = parseIntParam(req.query.horizonDays, 30, 1, 365);
    const lookbackDays = parseIntParam(req.query.lookbackDays, 90, 14, 365);
    const budget =
      req.query.budget !== undefined && req.query.budget !== ""
        ? Number(req.query.budget)
        : null;

    if (budget !== null && (Number.isNaN(budget) || budget < 0)) {
      return res.status(400).json({ message: "budget must be a non-negative number" });
    }

    const since = new Date();
    since.setHours(0, 0, 0, 0);
    since.setDate(since.getDate() - (lookbackDays - 1));

    const [expenses, incomes] = await Promise.all([
      ExpenseSchema.find({
        userId: uid,
        scope: "personal",
        date: { $gte: since },
      })
        .select("amount date")
        .lean(),
      IncomeSchema.find({ userId: uid, date: { $gte: since } })
        .select("amount date")
        .lean(),
    ]);

    const expenseDaily = buildDailyTotals(expenses, lookbackDays);
    const incomeDaily = buildDailyTotals(incomes, lookbackDays);

    const historical = {
      expenseTotal: expenseDaily.reduce((a, b) => a + b, 0),
      incomeTotal: incomeDaily.reduce((a, b) => a + b, 0),
      daysWithExpense: expenseDaily.filter((x) => x > 0).length,
      daysWithIncome: incomeDaily.filter((x) => x > 0).length,
      transactionCount: {
        expenses: expenses.length,
        incomes: incomes.length,
      },
    };

    if (!expenses.length && !incomes.length) {
      return res.status(200).json({
        message:
          "Not enough history in the selected window. Add income or expenses with dates in the lookback range.",
        lookbackDays,
        horizonDays,
        historical,
        insight: null,
      });
    }

    const insight = runProbabilityInsights({
      expenseDaily,
      incomeDaily,
      lookbackDays,
      horizonDays,
      budget,
    });

    res.status(200).json({
      lookbackDays,
      horizonDays,
      historical,
      insight,
    });
  } catch (error) {
    return respondHttpError(res, req, error);
  }
};
