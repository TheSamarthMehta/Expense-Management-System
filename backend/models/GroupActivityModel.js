const mongoose = require("mongoose");

const GroupActivitySchema = new mongoose.Schema(
  {
    groupId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Group",
      required: true,
      index: true,
    },
    actorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    type: {
      type: String,
      required: true,
      trim: true,
      maxLength: 60,
      index: true,
    },
    payload: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
  },
  { timestamps: true }
);

GroupActivitySchema.index({ groupId: 1, createdAt: -1, _id: -1 });
GroupActivitySchema.index({ groupId: 1, type: 1, createdAt: -1 });
GroupActivitySchema.index({ groupId: 1, actorId: 1, createdAt: -1 });

module.exports = mongoose.model("GroupActivity", GroupActivitySchema);
