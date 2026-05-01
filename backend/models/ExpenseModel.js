const mongoose = require("mongoose");

const PAYMENT_APPS = [
  "manual",
  "google_pay",
  "bhim",
  "phonepe",
  "paytm",
  "amazon_pay",
  "other",
];

const ExpenseSchema = new mongoose.Schema(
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
      default: "expense",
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
    /** personal = only you; group = visible to group members */
    scope: {
      type: String,
      enum: ["personal", "group"],
      default: "personal",
    },
    groupId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Group",
      default: null,
    },
    /**
     * Where the record came from — UPI apps do not expose a public API to third parties;
     * your mobile app sends this after the user confirms (SMS, share sheet, or manual copy).
     */
    paymentApp: {
      type: String,
      enum: PAYMENT_APPS,
      default: "manual",
    },
    /** UPI ref / bank txn id — optional dedupe key with paymentApp */
    externalRef: {
      type: String,
      default: "",
      maxLength: 120,
      trim: true,
    },
  },
  { timestamps: true }
);

ExpenseSchema.index({ date: -1 });
ExpenseSchema.index({ category: 1, date: -1 });
ExpenseSchema.index({ userId: 1, date: -1 });
ExpenseSchema.index({ userId: 1, scope: 1, date: -1 });
ExpenseSchema.index({ groupId: 1, date: -1 });
ExpenseSchema.index(
  { userId: 1, paymentApp: 1, externalRef: 1 },
  {
    unique: true,
    partialFilterExpression: { externalRef: { $exists: true, $ne: "" } },
  }
);

const Expense = mongoose.model("Expense", ExpenseSchema);
Expense.PAYMENT_APPS = PAYMENT_APPS;
module.exports = Expense;
