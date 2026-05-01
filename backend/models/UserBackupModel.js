const mongoose = require("mongoose");

const userBackupSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    storagePath: { type: String, required: true },
    downloadUrl: { type: String, default: "" },
    sizeBytes: { type: Number, default: 0 },
    transactionCount: { type: Number, default: 0 },
  },
  { timestamps: true }
);

userBackupSchema.index({ userId: 1, createdAt: -1 });

module.exports = mongoose.model("UserBackup", userBackupSchema);
