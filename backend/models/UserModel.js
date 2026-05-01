const mongoose = require("mongoose");

const authProviderSchema = new mongoose.Schema(
  {
    provider: {
      type: String,
      enum: ["local", "google", "apple"],
      required: true,
    },
    providerId: { type: String, default: "" },
    connectedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const refreshTokenSchema = new mongoose.Schema(
  {
    tokenHash: { type: String, required: true },
    device: { type: String, default: "" },
    deviceName: { type: String, default: "" },
    userAgent: { type: String, default: "" },
    ip: { type: String, default: "" },
    location: { type: String, default: "" },
    lastActiveAt: { type: Date, default: Date.now },
    createdAt: { type: Date, default: Date.now },
    expiresAt: { type: Date, required: true },
  },
  { _id: true }
);

const notificationSettingsSchema = new mongoose.Schema(
  {
    budgetAlerts: { type: Boolean, default: true },
    weeklyDigest: { type: Boolean, default: false },
    monthlyReport: { type: Boolean, default: true },
    largeExpenseAlert: { type: Boolean, default: true },
    largeExpenseThreshold: { type: Number, default: 5000 },
    pushEnabled: { type: Boolean, default: false },
  },
  { _id: false }
);

const appearanceSettingsSchema = new mongoose.Schema(
  {
    theme: { type: String, enum: ["light", "dark", "system"], default: "system" },
    accentColor: {
      type: String,
      enum: ["indigo", "violet", "emerald", "rose", "amber"],
      default: "indigo",
    },
    compactMode: { type: Boolean, default: false },
    showCentsInAmounts: { type: Boolean, default: false },
    defaultLandingPage: {
      type: String,
      enum: ["/dashboard", "/expenses", "/budget", "/reports"],
      default: "/dashboard",
    },
  },
  { _id: false }
);

const securitySettingsSchema = new mongoose.Schema(
  {
    sessionTimeoutMinutes: { type: Number, default: 30, min: 0, max: 720 },
    loginNotifications: { type: Boolean, default: true },
  },
  { _id: false }
);

const dataSettingsSchema = new mongoose.Schema(
  {
    autoBackup: { type: Boolean, default: false },
    backupFrequency: { type: String, enum: ["daily", "weekly", "monthly"], default: "weekly" },
    lastBackupAt: { type: Date, default: null },
  },
  { _id: false }
);

const UserSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      maxLength: 120,
    },
    passwordHash: {
      type: String,
      required: true,
      select: false,
    },
    displayName: {
      type: String,
      required: true,
      trim: true,
      maxLength: 80,
    },
    avatar: { type: String, default: "" },
    currency: { type: String, default: "INR", trim: true, maxLength: 8 },
    timezone: { type: String, default: "UTC", trim: true, maxLength: 64 },
    language: { type: String, default: "en", trim: true, maxLength: 16 },
    isProfileComplete: { type: Boolean, default: true },
    isEmailVerified: { type: Boolean, default: false },
    emailVerificationToken: { type: String, default: "" },
    emailVerificationExpiry: { type: Date, default: null },
    resetPasswordToken: { type: String, default: "" },
    resetPasswordExpiry: { type: Date, default: null },
    refreshTokens: { type: [refreshTokenSchema], default: [] },
    authProviders: { type: [authProviderSchema], default: () => [{ provider: "local" }] },
    twoFactorSecret: { type: String, default: "", select: false },
    twoFactorPendingSecret: { type: String, default: "", select: false },
    isTwoFactorEnabled: { type: Boolean, default: false },
    /** Cloudinary public_id last used for profile image (delete on replace). */
    avatarPublicId: { type: String, default: "" },
    settings: {
      notifications: { type: notificationSettingsSchema, default: () => ({}) },
      appearance: { type: appearanceSettingsSchema, default: () => ({}) },
      security: { type: securitySettingsSchema, default: () => ({}) },
      data: { type: dataSettingsSchema, default: () => ({}) },
    },
    lastActivityAt: { type: Date, default: Date.now },
    isActive: { type: Boolean, default: true },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

UserSchema.index({ "refreshTokens.tokenHash": 1 });

module.exports = mongoose.model("User", UserSchema);
