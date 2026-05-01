const User = require("../../models/UserModel");
const authService = require("../../services/authService");

exports.listSessions = async (req, res) => {
  try {
    const user = await User.findById(req.userId).select("refreshTokens").lean();
    if (!user) return res.status(404).json({ message: "User not found" });
    const rawRefresh = req.cookies?.refreshToken;
    const currentHash = rawRefresh ? authService.hashRefreshToken(String(rawRefresh)) : null;
    const now = new Date();
    const sessions = (user.refreshTokens || [])
      .filter((t) => t.expiresAt && new Date(t.expiresAt) > now)
      .map((t) => ({
        id: String(t._id),
        deviceName: t.deviceName || t.device || "Unknown",
        location: t.location || "",
        ipAddress: t.ip || "",
        lastActive: (t.lastActiveAt || t.createdAt || new Date(0)).toISOString(),
        isCurrent: Boolean(currentHash && t.tokenHash === currentHash),
        createdAt: (t.createdAt || new Date(0)).toISOString(),
      }));
    res.json({ sessions });
  } catch (e) {
    res.status(500).json({ message: e.message || "Error" });
  }
};

exports.deleteSession = async (req, res) => {
  try {
    const id = String(req.validated?.params?.id || req.params.id || "");
    const rawRefresh = req.cookies?.refreshToken;
    const currentHash = rawRefresh ? authService.hashRefreshToken(String(rawRefresh)) : null;
    const user = await User.findById(req.userId).select("refreshTokens").exec();
    if (!user) return res.status(404).json({ message: "User not found" });
    const tokens = user.refreshTokens || [];
    const target = tokens.find((t) => String(t._id) === id);
    if (!target) return res.status(404).json({ message: "Session not found" });
    if (currentHash && target.tokenHash === currentHash) {
      return res.status(400).json({ message: "Cannot revoke current session" });
    }
    user.refreshTokens = tokens.filter((t) => String(t._id) !== id);
    await user.save();
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ message: e.message || "Error" });
  }
};

exports.deleteOtherSessions = async (req, res) => {
  try {
    const rawRefresh = req.cookies?.refreshToken;
    const currentHash = rawRefresh ? authService.hashRefreshToken(String(rawRefresh)) : null;
    const user = await User.findById(req.userId).select("refreshTokens").exec();
    if (!user) return res.status(404).json({ message: "User not found" });
    const tokens = user.refreshTokens || [];
    if (!currentHash) {
      user.refreshTokens = [];
    } else {
      user.refreshTokens = tokens.filter((t) => t.tokenHash === currentHash);
    }
    await user.save();
    res.json({ revokedCount: tokens.length - user.refreshTokens.length });
  } catch (e) {
    res.status(500).json({ message: e.message || "Error" });
  }
};
