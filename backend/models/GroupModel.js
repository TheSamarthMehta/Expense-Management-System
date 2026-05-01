const mongoose = require("mongoose");

const memberSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    role: {
      type: String,
      enum: ["admin", "member"],
      default: "member",
    },
    permissions: {
      type: [String],
      default: [],
    },
    joinedAt: { type: Date, default: Date.now },
    isActive: { type: Boolean, default: true },
    removedAt: { type: Date, default: null },
  },
  { _id: false }
);

const GroupSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxLength: 80,
    },
    description: {
      type: String,
      default: "",
      trim: true,
      maxLength: 500,
    },
    avatarUrl: {
      type: String,
      default: "",
      trim: true,
      maxLength: 2048,
    },
    currency: {
      type: String,
      default: "INR",
      trim: true,
      maxLength: 8,
    },
    status: {
      type: String,
      enum: ["active", "inactive", "archived"],
      default: "active",
      index: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    members: [memberSchema],
    lastActivityAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
    totalSpendCache: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  { timestamps: true }
);

GroupSchema.index({ "members.userId": 1 });
GroupSchema.index({ status: 1, lastActivityAt: -1 });

module.exports = mongoose.model("Group", GroupSchema);
