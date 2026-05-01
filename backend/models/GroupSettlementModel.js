const mongoose = require("mongoose");

const GroupSettlementSchema = new mongoose.Schema(
  {
    groupId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Group",
      required: true,
      index: true,
    },
    fromUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    toUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    amount: {
      type: Number,
      required: true,
      min: 0.01,
    },
    currency: {
      type: String,
      required: true,
      trim: true,
      maxLength: 8,
    },
    method: {
      type: String,
      enum: ["cash", "upi", "bank", "other"],
      default: "cash",
    },
    reference: {
      type: String,
      default: "",
      trim: true,
      maxLength: 120,
    },
    notes: {
      type: String,
      default: "",
      trim: true,
      maxLength: 300,
    },
    settledAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
  },
  { timestamps: true }
);

GroupSettlementSchema.index({ groupId: 1, settledAt: -1, _id: -1 });

module.exports = mongoose.model("GroupSettlement", GroupSettlementSchema);
