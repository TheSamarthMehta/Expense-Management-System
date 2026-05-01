const Group = require("../../models/GroupModel");
const GroupActivity = require("../../models/GroupActivityModel");
const { decodeCursor, encodeCursor } = require("./cursor");

async function createActivity({ groupId, actorId, type, payload }) {
  const activity = await GroupActivity.create({
    groupId,
    actorId,
    type,
    payload: payload || {},
  });
  await Group.updateOne({ _id: groupId }, { $set: { lastActivityAt: new Date() } });
  return activity.toObject();
}

async function listActivities({
  groupId,
  cursor,
  limit,
  type,
  userId,
  from,
  to,
}) {
  const parsed = decodeCursor(cursor);
  const filter = { groupId };
  if (type) filter.type = type;
  if (userId) filter.actorId = userId;
  if (from || to) {
    filter.createdAt = {};
    if (from) filter.createdAt.$gte = new Date(from);
    if (to) filter.createdAt.$lte = new Date(to);
  }
  if (parsed && parsed.createdAt && parsed.id) {
    filter.$or = [
      { createdAt: { $lt: new Date(parsed.createdAt) } },
      { createdAt: new Date(parsed.createdAt), _id: { $lt: parsed.id } },
    ];
  }

  const rows = await GroupActivity.find(filter)
    .sort({ createdAt: -1, _id: -1 })
    .limit(limit + 1)
    .populate("actorId", "displayName email avatar")
    .lean();

  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;
  const nextCursor = hasMore
    ? encodeCursor({
        createdAt: items[items.length - 1].createdAt,
        id: items[items.length - 1]._id,
      })
    : null;

  return { items, nextCursor };
}

module.exports = {
  createActivity,
  listActivities,
};
