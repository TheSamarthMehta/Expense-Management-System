const notificationService = require("../notificationService");

function getIo(req) {
  return req.app?.locals?.io || null;
}

function emitGroupEvent(req, groupId, event, payload) {
  const io = getIo(req);
  if (!io) return;
  io.to(`group:${String(groupId)}`).emit(event, payload);
}

function emitUserEvent(req, userId, event, payload) {
  const io = getIo(req);
  if (!io) return;
  io.to(`user:${String(userId)}`).emit(event, payload);
}

async function createNotificationAndEmit(req, { userId, event, notification }) {
  const created = await notificationService.create(userId, notification);
  emitUserEvent(req, userId, event, created);
  return created;
}

module.exports = {
  emitGroupEvent,
  emitUserEvent,
  createNotificationAndEmit,
};
