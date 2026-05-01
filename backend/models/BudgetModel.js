const mongoose = require("mongoose");

const BudgetSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    category: {
      type: String,
      required: true,
      trim: true,
      maxLength: 50,
    },
    year: { type: Number, required: true, min: 2000, max: 2100 },
    month: { type: Number, required: true, min: 1, max: 12 },
    limit: {
      type: Number,
      required: true,
      min: 0,
    },
    note: {
      type: String,
      maxLength: 200,
      trim: true,
      default: "",
    },
    /** When set, summary uses this as spent instead of personal expense aggregate for the month */
    manualSpentOverride: {
      type: Number,
      default: null,
    },
    alertEnabled: { type: Boolean, default: false },
    alertThreshold: {
      type: Number,
      enum: [50, 75, 90, 100],
      default: 90,
    },
    rolloverEnabled: { type: Boolean, default: false },
    rolloverAmount: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true }
);

BudgetSchema.index({ userId: 1, category: 1, year: 1, month: 1 }, { unique: true });

module.exports = mongoose.model("Budget", BudgetSchema);
