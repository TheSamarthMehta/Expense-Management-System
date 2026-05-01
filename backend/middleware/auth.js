const User = require("../models/UserModel");
const { verifyAccessToken } = require("../services/authService");

async function requireAuth(req, res, next) {
  try {
    const h = req.headers.authorization;
    if (!h || !String(h).startsWith("Bearer ")) {
      return res.status(401).json({ message: "Authorization required", errorCode: "TOKEN_MISSING" });
    }
    const token = String(h).slice(7);
    let decoded;
    try {
      decoded = verifyAccessToken(token);
    } catch (e) {
      const name = e && e.name;
      if (name === "TokenExpiredError") {
        return res.status(401).json({ message: "Access token expired", errorCode: "TOKEN_EXPIRED" });
      }
      return res.status(401).json({ message: "Invalid token", errorCode: "INVALID_TOKEN" });
    }

    req.userId = decoded.sub;
    req.userEmail = decoded.email;

    const user = await User.findById(req.userId)
      .select("settings.security.sessionTimeoutMinutes lastActivityAt isActive")
      .lean();
    if (!user || !user.isActive) {
      return res.status(401).json({ message: "User not found", errorCode: "USER_INACTIVE" });
    }
    const minutes = user.settings?.security?.sessionTimeoutMinutes ?? 0;
    if (minutes > 0 && user.lastActivityAt) {
      const idleMs = Date.now() - new Date(user.lastActivityAt).getTime();
      if (idleMs > minutes * 60 * 1000) {
        return res.status(401).json({
          message: "Session expired due to inactivity",
          errorCode: "SESSION_IDLE_TIMEOUT",
        });
      }
    }
    User.updateOne({ _id: req.userId }, { $set: { lastActivityAt: new Date() } }).catch(() => {});

    next();
  } catch (e) {
    next(e);
  }
}

function optionalAuth(req, res, next) {
  const h = req.headers.authorization;
  if (!h || !String(h).startsWith("Bearer ")) {
    return next();
  }
  const token = String(h).slice(7);
  try {
    const decoded = verifyAccessToken(token);
    req.userId = decoded.sub;
    req.userEmail = decoded.email;
  } catch {
    /* ignore */
  }
  next();
}

module.exports = { requireAuth, optionalAuth };
