const mongoose = require("mongoose");
const ExpenseSchema = require("../models/ExpenseModel");
const IncomeSchema = require("../models/IncomeModel");
const { buildDateRange, buildTextFilter, mergeFilters } = require("../utils/listQuery");
const { respondHttpError } = require("../utils/errorResponder");

exports.getSummary = async (req, res) => {
  try {
    const uid = new mongoose.Types.ObjectId(req.userId);
    const type = String(req.query.type || "all").toLowerCase();
    if (!["all", "expense", "income"].includes(type)) {
      return res.status(400).json({ message: "type must be all, expense, or income" });
    }
    const dr = buildDateRange(req.query);
    const text = buildTextFilter(req.query);
    const category = req.query.category ? String(req.query.category).trim() : null;

    let expenseTotal = 0;
    let expenseCount = 0;
    let incomeTotal = 0;
    let incomeCount = 0;

    if (type === "all" || type === "expense") {
      const base = { userId: uid, scope: "personal" };
      const filter = mergeFilters(base, dr, category, text);
      const agg = await ExpenseSchema.aggregate([
        { $match: filter },
        { $group: { _id: null, total: { $sum: "$amount" }, count: { $sum: 1 } } },
      ]);
      expenseTotal = agg[0]?.total || 0;
      expenseCount = agg[0]?.count || 0;
    }

    if (type === "all" || type === "income") {
      const base = { userId: uid };
      const filter = mergeFilters(base, dr, category, text);
      const agg = await IncomeSchema.aggregate([
        { $match: filter },
        { $group: { _id: null, total: { $sum: "$amount" }, count: { $sum: 1 } } },
      ]);
      incomeTotal = agg[0]?.total || 0;
      incomeCount = agg[0]?.count || 0;
    }

    res.status(200).json({
      type,
      expense: { count: expenseCount, total: Math.round(expenseTotal * 100) / 100 },
      income: { count: incomeCount, total: Math.round(incomeTotal * 100) / 100 },
      net: Math.round((incomeTotal - expenseTotal) * 100) / 100,
    });
  } catch (error) {
    return respondHttpError(res, req, error);
  }
};
