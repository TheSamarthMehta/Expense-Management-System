const mongoose = require("mongoose");
const Group = require("../../models/GroupModel");
const GroupExpense = require("../../models/GroupExpenseModel");
const GroupSettlement = require("../../models/GroupSettlementModel");
const { simplifyDebts } = require("./balanceEngine");
const { createActivity } = require("./groupActivityService");
const { emitGroupEvent, createNotificationAndEmit } = require("./groupRealtimeService");
const { isMember } = require("./groupService");

async function computeBalances(groupId) {
  const expenses = await GroupExpense.find({ groupId }).lean();
  const settlements = await GroupSettlement.find({ groupId }).lean();
  const netByUser = {};

  for (const expense of expenses) {
    const payerId = String(expense.paidBy);
    netByUser[payerId] = Number((netByUser[payerId] || 0) + Number(expense.amount));
    for (const split of expense.splits || []) {
      const memberId = String(split.userId);
      netByUser[memberId] = Number((netByUser[memberId] || 0) - Number(split.amount));
    }
  }

  for (const settlement of settlements) {
    const fromId = String(settlement.fromUserId);
    const toId = String(settlement.toUserId);
    netByUser[fromId] = Number((netByUser[fromId] || 0) + Number(settlement.amount));
    netByUser[toId] = Number((netByUser[toId] || 0) - Number(settlement.amount));
  }

  const rounded = {};
  for (const [key, value] of Object.entries(netByUser)) {
    rounded[key] = Number(value.toFixed(2));
  }

  const transfers = simplifyDebts(rounded);
  return {
    balances: Object.entries(rounded).map(([userId, net]) => ({ userId, net })),
    simplified: transfers,
  };
}

async function createSettlement({ userId, groupId, body, req }) {
  const group = await Group.findById(groupId).lean();
  if (!group) {
    const error = new Error("Group not found");
    error.statusCode = 404;
    throw error;
  }
  if (!isMember(group, userId) || !isMember(group, body.fromUserId) || !isMember(group, body.toUserId)) {
    const error = new Error("Settlement users must be active members");
    error.statusCode = 400;
    throw error;
  }

  const settlement = await GroupSettlement.create({
    groupId: new mongoose.Types.ObjectId(groupId),
    fromUserId: body.fromUserId,
    toUserId: body.toUserId,
    amount: body.amount,
    currency: group.currency || "INR",
    method: body.method || "cash",
    reference: body.reference || "",
    notes: body.notes || "",
    settledAt: body.settledAt ? new Date(body.settledAt) : new Date(),
    createdBy: userId,
  });

  await createActivity({
    groupId,
    actorId: userId,
    type: "settlement.created",
    payload: {
      settlementId: settlement._id,
      fromUserId: body.fromUserId,
      toUserId: body.toUserId,
      amount: body.amount,
    },
  });

  emitGroupEvent(req, groupId, "settlement:created", { settlementId: settlement._id });
  emitGroupEvent(req, groupId, "balance:updated", { groupId });

  await createNotificationAndEmit(req, {
    userId: body.toUserId,
    event: "notification:new",
    notification: {
      type: "group.settlement",
      title: "Settlement recorded",
      message: "A group settlement was recorded in your favor.",
      relatedId: settlement._id,
      relatedModel: "GroupSettlement",
    },
  });

  return settlement.toObject();
}

module.exports = {
  computeBalances,
  createSettlement,
};
