const { Server } = require("socket.io");
const { verifyAccessToken } = require("../services/authService");

function createSocketServer(httpServer) {
  const io = new Server(httpServer, {
    cors: {
      origin: true,
      credentials: true,
    },
  });

  io.use((socket, next) => {
    try {
      const token = socket.handshake.auth?.token || socket.handshake.headers?.authorization?.replace(/^Bearer\s+/i, "");
      if (!token) return next(new Error("Auth token required"));
      const decoded = verifyAccessToken(token);
      socket.data.userId = decoded.sub;
      return next();
    } catch {
      return next(new Error("Invalid socket token"));
    }
  });

  io.on("connection", (socket) => {
    const userId = String(socket.data.userId);
    socket.join(`user:${userId}`);

    socket.on("group:join", (groupId) => {
      if (!groupId) return;
      socket.join(`group:${String(groupId)}`);
    });

    socket.on("group:leave", (groupId) => {
      if (!groupId) return;
      socket.leave(`group:${String(groupId)}`);
    });
  });

  return io;
}

module.exports = {
  createSocketServer,
};
