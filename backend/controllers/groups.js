const { respondHttpError } = require("../utils/errorResponder");
const groupService = require("../services/groups/groupService");
const groupExpenseService = require("../services/groups/groupExpenseService");
const settlementService = require("../services/groups/settlementService");
const groupActivityService = require("../services/groups/groupActivityService");
const groupAnalyticsService = require("../services/groups/groupAnalyticsService");

function getStatus(error) {
  return error?.statusCode || 500;
}

exports.createGroup = async (req, res) => {
  try {
    const group = await groupService.createGroup({
      userId: req.userId,
      body: req.validated?.body || req.body,
      req,
    });
    res.status(201).json(group);
  } catch (error) {
    if (error.statusCode) return res.status(getStatus(error)).json({ message: error.message });
    return respondHttpError(res, req, error);
  }
};

exports.listGroups = async (req, res) => {
  try {
    const payload = await groupService.listGroups({
      userId: req.userId,
      query: req.validated?.query || req.query,
    });
    res.status(200).json(payload);
  } catch (error) {
    if (error.statusCode) return res.status(getStatus(error)).json({ message: error.message });
    return respondHttpError(res, req, error);
  }
};

exports.getGroup = async (req, res) => {
  try {
    const group = await groupService.getGroup({
      userId: req.userId,
      groupId: req.params.groupId,
    });
    res.status(200).json(group);
  } catch (error) {
    if (error.statusCode) return res.status(getStatus(error)).json({ message: error.message });
    return respondHttpError(res, req, error);
  }
};

exports.updateGroup = async (req, res) => {
  try {
    const group = await groupService.updateGroup({
      userId: req.userId,
      groupId: req.params.groupId,
      body: req.validated?.body || req.body,
      req,
    });
    res.status(200).json(group);
  } catch (error) {
    if (error.statusCode) return res.status(getStatus(error)).json({ message: error.message });
    return respondHttpError(res, req, error);
  }
};

exports.archiveGroup = async (req, res) => {
  try {
    const payload = await groupService.archiveGroup({
      userId: req.userId,
      groupId: req.params.groupId,
      req,
    });
    res.status(200).json(payload);
  } catch (error) {
    if (error.statusCode) return res.status(getStatus(error)).json({ message: error.message });
    return respondHttpError(res, req, error);
  }
};

exports.inviteMember = async (req, res) => {
  try {
    const invite = await groupService.inviteMember({
      userId: req.userId,
      groupId: req.params.groupId,
      body: req.validated?.body || req.body,
      req,
    });
    res.status(201).json(invite);
  } catch (error) {
    if (error.statusCode) return res.status(getStatus(error)).json({ message: error.message });
    return respondHttpError(res, req, error);
  }
};

exports.listInvites = async (req, res) => {
  try {
    const invites = await groupService.listInvites({
      userId: req.userId,
      groupId: req.params.groupId,
    });
    res.status(200).json({ invites });
  } catch (error) {
    if (error.statusCode) return res.status(getStatus(error)).json({ message: error.message });
    return respondHttpError(res, req, error);
  }
};

exports.acceptInvite = async (req, res) => {
  try {
    const payload = await groupService.acceptInvite({
      userId: req.userId,
      token: req.params.token,
      req,
    });
    res.status(200).json(payload);
  } catch (error) {
    if (error.statusCode) return res.status(getStatus(error)).json({ message: error.message });
    return respondHttpError(res, req, error);
  }
};

exports.previewInvite = async (req, res) => {
  try {
    const payload = await groupService.getInvitePreview({ token: req.params.token });
    res.status(200).json(payload);
  } catch (error) {
    if (error.statusCode) return res.status(getStatus(error)).json({ message: error.message });
    return respondHttpError(res, req, error);
  }
};

exports.listMyPendingInvites = async (req, res) => {
  try {
    const invites = await groupService.listPendingInvitesForUser({ userId: req.userId });
    res.status(200).json({ invites });
  } catch (error) {
    if (error.statusCode) return res.status(getStatus(error)).json({ message: error.message });
    return respondHttpError(res, req, error);
  }
};

exports.resendInvite = async (req, res) => {
  try {
    const payload = await groupService.resendGroupInvite({
      userId: req.userId,
      groupId: req.params.groupId,
      inviteId: req.params.inviteId,
      req,
    });
    res.status(200).json(payload);
  } catch (error) {
    if (error.statusCode) return res.status(getStatus(error)).json({ message: error.message });
    return respondHttpError(res, req, error);
  }
};

exports.addMember = async (req, res) => {
  try {
    const group = await groupService.addGroupMemberDirect({
      userId: req.userId,
      groupId: req.params.groupId,
      friendUserId: req.validated?.body?.friendUserId || req.body.friendUserId,
      req,
    });
    res.status(200).json(group);
  } catch (error) {
    if (error.statusCode) return res.status(getStatus(error)).json({ message: error.message });
    return respondHttpError(res, req, error);
  }
};

exports.leaveGroup = async (req, res) => {
  try {
    const payload = await groupService.leaveGroup({
      userId: req.userId,
      groupId: req.params.groupId,
      req,
    });
    res.status(200).json(payload);
  } catch (error) {
    if (error.statusCode) return res.status(getStatus(error)).json({ message: error.message });
    return respondHttpError(res, req, error);
  }
};

exports.updateMemberRole = async (req, res) => {
  try {
    const payload = await groupService.updateMemberRole({
      userId: req.userId,
      groupId: req.params.groupId,
      memberId: req.params.memberId,
      role: req.validated?.body?.role || req.body.role,
      req,
    });
    res.status(200).json(payload);
  } catch (error) {
    if (error.statusCode) return res.status(getStatus(error)).json({ message: error.message });
    return respondHttpError(res, req, error);
  }
};

exports.removeMember = async (req, res) => {
  try {
    const payload = await groupService.removeMember({
      userId: req.userId,
      groupId: req.params.groupId,
      memberId: req.params.memberId,
      req,
    });
    res.status(200).json(payload);
  } catch (error) {
    if (error.statusCode) return res.status(getStatus(error)).json({ message: error.message });
    return respondHttpError(res, req, error);
  }
};

exports.transferOwnership = async (req, res) => {
  try {
    const payload = await groupService.transferOwnership({
      userId: req.userId,
      groupId: req.params.groupId,
      newOwnerUserId: req.validated?.body?.newOwnerUserId || req.body.newOwnerUserId,
      req,
    });
    res.status(200).json(payload);
  } catch (error) {
    if (error.statusCode) return res.status(getStatus(error)).json({ message: error.message });
    return respondHttpError(res, req, error);
  }
};

exports.createExpense = async (req, res) => {
  try {
    const expense = await groupExpenseService.createGroupExpense({
      userId: req.userId,
      groupId: req.params.groupId,
      body: req.validated?.body || req.body,
      req,
    });
    res.status(201).json(expense);
  } catch (error) {
    if (error.statusCode) return res.status(getStatus(error)).json({ message: error.message });
    return respondHttpError(res, req, error);
  }
};

exports.listExpenses = async (req, res) => {
  try {
    const payload = await groupExpenseService.listGroupExpenses({
      userId: req.userId,
      groupId: req.params.groupId,
      query: req.validated?.query || req.query,
    });
    res.status(200).json(payload);
  } catch (error) {
    if (error.statusCode) return res.status(getStatus(error)).json({ message: error.message });
    return respondHttpError(res, req, error);
  }
};

exports.getSplitSuggestion = async (req, res) => {
  try {
    const payload = await groupExpenseService.getSplitSuggestion({
      userId: req.userId,
      groupId: req.params.groupId,
      participantIds: req.body.participantIds || [],
      category: req.body.category || "other",
    });
    res.status(200).json(payload);
  } catch (error) {
    if (error.statusCode) return res.status(getStatus(error)).json({ message: error.message });
    return respondHttpError(res, req, error);
  }
};

exports.getBalances = async (req, res) => {
  try {
    const group = await groupService.getGroup({ userId: req.userId, groupId: req.params.groupId });
    const payload = await settlementService.computeBalances(group._id);
    res.status(200).json(payload);
  } catch (error) {
    if (error.statusCode) return res.status(getStatus(error)).json({ message: error.message });
    return respondHttpError(res, req, error);
  }
};

exports.createSettlement = async (req, res) => {
  try {
    const payload = await settlementService.createSettlement({
      userId: req.userId,
      groupId: req.params.groupId,
      body: req.validated?.body || req.body,
      req,
    });
    res.status(201).json(payload);
  } catch (error) {
    if (error.statusCode) return res.status(getStatus(error)).json({ message: error.message });
    return respondHttpError(res, req, error);
  }
};

exports.listActivity = async (req, res) => {
  try {
    await groupService.getGroup({ userId: req.userId, groupId: req.params.groupId });
    const payload = await groupActivityService.listActivities({
      groupId: req.params.groupId,
      cursor: req.validated?.query?.cursor || req.query.cursor,
      limit: req.validated?.query?.limit || Number(req.query.limit || 30),
      type: req.validated?.query?.type || req.query.type,
      userId: req.validated?.query?.userId || req.query.userId,
      from: req.validated?.query?.from || req.query.from,
      to: req.validated?.query?.to || req.query.to,
    });
    res.status(200).json(payload);
  } catch (error) {
    if (error.statusCode) return res.status(getStatus(error)).json({ message: error.message });
    return respondHttpError(res, req, error);
  }
};

exports.getAnalytics = async (req, res) => {
  try {
    const payload = await groupAnalyticsService.getGroupAnalytics({
      userId: req.userId,
      groupId: req.params.groupId,
    });
    res.status(200).json(payload);
  } catch (error) {
    if (error.statusCode) return res.status(getStatus(error)).json({ message: error.message });
    return respondHttpError(res, req, error);
  }
};
