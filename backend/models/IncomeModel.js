const mongoose = require("mongoose");

const IncomeSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxLength: 100,
    },
    amount: {
      type: Number,
      required: true,
    },
    type: {
      type: String,
      default: "income",
    },
    date: {
      type: Date,
      required: true,
    },
    category: {
      type: String,
      required: true,
      trim: true,
      maxLength: 50,
    },
    description: {
      type: String,
      required: true,
      maxLength: 200,
      trim: true,
    },
  },
  { timestamps: true }
);

IncomeSchema.index({ date: -1 });
IncomeSchema.index({ category: 1, date: -1 });
IncomeSchema.index({ userId: 1, date: -1 });

module.exports = mongoose.model("Income", IncomeSchema);
