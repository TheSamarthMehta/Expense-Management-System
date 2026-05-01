const mongoose = require("mongoose");

const splitItemSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    amount: {
      type: Number,
      required: true,
      min: 0,
    },
    percent: {
      type: Number,
      default: null,
      min: 0,
      max: 100,
    },
  },
  { _id: false }
);

const GroupExpenseSchema = new mongoose.Schema(
  {
    groupId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Group",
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
    fxRate: {
      type: Number,
      default: 1,
      min: 0.000001,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxLength: 100,
    },
    notes: {
      type: String,
      default: "",
      trim: true,
      maxLength: 1000,
    },
    category: {
      type: String,
      default: "other",
      trim: true,
      maxLength: 50,
    },
    paidBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    splitType: {
      type: String,
      enum: ["equal", "exact", "percentage"],
      required: true,
    },
    splits: {
      type: [splitItemSchema],
      default: [],
    },
    participantIds: {
      type: [mongoose.Schema.Types.ObjectId],
      ref: "User",
      default: [],
    },
    billImageUrl: {
      type: String,
      default: "",
      trim: true,
      maxLength: 2048,
    },
    date: {
      type: Date,
      required: true,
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

GroupExpenseSchema.index({ groupId: 1, date: -1, _id: -1 });
GroupExpenseSchema.index({ groupId: 1, paidBy: 1, date: -1 });
GroupExpenseSchema.index({ groupId: 1, category: 1, date: -1 });

module.exports = mongoose.model("GroupExpense", GroupExpenseSchema);
