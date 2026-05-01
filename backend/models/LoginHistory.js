const mongoose = require("mongoose");

const loginHistorySchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    method: { type: String, required: true },
    ip: { type: String, default: "" },
    userAgent: { type: String, default: "" },
    success: { type: Boolean, default: true },
  },
  { timestamps: true }
);

loginHistorySchema.index({ userId: 1, createdAt: -1 });

module.exports =
  mongoose.models.LoginHistory || mongoose.model("LoginHistory", loginHistorySchema);
