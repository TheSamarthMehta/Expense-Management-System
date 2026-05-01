const mongoose = require("mongoose");

const EmailOtpSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      maxLength: 120,
      index: true,
    },
    codeHash: {
      type: String,
      required: true,
      select: false,
    },
    purpose: {
      type: String,
      required: true,
      enum: ["signin_gate"],
      default: "signin_gate",
      index: true,
    },
    expiresAt: {
      type: Date,
      required: true,
      index: true,
    },
    consumedAt: {
      type: Date,
      default: null,
      index: true,
    },
    attempts: {
      type: Number,
      default: 0,
      min: 0,
      max: 10,
    },
    maxAttempts: {
      type: Number,
      default: 5,
      min: 1,
      max: 10,
    },
    ip: {
      type: String,
      default: "",
      maxLength: 64,
    },
    userAgent: {
      type: String,
      default: "",
      maxLength: 400,
    },
  },
  { timestamps: true }
);

EmailOtpSchema.index({ email: 1, purpose: 1, consumedAt: 1, expiresAt: -1 });

module.exports = mongoose.model("EmailOtp", EmailOtpSchema);
