const Notification = require("../models/NotificationModel");

async function list(userId) {
  return Notification.find({ userId }).sort({ createdAt: -1 }).limit(100).lean();
}

async function markRead(userId, id) {
  await Notification.updateOne({ _id: id, userId }, { isRead: true });
  return { ok: true };
}

async function markAllRead(userId) {
  await Notification.updateMany({ userId, isRead: false }, { isRead: true });
  return { ok: true };
}

async function remove(userId, id) {
  await Notification.deleteOne({ _id: id, userId });
  return { ok: true };
}

async function create(userId, payload) {
  const n = await Notification.create({
    userId,
    type: payload.type,
    title: payload.title,
    message: payload.message,
    relatedId: payload.relatedId || null,
    relatedModel: payload.relatedModel || "",
    isRead: false,
  });
  return n.toObject();
}

module.exports = {
  list,
  markRead,
  markAllRead,
  remove,
  create,
};
