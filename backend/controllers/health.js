const mongoose = require("mongoose");

exports.getHealth = async (req, res) => {
  const dbState = mongoose.connection.readyState;
  const states = { 0: "disconnected", 1: "connected", 2: "connecting", 3: "disconnecting" };
  const ok = dbState === 1;
  res.status(ok ? 200 : 503).json({
    status: ok ? "ok" : "degraded",
    uptimeSec: Math.round(process.uptime()),
    database: states[dbState] || String(dbState),
    version: "1.0.0",
    features: [
      "auth_jwt",
      "user_scoped_data",
      "friends_and_groups",
      "payment_app_tags_import",
      "dashboard",
      "budgets",
      "probability_insights",
      "export_csv",
      "anomaly_detection",
    ],
    note:
      "Google Pay / BHIM do not offer a public API for third-party apps to read your payments. " +
      "This API accepts transactions your client sends after the user confirms (import or manual).",
  });
};
