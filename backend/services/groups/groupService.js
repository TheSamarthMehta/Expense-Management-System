const { nanoid } = require("nanoid");
const Group = require("../../models/GroupModel");
const GroupInvite = require("../../models/GroupInviteModel");
const User = require("../../models/UserModel");
const Friendship = require("../../models/FriendshipModel");
const GroupExpense = require("../../models/GroupExpenseModel");
const GroupSettlement = require("../../models/GroupSettlementModel");
const GroupActivity = require("../../models/GroupActivityModel");
const Expense = require("../../models/ExpenseModel");
const { resolveMemberUserId } = require("../../utils/memberUserId");
const { sendGroupInviteEmail } = require("../mailService");
const { createActivity } = require("./groupActivityService");
const { createNotificationAndEmit, emitGroupEvent } = require("./groupRealtimeService");
const { decodeCursor, encodeCursor } = require("./cursor");

function toMemberShape(userId, role) {
  return {
    userId,
    role,
    permissions: role === "admin" ? ["group.manage", "expense.manage", "member.manage"] : [],
    joinedAt: new Date(),
    isActive: true,
    removedAt: null,
  };
}

function isMember(group, userId) {
  const uid = String(userId);
  return group.members.some(
    (member) => resolveMemberUserId(member) === uid && member.isActive !== false
  );
}

function getMember(group, userId) {
  const uid = String(userId);
  return group.members.find(
    (member) => resolveMemberUserId(member) === uid && member.isActive !== false
  );
}

function ensureAdmin(group, userId) {
  const member = getMember(group, userId);
  if (!member || member.role !== "admin") {
    const error = new Error("Only admins can perform this action");
    error.statusCode = 403;
    throw error;
  }
}

async function listGroups({ userId, query }) {
  const limit = query.limit || 12;
  const parsedCursor = decodeCursor(query.cursor);
  const filter = { "members.userId": userId };
  if (query.status && query.status !== "all") {
    filter.status = query.status;
  }
  if (query.q) {
    filter.name = { $regex: query.q, $options: "i" };
  }
  if (parsedCursor && parsedCursor.updatedAt && parsedCursor.id) {
    filter.$or = [
      { updatedAt: { $lt: new Date(parsedCursor.updatedAt) } },
      { updatedAt: new Date(parsedCursor.updatedAt), _id: { $lt: parsedCursor.id } },
    ];
  }

  const sortMap = {
    recent: { lastActivityAt: -1, _id: -1 },
    spent: { totalSpendCache: -1, _id: -1 },
    members: { "members.0": -1, _id: -1 },
    name: { name: 1, _id: -1 },
  };
  const sort = sortMap[query.sortBy] || sortMap.recent;

  const rows = await Group.find(filter)
    .sort(sort)
    .limit(limit + 1)
    .populate("members.userId", "displayName email avatar")
    .lean();

  const hasMore = rows.length > limit;
  const groups = hasMore ? rows.slice(0, limit) : rows;
  const nextCursor = hasMore
    ? encodeCursor({
        updatedAt: groups[groups.length - 1].updatedAt,
        id: groups[groups.length - 1]._id,
      })
    : null;

  return { groups, nextCursor };
}

async function createGroup({ userId, body, req }) {
  const group = await Group.create({
    name: body.name,
    description: body.description || "",
    avatarUrl: body.avatarUrl || "",
    currency: body.currency || "INR",
    createdBy: userId,
    ownerId: userId,
    status: "active",
    members: [toMemberShape(userId, "admin")],
    lastActivityAt: new Date(),
    totalSpendCache: 0,
  });
  const populated = await Group.findById(group._id).populate("members.userId", "displayName email avatar").lean();
  await createActivity({
    groupId: group._id,
    actorId: userId,
    type: "group.created",
    payload: { groupName: group.name },
  });
  emitGroupEvent(req, group._id, "group:updated", { group: populated });
  return populated;
}

async function getGroup({ userId, groupId }) {
  const group = await Group.findById(groupId).populate("members.userId", "displayName email avatar").lean();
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
  return group;
}

async function updateGroup({ userId, groupId, body, req }) {
  const group = await Group.findById(groupId);
  if (!group) {
    const error = new Error("Group not found");
    error.statusCode = 404;
    throw error;
  }
  ensureAdmin(group, userId);

  if (body.name !== undefined) group.name = body.name;
  if (body.description !== undefined) group.description = body.description;
  if (body.avatarUrl !== undefined) group.avatarUrl = body.avatarUrl;
  if (body.currency !== undefined) group.currency = body.currency;
  if (body.status !== undefined) group.status = body.status;
  group.lastActivityAt = new Date();
  await group.save();

  await createActivity({
    groupId,
    actorId: userId,
    type: "group.updated",
    payload: body,
  });

  const populated = await Group.findById(groupId).populate("members.userId", "displayName email avatar").lean();
  emitGroupEvent(req, groupId, "group:updated", { group: populated });
  return populated;
}

async function archiveGroup({ userId, groupId, req }) {
  const group = await Group.findById(groupId);
  if (!group) {
    const error = new Error("Group not found");
    error.statusCode = 404;
    throw error;
  }
  const isOwner = String(group.ownerId) === String(userId) || String(group.createdBy) === String(userId);
  if (isOwner) {
    await Promise.all([
      GroupInvite.deleteMany({ groupId: group._id }),
      GroupExpense.deleteMany({ groupId: group._id }),
      GroupSettlement.deleteMany({ groupId: group._id }),
      GroupActivity.deleteMany({ groupId: group._id }),
      Expense.deleteMany({ groupId: group._id }),
    ]);
    await Group.deleteOne({ _id: group._id });
    emitGroupEvent(req, groupId, "group:updated", { deleted: true, groupId: String(group._id) });
    return { ok: true, deleted: true, message: "Group deleted" };
  }

  ensureAdmin(group, userId);
  group.status = "archived";
  group.lastActivityAt = new Date();
  await group.save();
  await createActivity({
    groupId,
    actorId: userId,
    type: "group.archived",
    payload: {},
  });
  emitGroupEvent(req, groupId, "group:updated", { status: "archived" });
  return { ok: true, deleted: false, message: "Group archived" };
}

async function inviteMember({ userId, groupId, body, req }) {
  const group = await Group.findById(groupId).lean();
  if (!group) {
    const error = new Error("Group not found");
    error.statusCode = 404;
    throw error;
  }
  ensureAdmin(group, userId);

  let inviteeUserId = null;
  let inviteeEmail = body.inviteeEmail;
  if (body.inviteeUsername) {
    const target = await User.findOne({ displayName: body.inviteeUsername }).select("email _id").lean();
    if (!target) {
      const error = new Error("User not found");
      error.statusCode = 404;
      throw error;
    }
    inviteeEmail = target.email;
    inviteeUserId = target._id;
  } else if (inviteeEmail) {
    const target = await User.findOne({ email: inviteeEmail.toLowerCase() }).select("_id email").lean();
    if (target) inviteeUserId = target._id;
  }

  const existingPending = await GroupInvite.findOne({
    groupId,
    inviteeEmail: inviteeEmail.toLowerCase(),
    status: "pending",
  }).lean();
  if (existingPending) {
    const error = new Error("Invite already pending");
    error.statusCode = 409;
    throw error;
  }

  const token = nanoid(32);
  const invite = await GroupInvite.create({
    groupId,
    inviterId: userId,
    inviteeUserId,
    inviteeEmail: inviteeEmail.toLowerCase(),
    token,
    status: "pending",
    expiresAt: new Date(Date.now() + 1000 * 60 * 60 * 72),
  });

  await createActivity({
    groupId,
    actorId: userId,
    type: "member.invited",
    payload: { inviteeEmail: inviteeEmail.toLowerCase() },
  });

  emitGroupEvent(req, groupId, "member:invited", { invite });

  if (inviteeUserId) {
    await createNotificationAndEmit(req, {
      userId: inviteeUserId,
      event: "notification:new",
      notification: {
        type: "group.invite",
        title: "Group invitation",
        message: `You were invited to join ${group.name}`,
        relatedId: groupId,
        relatedModel: "Group",
      },
    });
  }

  const inviter = await User.findById(userId).select("displayName email").lean();
  const inviterName = inviter?.displayName || inviter?.email || "Someone";
  const inviterEmail = inviter?.email || "";

  let emailDelivered = false;
  try {
    const sendResult = await sendGroupInviteEmail({
      to: inviteeEmail.toLowerCase(),
      inviterName,
      inviterEmail,
      groupName: group.name,
      token,
    });
    emailDelivered = Boolean(sendResult?.sent);
  } catch (err) {
    console.error("[groupInvite] email send failed:", err?.message || err);
  }

  return { ...invite.toObject(), emailDelivered };
}

async function listInvites({ userId, groupId }) {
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

  const invites = await GroupInvite.find({ groupId })
    .sort({ createdAt: -1 })
    .limit(100)
    .populate("inviterId", "displayName email")
    .lean();
  return invites;
}

async function acceptInvite({ userId, token, req }) {
  const invite = await GroupInvite.findOne({ token, status: "pending" });
  if (!invite) {
    const error = new Error("Invite not found");
    error.statusCode = 404;
    throw error;
  }
  if (invite.expiresAt < new Date()) {
    invite.status = "expired";
    invite.respondedAt = new Date();
    await invite.save();
    const error = new Error("Invite expired");
    error.statusCode = 410;
    throw error;
  }

  const user = await User.findById(userId).select("email").lean();
  if (!user || user.email.toLowerCase() !== invite.inviteeEmail) {
    const error = new Error("This invite was sent to a different email address");
    error.statusCode = 403;
    throw error;
  }

  const group = await Group.findById(invite.groupId);
  if (!group) {
    const error = new Error("Group not found");
    error.statusCode = 404;
    throw error;
  }

  if (!isMember(group, userId)) {
    group.members.push(toMemberShape(userId, "member"));
    await group.save();
  }

  invite.status = "accepted";
  invite.inviteeUserId = userId;
  invite.respondedAt = new Date();
  await invite.save();

  await createActivity({
    groupId: group._id,
    actorId: userId,
    type: "member.joined",
    payload: {},
  });
  emitGroupEvent(req, group._id, "member:joined", { userId });
  return { ok: true, groupId: String(group._id) };
}

async function updateMemberRole({ userId, groupId, memberId, role, req }) {
  const group = await Group.findById(groupId);
  if (!group) {
    const error = new Error("Group not found");
    error.statusCode = 404;
    throw error;
  }
  ensureAdmin(group, userId);

  const member = group.members.find(
    (row) => resolveMemberUserId(row) === String(memberId) && row.isActive !== false
  );
  if (!member) {
    const error = new Error("Member not found");
    error.statusCode = 404;
    throw error;
  }
  member.role = role;
  member.permissions = role === "admin" ? ["group.manage", "expense.manage", "member.manage"] : [];
  await group.save();

  await createActivity({
    groupId,
    actorId: userId,
    type: "member.role.updated",
    payload: { memberId, role },
  });
  emitGroupEvent(req, groupId, "group:updated", { memberId, role });
  return { ok: true };
}

async function removeMember({ userId, groupId, memberId, req }) {
  const group = await Group.findById(groupId);
  if (!group) {
    const error = new Error("Group not found");
    error.statusCode = 404;
    throw error;
  }
  ensureAdmin(group, userId);

  const target = group.members.find(
    (row) => resolveMemberUserId(row) === String(memberId) && row.isActive !== false
  );
  if (!target) {
    const error = new Error("Member not found");
    error.statusCode = 404;
    throw error;
  }

  if (String(group.ownerId) === String(memberId)) {
    const error = new Error("Transfer ownership before removing current owner");
    error.statusCode = 400;
    throw error;
  }

  target.isActive = false;
  target.removedAt = new Date();
  await group.save();

  await createActivity({
    groupId,
    actorId: userId,
    type: "member.removed",
    payload: { memberId },
  });
  emitGroupEvent(req, groupId, "group:updated", { memberRemoved: memberId });
  return { ok: true };
}

async function transferOwnership({ userId, groupId, newOwnerUserId, req }) {
  const group = await Group.findById(groupId);
  if (!group) {
    const error = new Error("Group not found");
    error.statusCode = 404;
    throw error;
  }
  if (String(group.ownerId) !== String(userId)) {
    const error = new Error("Only owner can transfer ownership");
    error.statusCode = 403;
    throw error;
  }
  const nextOwner = getMember(group, newOwnerUserId);
  if (!nextOwner) {
    const error = new Error("New owner must be an active member");
    error.statusCode = 400;
    throw error;
  }
  nextOwner.role = "admin";
  nextOwner.permissions = ["group.manage", "expense.manage", "member.manage"];
  group.ownerId = newOwnerUserId;
  await group.save();

  await createActivity({
    groupId,
    actorId: userId,
    type: "ownership.transferred",
    payload: { newOwnerUserId },
  });
  emitGroupEvent(req, groupId, "group:updated", { ownerId: newOwnerUserId });
  return { ok: true };
}

async function addGroupMemberDirect({ userId, groupId, friendUserId, req }) {
  const group = await Group.findById(groupId);
  if (!group) {
    const error = new Error("Group not found");
    error.statusCode = 404;
    throw error;
  }
  ensureAdmin(group, userId);

  const friendship = await Friendship.findOne({
    status: "accepted",
    $or: [
      { requester: userId, recipient: friendUserId },
      { requester: friendUserId, recipient: userId },
    ],
  }).lean();
  if (!friendship) {
    const error = new Error("You can only add accepted friends");
    error.statusCode = 403;
    throw error;
  }
  if (isMember(group, friendUserId)) {
    const error = new Error("User is already in this group");
    error.statusCode = 409;
    throw error;
  }

  group.members.push(toMemberShape(friendUserId, "member"));
  await group.save();

  await createActivity({
    groupId,
    actorId: userId,
    type: "member.added",
    payload: { memberId: friendUserId },
  });
  emitGroupEvent(req, groupId, "member:joined", { userId: friendUserId });

  await createNotificationAndEmit(req, {
    userId: friendUserId,
    event: "notification:new",
    notification: {
      type: "group.member_added",
      title: "Added to group",
      message: `You were added to ${group.name}`,
      relatedId: groupId,
      relatedModel: "Group",
    },
  });

  return Group.findById(groupId).populate("members.userId", "displayName email avatar").lean();
}

async function leaveGroup({ userId, groupId, req }) {
  const group = await Group.findById(groupId);
  if (!group) {
    const error = new Error("Group not found");
    error.statusCode = 404;
    throw error;
  }
  const member = getMember(group, userId);
  if (!member) {
    const error = new Error("Not a member");
    error.statusCode = 403;
    throw error;
  }

  member.isActive = false;
  member.removedAt = new Date();
  if (String(group.ownerId) === String(userId)) {
    const fallback = group.members.find(
      (row) => row.isActive !== false && resolveMemberUserId(row) !== String(userId)
    );
    if (fallback) {
      fallback.role = "admin";
      fallback.permissions = ["group.manage", "expense.manage", "member.manage"];
      group.ownerId = fallback.userId;
    }
  }
  await group.save();

  await createActivity({
    groupId,
    actorId: userId,
    type: "member.left",
    payload: {},
  });
  emitGroupEvent(req, groupId, "group:updated", { memberLeft: userId });
  return { message: "Left group" };
}

async function getInvitePreview({ token }) {
  const invite = await GroupInvite.findOne({ token }).lean();
  if (!invite) {
    const error = new Error("Invite not found");
    error.statusCode = 404;
    throw error;
  }
  const group = await Group.findById(invite.groupId).select("name").lean();
  const now = new Date();
  const expiredByTime = invite.expiresAt < now;
  const usable = invite.status === "pending" && !expiredByTime;
  return {
    status: invite.status,
    usable,
    expired: invite.status === "pending" && expiredByTime,
    groupName: group?.name || "Group",
    inviteeEmail: invite.inviteeEmail,
  };
}

async function listPendingInvitesForUser({ userId }) {
  const user = await User.findById(userId).select("email").lean();
  if (!user?.email) return [];
  const email = user.email.toLowerCase();
  const now = new Date();
  const invites = await GroupInvite.find({
    inviteeEmail: email,
    status: "pending",
    expiresAt: { $gt: now },
  })
    .sort({ createdAt: -1 })
    .limit(20)
    .populate("groupId", "name")
    .populate("inviterId", "displayName email")
    .lean();

  return invites.map((i) => ({
    _id: String(i._id),
    token: i.token,
    groupId: String(i.groupId?._id || i.groupId),
    groupName: i.groupId?.name || "Group",
    inviterId: i.inviterId,
    inviteeEmail: i.inviteeEmail,
    expiresAt: i.expiresAt,
    createdAt: i.createdAt,
  }));
}

async function resendGroupInvite({ userId, groupId, inviteId, req }) {
  const group = await Group.findById(groupId).lean();
  if (!group) {
    const error = new Error("Group not found");
    error.statusCode = 404;
    throw error;
  }
  ensureAdmin(group, userId);

  const invite = await GroupInvite.findOne({ _id: inviteId, groupId });
  if (!invite) {
    const error = new Error("Invite not found");
    error.statusCode = 404;
    throw error;
  }

  if (invite.status === "accepted" || invite.status === "cancelled" || invite.status === "rejected") {
    const error = new Error("This invite can no longer be resent");
    error.statusCode = 400;
    throw error;
  }

  const now = new Date();
  const timeExpired = invite.expiresAt < now;
  const needsRefresh = invite.status === "expired" || timeExpired;

  if (needsRefresh) {
    invite.token = nanoid(32);
    invite.status = "pending";
    invite.expiresAt = new Date(Date.now() + 1000 * 60 * 60 * 72);
  }

  await invite.save();

  const inviter = await User.findById(userId).select("displayName email").lean();
  const inviterName = inviter?.displayName || inviter?.email || "Someone";
  const inviterEmail = inviter?.email || "";

  let emailDelivered = false;
  try {
    const sendResult = await sendGroupInviteEmail({
      to: invite.inviteeEmail,
      inviterName,
      inviterEmail,
      groupName: group.name,
      token: invite.token,
    });
    emailDelivered = Boolean(sendResult?.sent);
  } catch (err) {
    console.error("[groupInvite] resend email failed:", err?.message || err);
  }

  return { ...invite.toObject(), emailDelivered };
}

async function computeGroupTotals(groupId) {
  const [expenseAgg] = await GroupExpense.aggregate([
    { $match: { groupId } },
    { $group: { _id: null, total: { $sum: "$amount" } } },
  ]);
  const [settlementAgg] = await GroupSettlement.aggregate([
    { $match: { groupId } },
    { $group: { _id: null, total: { $sum: "$amount" } } },
  ]);
  return {
    totalSpend: Number((expenseAgg?.total || 0).toFixed(2)),
    totalSettled: Number((settlementAgg?.total || 0).toFixed(2)),
  };
}

module.exports = {
  listGroups,
  createGroup,
  getGroup,
  updateGroup,
  archiveGroup,
  inviteMember,
  listInvites,
  acceptInvite,
  getInvitePreview,
  listPendingInvitesForUser,
  resendGroupInvite,
  updateMemberRole,
  removeMember,
  transferOwnership,
  addGroupMemberDirect,
  leaveGroup,
  isMember,
  getMember,
  ensureAdmin,
  computeGroupTotals,
};
