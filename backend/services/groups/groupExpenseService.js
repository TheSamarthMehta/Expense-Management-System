const mongoose = require("mongoose");
const Group = require("../../models/GroupModel");
const GroupExpense = require("../../models/GroupExpenseModel");
const { normalizeSplits } = require("./balanceEngine");
const { createActivity } = require("./groupActivityService");
const { emitGroupEvent } = require("./groupRealtimeService");
const { decodeCursor, encodeCursor } = require("./cursor");
const { resolveMemberUserId } = require("../../utils/memberUserId");
const { isMember, getMember } = require("./groupService");

async function createGroupExpense({ userId, groupId, body, req }) {
  const group = await Group.findById(groupId).lean();
  if (!group) {
    const error = new Error("Group not found");
    error.statusCode = 404;
    throw error;
  }
  if (!isMember(group, userId)) {
    const error = new Error("Not a member of this group");
    error.statusCode = 403;
    throw error;
  }
  if (!getMember(group, body.paidBy)) {
    const error = new Error("Payer must be an active member");
    error.statusCode = 400;
    throw error;
  }
  const allParticipantsActive = body.splitParticipants.every((id) => !!getMember(group, id));
  if (!allParticipantsActive) {
    const error = new Error("All split participants must be active group members");
    error.statusCode = 400;
    throw error;
  }

  const normalizedSplits = normalizeSplits({
    amount: body.amount,
    splitType: body.splitType,
    participantIds: body.splitParticipants,
    splits: body.splits || [],
  });

  const expense = await GroupExpense.create({
    groupId,
    amount: body.amount,
    currency: group.currency || "INR",
    title: body.title,
    category: body.category || "other",
    notes: body.notes || "",
    billImageUrl: body.billImageUrl || "",
    paidBy: body.paidBy,
    splitType: body.splitType,
    participantIds: body.splitParticipants,
    splits: normalizedSplits,
    date: new Date(body.date),
    createdBy: userId,
  });

  await Group.updateOne({ _id: groupId }, { $inc: { totalSpendCache: body.amount }, $set: { lastActivityAt: new Date() } });
  await createActivity({
    groupId,
    actorId: userId,
    type: "expense.added",
    payload: {
      expenseId: expense._id,
      amount: body.amount,
      splitType: body.splitType,
    },
  });
  emitGroupEvent(req, groupId, "expense:added", { expenseId: expense._id });

  return expense.toObject();
}

async function listGroupExpenses({ userId, groupId, query }) {
  const group = await Group.findById(groupId).lean();
  if (!group) {
    const error = new Error("Group not found");
    error.statusCode = 404;
    throw error;
  }
  if (!isMember(group, userId)) {
    const error = new Error("Not a member of this group");
    error.statusCode = 403;
    throw error;
  }

  const limit = query.limit || 20;
  const filter = { groupId: new mongoose.Types.ObjectId(groupId) };
  if (query.category) filter.category = query.category;
  if (query.paidBy) filter.paidBy = new mongoose.Types.ObjectId(query.paidBy);
  if (query.from || query.to) {
    filter.date = {};
    if (query.from) filter.date.$gte = new Date(query.from);
    if (query.to) filter.date.$lte = new Date(query.to);
  }

  const parsed = decodeCursor(query.cursor);
  if (parsed && parsed.date && parsed.id) {
    filter.$or = [
      { date: { $lt: new Date(parsed.date) } },
      { date: new Date(parsed.date), _id: { $lt: parsed.id } },
    ];
  }

  const rows = await GroupExpense.find(filter)
    .sort({ date: -1, _id: -1 })
    .limit(limit + 1)
    .populate("paidBy", "displayName email avatar")
    .populate("createdBy", "displayName email avatar")
    .populate("splits.userId", "displayName email avatar")
    .lean();

  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;
  const nextCursor = hasMore
    ? encodeCursor({
        date: items[items.length - 1].date,
        id: items[items.length - 1]._id,
      })
    : null;

  return { items, nextCursor };
}

async function getSplitSuggestion({ userId, groupId, participantIds, category }) {
  const group = await Group.findById(groupId).lean();
  if (!group || !isMember(group, userId)) {
    return { splitType: "equal", splits: [] };
  }
  const sortedParticipants = [...new Set(participantIds.map(String))].sort();
  const recent = await GroupExpense.findOne({
    groupId,
    category: category || "other",
    participantIds: { $all: sortedParticipants, $size: sortedParticipants.length },
  })
    .sort({ createdAt: -1 })
    .lean();

  if (!recent) {
    return { splitType: "equal", splits: [] };
  }

  return {
    splitType: recent.splitType,
    splits: recent.splits.map((row) => ({
      userId: resolveMemberUserId({ userId: row.userId }),
      amount: row.amount,
      percent: row.percent,
    })),
  };
}

module.exports = {
  createGroupExpense,
  listGroupExpenses,
  getSplitSuggestion,
};
