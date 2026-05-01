const mongoose = require("mongoose");
const Group = require("../../models/GroupModel");
const GroupExpense = require("../../models/GroupExpenseModel");
const { isMember } = require("./groupService");

async function getGroupAnalytics({ userId, groupId }) {
  const group = await Group.findById(groupId).lean();
  if (!group) {
    const error = new Error("Group not found");
    error.statusCode = 404;
    throw error;
  }
  if (!isMember(group, userId)) {
    const error = new Error("Not a member");
    error.statusCode = 403;
    throw error;
  }

  const gid = new mongoose.Types.ObjectId(groupId);
  const [spendingByCategory, monthlyTrend, spenderRows, totals] = await Promise.all([
    GroupExpense.aggregate([
      { $match: { groupId: gid } },
      { $group: { _id: "$category", amount: { $sum: "$amount" } } },
      { $sort: { amount: -1 } },
    ]),
    GroupExpense.aggregate([
      { $match: { groupId: gid } },
      {
        $group: {
          _id: {
            year: { $year: "$date" },
            month: { $month: "$date" },
          },
          amount: { $sum: "$amount" },
        },
      },
      { $sort: { "_id.year": 1, "_id.month": 1 } },
    ]),
    GroupExpense.aggregate([
      { $match: { groupId: gid } },
      { $group: { _id: "$paidBy", amount: { $sum: "$amount" } } },
      { $sort: { amount: -1 } },
      { $limit: 5 },
    ]),
    GroupExpense.aggregate([
      { $match: { groupId: gid } },
      { $group: { _id: null, total: { $sum: "$amount" }, count: { $sum: 1 } } },
    ]),
  ]);

  return {
    totalSpent: Number((totals[0]?.total || 0).toFixed(2)),
    expenseCount: totals[0]?.count || 0,
    categoryBreakdown: spendingByCategory.map((row) => ({
      category: row._id || "other",
      amount: Number(row.amount.toFixed(2)),
    })),
    monthlyTrend: monthlyTrend.map((row) => ({
      month: `${row._id.year}-${String(row._id.month).padStart(2, "0")}`,
      amount: Number(row.amount.toFixed(2)),
    })),
    topSpenders: spenderRows.map((row) => ({
      userId: String(row._id),
      amount: Number(row.amount.toFixed(2)),
    })),
  };
}

module.exports = {
  getGroupAnalytics,
};
