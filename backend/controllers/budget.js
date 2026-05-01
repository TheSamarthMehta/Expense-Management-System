const mongoose = require("mongoose");
const BudgetSchema = require("../models/BudgetModel");
const ExpenseSchema = require("../models/ExpenseModel");
const { parsePositiveAmount } = require("../utils/validation");
const { respondHttpError } = require("../utils/errorResponder");

const ALERT_THRESHOLDS = new Set([50, 75, 90, 100]);

function parseOptionalNonNegativeNumber(value) {
  if (value === undefined || value === null || value === "") return null;
  const n = Number(value);
  if (Number.isNaN(n) || n < 0) return undefined;
  return n;
}

function resolveSpent(budgetRow, spentFromExpenses) {
  if (budgetRow.manualSpentOverride != null && !Number.isNaN(budgetRow.manualSpentOverride)) {
    return budgetRow.manualSpentOverride;
  }
  return spentFromExpenses;
}

exports.listBudgets = async (req, res) => {
  try {
    const year = parseInt(String(req.query.year || new Date().getFullYear()), 10);
    const month = parseInt(String(req.query.month || new Date().getMonth() + 1), 10);
    if (year < 2000 || year > 2100 || month < 1 || month > 12) {
      return res.status(400).json({ message: "Invalid year or month" });
    }
    const uid = new mongoose.Types.ObjectId(req.userId);
    const items = await BudgetSchema.find({ userId: uid, year, month })
      .sort({ category: 1 })
      .lean();
    res.status(200).json({ year, month, budgets: items });
  } catch (error) {
    return respondHttpError(res, req, error);
  }
};

exports.createBudget = async (req, res) => {
  try {
    const {
      category,
      year,
      month,
      limit,
      note,
      manualSpentOverride,
      alertEnabled,
      alertThreshold,
      rolloverEnabled,
      rolloverAmount,
    } = req.body;
    if (!category || year == null || month == null) {
      return res.status(400).json({ message: "category, year, and month are required" });
    }
    const lim = parsePositiveAmount(limit);
    if (lim == null) return res.status(400).json({ message: "limit must be a positive number" });
    const y = parseInt(String(year), 10);
    const m = parseInt(String(month), 10);
    if (y < 2000 || y > 2100 || m < 1 || m > 12) {
      return res.status(400).json({ message: "Invalid year or month" });
    }

    const manual = parseOptionalNonNegativeNumber(manualSpentOverride);
    if (manual === undefined) return res.status(400).json({ message: "manualSpentOverride must be non-negative" });

    let at = alertThreshold != null ? Number(alertThreshold) : 90;
    if (!ALERT_THRESHOLDS.has(at)) at = 90;

    let rolloverAmt = rolloverAmount != null ? Number(rolloverAmount) : 0;
    if (Number.isNaN(rolloverAmt) || rolloverAmt < 0) rolloverAmt = 0;

    const payload = {
      userId: req.userId,
      category: String(category).trim(),
      year: y,
      month: m,
      limit: lim,
      note: note != null ? String(note).slice(0, 200) : "",
      manualSpentOverride: manual,
      alertEnabled: Boolean(alertEnabled),
      alertThreshold: at,
      rolloverEnabled: Boolean(rolloverEnabled),
      rolloverAmount: rolloverAmt,
    };

    const doc = await BudgetSchema.create(payload);
    res.status(201).json(doc);
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ message: "Budget already exists for this category and month" });
    }
    return respondHttpError(res, req, error);
  }
};

exports.updateBudget = async (req, res) => {
  try {
    const { id } = req.params;
    const {
      category,
      limit,
      note,
      manualSpentOverride,
      alertEnabled,
      alertThreshold,
      rolloverEnabled,
      rolloverAmount,
    } = req.body;
    const updates = {};
    if (category !== undefined) updates.category = String(category).trim();
    if (limit !== undefined) {
      const lim = parsePositiveAmount(limit);
      if (lim == null) return res.status(400).json({ message: "limit must be a positive number" });
      updates.limit = lim;
    }
    if (note !== undefined) updates.note = String(note).slice(0, 200);

    if (manualSpentOverride !== undefined) {
      if (manualSpentOverride === null || manualSpentOverride === "") {
        updates.manualSpentOverride = null;
      } else {
        const manual = parseOptionalNonNegativeNumber(manualSpentOverride);
        if (manual === undefined) return res.status(400).json({ message: "manualSpentOverride must be non-negative" });
        updates.manualSpentOverride = manual;
      }
    }
    if (alertEnabled !== undefined) updates.alertEnabled = Boolean(alertEnabled);
    if (alertThreshold !== undefined) {
      const at = Number(alertThreshold);
      updates.alertThreshold = ALERT_THRESHOLDS.has(at) ? at : 90;
    }
    if (rolloverEnabled !== undefined) updates.rolloverEnabled = Boolean(rolloverEnabled);
    if (rolloverAmount !== undefined) {
      const ra = Number(rolloverAmount);
      if (Number.isNaN(ra) || ra < 0) {
        return res.status(400).json({ message: "rolloverAmount must be a non-negative number" });
      }
      updates.rolloverAmount = ra;
    }

    const doc = await BudgetSchema.findOneAndUpdate(
      { _id: id, userId: req.userId },
      updates,
      { new: true, runValidators: true }
    );
    if (!doc) return res.status(404).json({ message: "Budget not found" });
    res.status(200).json(doc);
  } catch (error) {
    return respondHttpError(res, req, error);
  }
};

exports.deleteBudget = async (req, res) => {
  try {
    const { id } = req.params;
    const doc = await BudgetSchema.findOneAndDelete({ _id: id, userId: req.userId });
    if (!doc) return res.status(404).json({ message: "Budget not found" });
    res.status(200).json({ message: "Budget deleted" });
  } catch (error) {
    return respondHttpError(res, req, error);
  }
};

exports.getBudgetSummary = async (req, res) => {
  try {
    const year = parseInt(String(req.query.year || new Date().getFullYear()), 10);
    const month = parseInt(String(req.query.month || new Date().getMonth() + 1), 10);
    if (year < 2000 || year > 2100 || month < 1 || month > 12) {
      return res.status(400).json({ message: "Invalid year or month" });
    }

    const start = new Date(year, month - 1, 1);
    const end = new Date(year, month, 0, 23, 59, 59, 999);
    const uid = new mongoose.Types.ObjectId(req.userId);

    const [budgets, spentByCat] = await Promise.all([
      BudgetSchema.find({ userId: uid, year, month }).lean(),
      ExpenseSchema.aggregate([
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
            spent: { $sum: "$amount" },
          },
        },
      ]),
    ]);

    const spentMap = Object.fromEntries(spentByCat.map((s) => [s._id, s.spent]));

    const rows = budgets.map((b) => {
      const spentFromExpenses = spentMap[b.category] || 0;
      const spent = resolveSpent(b, spentFromExpenses);
      const rollover = Number(b.rolloverAmount) || 0;
      const effectiveLimit = b.limit + rollover;
      const utilization = effectiveLimit > 0 ? Math.min(1, spent / effectiveLimit) : 0;
      return {
        ...b,
        spent,
        spentFromExpenses: Math.round(spentFromExpenses * 100) / 100,
        effectiveLimit: Math.round(effectiveLimit * 100) / 100,
        remaining: Math.round((effectiveLimit - spent) * 100) / 100,
        utilizationPercent: Math.round(utilization * 1000) / 10,
        status: spent > effectiveLimit ? "over" : utilization >= 0.9 ? "warning" : "ok",
      };
    });

    const totalBudget = budgets.reduce((a, b) => a + b.limit, 0);
    const totalEffectiveLimit = budgets.reduce((a, b) => a + b.limit + (Number(b.rolloverAmount) || 0), 0);
    const totalSpentOnBudgetedCats = rows.reduce((a, r) => a + r.spent, 0);

    res.status(200).json({
      year,
      month,
      totals: {
        budgetedCategories: budgets.length,
        totalLimit: Math.round(totalBudget * 100) / 100,
        totalEffectiveLimit: Math.round(totalEffectiveLimit * 100) / 100,
        totalSpentOnBudgetedCategories: Math.round(totalSpentOnBudgetedCats * 100) / 100,
      },
      categories: rows,
    });
  } catch (error) {
    return respondHttpError(res, req, error);
  }
};
