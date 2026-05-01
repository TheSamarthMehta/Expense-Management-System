const mongoose = require("mongoose");
const ExpenseSchema = require("../models/ExpenseModel");
const { respondHttpError } = require("../utils/errorResponder");

exports.getExpenseAnomalies = async (req, res) => {
  try {
    const uid = new mongoose.Types.ObjectId(req.userId);
    const lookbackDays = Math.min(
      365,
      Math.max(14, parseInt(String(req.query.lookbackDays || "90"), 10) || 90)
    );
    const zThreshold = Math.min(
      5,
      Math.max(1, parseFloat(String(req.query.zThreshold || "2.5")) || 2.5)
    );
    const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit || "20"), 10) || 20));

    const since = new Date();
    since.setHours(0, 0, 0, 0);
    since.setDate(since.getDate() - (lookbackDays - 1));

    const expenses = await ExpenseSchema.find({
      userId: uid,
      scope: "personal",
      date: { $gte: since },
    })
      .select("title amount category date description")
      .lean();

    const byCat = {};
    for (const e of expenses) {
      const c = e.category || "uncategorized";
      if (!byCat[c]) byCat[c] = [];
      byCat[c].push(e.amount);
    }

    const stats = {};
    for (const [cat, amounts] of Object.entries(byCat)) {
      const n = amounts.length;
      if (n < 3) continue;
      const mean = amounts.reduce((a, b) => a + b, 0) / n;
      const variance =
        amounts.reduce((acc, x) => acc + (x - mean) ** 2, 0) / Math.max(1, n - 1);
      const std = Math.sqrt(variance) || 0;
      stats[cat] = { mean, std, n };
    }

    const flagged = [];
    for (const e of expenses) {
      const c = e.category || "uncategorized";
      const s = stats[c];
      if (!s || s.std === 0) continue;
      const z = Math.abs((e.amount - s.mean) / s.std);
      if (z >= zThreshold) {
        flagged.push({
          ...e,
          date: e.date ? new Date(e.date).toISOString() : null,
          anomalyScore: Math.round(z * 100) / 100,
          categoryBaseline: { mean: Math.round(s.mean * 100) / 100, sampleSize: s.n },
        });
      }
    }

    flagged.sort((a, b) => b.anomalyScore - a.anomalyScore);

    res.status(200).json({
      lookbackDays,
      zThreshold,
      method: "category_z_score",
      count: flagged.length,
      items: flagged.slice(0, limit),
    });
  } catch (error) {
    return respondHttpError(res, req, error);
  }
};
