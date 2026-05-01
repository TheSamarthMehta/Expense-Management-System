const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const User = require("../models/UserModel");
const LoginHistory = require("../models/LoginHistory");

const SALT_ROUNDS = 12;
const MAX_REFRESH_SESSIONS = 10;

function getAccessSecret() {
  const s = process.env.JWT_ACCESS_SECRET || process.env.JWT_SECRET;
  if (!s && process.env.NODE_ENV === "production") {
    throw new Error("JWT_ACCESS_SECRET is required in production");
  }
  return s || "dev-only-access-secret-change-me";
}

function getAccessExpiry() {
  return process.env.JWT_ACCESS_EXPIRY || "15m";
}

function getRefreshDays() {
  const m = /^(\d+)d$/i.exec(String(process.env.JWT_REFRESH_EXPIRY || "7d"));
  return m ? parseInt(m[1], 10) : 7;
}

function hashRefreshToken(raw) {
  return crypto.createHash("sha256").update(raw, "utf8").digest("hex");
}

function signAccessToken(user) {
  return jwt.sign(
    {
      sub: String(user._id),
      email: user.email,
      name: user.displayName,
    },
    getAccessSecret(),
    { expiresIn: getAccessExpiry() }
  );
}

function verifyAccessToken(token) {
  return jwt.verify(token, getAccessSecret());
}

async function appendRefreshSession(userDoc, rawRefresh, meta) {
  if (!Array.isArray(userDoc.refreshTokens)) {
    userDoc.refreshTokens = [];
  }
  const tokenHash = hashRefreshToken(rawRefresh);
  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + getRefreshDays());

  userDoc.refreshTokens.push({
    tokenHash,
    device: meta.device || "",
    deviceName: meta.deviceName || meta.device || "",
    userAgent: meta.userAgent || "",
    ip: meta.ip || "",
    location: meta.location || "",
    lastActiveAt: new Date(),
    createdAt: new Date(),
    expiresAt,
  });
  userDoc.lastActivityAt = new Date();

  while (userDoc.refreshTokens.length > MAX_REFRESH_SESSIONS) {
    userDoc.refreshTokens.shift();
  }

  await userDoc.save();
}

async function removeRefreshByHash(userId, tokenHash) {
  await User.updateOne(
    { _id: userId },
    { $pull: { refreshTokens: { tokenHash } } }
  );
}

/**
 * @param {{ name: string, email: string, password: string }} input
 * @param {{ userAgent?: string, ip?: string }} meta
 */
async function registerUser(input, meta) {
  const email = String(input.email).toLowerCase().trim();
  const exists = await User.findOne({ email }).lean();
  if (exists) {
    const err = new Error("Email already registered");
    err.statusCode = 409;
    throw err;
  }

  const passwordHash = await bcrypt.hash(String(input.password), SALT_ROUNDS);
  const verifyToken = crypto.randomBytes(32).toString("hex");
  const verifyExpiry = new Date(Date.now() + 24 * 60 * 60 * 1000);

  const user = await User.create({
    email,
    passwordHash,
    displayName: String(input.name).trim().slice(0, 80),
    isProfileComplete: false,
    authProviders: [{ provider: "local", providerId: "", connectedAt: new Date() }],
    emailVerificationToken: verifyToken,
    emailVerificationExpiry: verifyExpiry,
    isEmailVerified: process.env.SKIP_EMAIL_VERIFICATION === "true",
  });

  const rawRefresh = crypto.randomBytes(32).toString("hex");
  await appendRefreshSession(user, rawRefresh, meta);

  await LoginHistory.create({
    userId: user._id,
    method: "local_register",
    ip: meta.ip || "",
    userAgent: meta.userAgent || "",
    success: true,
  });

  return {
    user,
    accessToken: signAccessToken(user),
    refreshToken: rawRefresh,
    emailVerificationToken: verifyToken,
  };
}

/**
 * @param {{ email: string, password: string }} input
 * @param {{ userAgent?: string, ip?: string }} meta
 */
async function loginUser(input, meta) {
  const email = String(input.email).toLowerCase().trim();
  const user = await User.findOne({ email })
    .select("+passwordHash +refreshTokens")
    .exec();

  if (!user) {
    const err = new Error("Account not found. Please sign up first.");
    err.statusCode = 404;
    err.errorCode = "ACCOUNT_NOT_FOUND";
    throw err;
  }

  if (!user.isActive) {
    const err = new Error("Your account is inactive. Contact support.");
    err.statusCode = 401;
    throw err;
  }

  const providers =
    Array.isArray(user.authProviders) && user.authProviders.length > 0
      ? user.authProviders
      : [{ provider: "local" }];
  const hasLocal = providers.some((p) => p.provider === "local");
  if (!hasLocal) {
    const err = new Error("This email uses social sign-in. Use Google or Apple.");
    err.statusCode = 400;
    err.errorCode = "OAUTH_ONLY";
    throw err;
  }

  const ok = await bcrypt.compare(String(input.password), user.passwordHash);
  if (!ok) {
    await LoginHistory.create({
      userId: user._id,
      method: "local_login",
      ip: meta.ip || "",
      userAgent: meta.userAgent || "",
      success: false,
    });
    const err = new Error("Invalid email or password");
    err.statusCode = 401;
    throw err;
  }

  const rawRefresh = crypto.randomBytes(32).toString("hex");
  await appendRefreshSession(user, rawRefresh, meta);

  await LoginHistory.create({
    userId: user._id,
    method: "local_login",
    ip: meta.ip || "",
    userAgent: meta.userAgent || "",
    success: true,
  });

  return {
    user,
    accessToken: signAccessToken(user),
    refreshToken: rawRefresh,
  };
}

/**
 * Rotate refresh token; return new pair or throw
 * @param {string} rawRefresh
 * @param {{ userAgent?: string, ip?: string }} meta
 */
async function refreshSession(rawRefresh, meta) {
  if (!rawRefresh || typeof rawRefresh !== "string") {
    const err = new Error("Refresh token required");
    err.statusCode = 401;
    err.errorCode = "REFRESH_MISSING";
    throw err;
  }

  const tokenHash = hashRefreshToken(rawRefresh);
  const user = await User.findOne({
    "refreshTokens.tokenHash": tokenHash,
    isActive: true,
  })
    .select("+refreshTokens")
    .exec();

  if (!user) {
    const err = new Error("Invalid refresh token");
    err.statusCode = 401;
    err.errorCode = "REFRESH_INVALID";
    throw err;
  }

  const tokens = Array.isArray(user.refreshTokens) ? user.refreshTokens : [];
  const session = tokens.find((t) => t.tokenHash === tokenHash);
  if (!session || session.expiresAt < new Date()) {
    await removeRefreshByHash(user._id, tokenHash);
    const err = new Error("Refresh token expired");
    err.statusCode = 401;
    err.errorCode = "REFRESH_EXPIRED";
    throw err;
  }

  user.refreshTokens = tokens.filter((t) => t.tokenHash !== tokenHash);
  const newRaw = crypto.randomBytes(32).toString("hex");
  await appendRefreshSession(user, newRaw, meta);

  return {
    user,
    accessToken: signAccessToken(user),
    refreshToken: newRaw,
  };
}

async function logoutUser(userId, rawRefresh) {
  if (rawRefresh) {
    const tokenHash = hashRefreshToken(rawRefresh);
    await removeRefreshByHash(userId, tokenHash);
  } else {
    await User.updateOne({ _id: userId }, { $set: { refreshTokens: [] } });
  }
}

function toPublicUser(user) {
  const u = user.toObject ? user.toObject() : user;
  return {
    id: u._id,
    email: u.email,
    name: u.displayName,
    avatar: u.avatar || "",
    currency: u.currency || "INR",
    timezone: u.timezone || "UTC",
    language: u.language || "en",
    isProfileComplete: !!u.isProfileComplete,
    isEmailVerified: !!u.isEmailVerified,
    createdAt: u.createdAt,
    updatedAt: u.updatedAt,
  };
}

/**
 * Issue JWT + refresh for an existing Mongo user after email OTP (local accounts).
 * @param {string} email
 * @param {{ userAgent?: string, ip?: string, device?: string }} meta
 * @returns {Promise<{ accessToken: string, refreshToken: string, user: import("mongoose").Document } | null>}
 */
async function issueTokenPairForEmail(email, meta) {
  const normalized = String(email || "").toLowerCase().trim();
  const user = await User.findOne({ email: normalized })
    .select("+passwordHash +refreshTokens")
    .exec();
  if (!user || !user.isActive) {
    return null;
  }
  if (!user.isEmailVerified) {
    user.isEmailVerified = true;
    await user.save();
  }
  const rawRefresh = crypto.randomBytes(32).toString("hex");
  await appendRefreshSession(user, rawRefresh, meta);
  await LoginHistory.create({
    userId: user._id,
    method: "email_otp",
    ip: meta.ip || "",
    userAgent: meta.userAgent || "",
    success: true,
  });
  return {
    user,
    accessToken: signAccessToken(user),
    refreshToken: rawRefresh,
  };
}

/**
 * Issue JWT + refresh from Firebase ID token for existing signed-up users.
 * @param {import("firebase-admin").auth.DecodedIdToken} decoded
 * @param {{ userAgent?: string, ip?: string, device?: string }} meta
 */
async function issueTokenPairFromFirebaseDecoded(decoded, meta) {
  if (!decoded.email) {
    const err = new Error("Firebase account has no email");
    err.statusCode = 400;
    throw err;
  }
  if (!decoded.email_verified) {
    const err = new Error("Verify your Google email before continuing.");
    err.statusCode = 403;
    throw err;
  }
  const email = String(decoded.email).toLowerCase().trim();
  const user = await User.findOne({ email }).select("+passwordHash +refreshTokens").exec();

  if (!user) {
    const err = new Error("Account not found. Please sign up first.");
    err.statusCode = 404;
    err.errorCode = "ACCOUNT_NOT_FOUND";
    throw err;
  }

  const providers =
    Array.isArray(user.authProviders) && user.authProviders.length > 0
      ? user.authProviders
      : [{ provider: "local", providerId: "", connectedAt: new Date() }];
  const hasGoogle = providers.some(
    (p) => p.provider === "google" && p.providerId === decoded.uid
  );
  if (!hasGoogle) {
    providers.push({ provider: "google", providerId: decoded.uid, connectedAt: new Date() });
    user.authProviders = providers;
    if (!user.avatar && decoded.picture) {
      user.avatar = String(decoded.picture);
    }
    if (!user.displayName && decoded.name) {
      user.displayName = String(decoded.name).slice(0, 80);
    }
    await user.save();
  }

  const refreshed = await User.findById(user._id).select("+passwordHash +refreshTokens").exec();
  if (!refreshed || !refreshed.isActive) {
    const err = new Error("User not found");
    err.statusCode = 404;
    throw err;
  }
  const rawRefresh = crypto.randomBytes(32).toString("hex");
  await appendRefreshSession(refreshed, rawRefresh, meta);
  await LoginHistory.create({
    userId: refreshed._id,
    method: "firebase_google",
    ip: meta.ip || "",
    userAgent: meta.userAgent || "",
    success: true,
  });
  return {
    user: refreshed,
    accessToken: signAccessToken(refreshed),
    refreshToken: rawRefresh,
  };
}

/**
 * Create a brand-new account from Firebase identity (signup intent only).
 * @param {import("firebase-admin").auth.DecodedIdToken} decoded
 * @param {{ userAgent?: string, ip?: string, device?: string }} meta
 */
async function signupFromFirebaseDecoded(decoded, meta) {
  if (!decoded.email) {
    const err = new Error("Firebase account has no email");
    err.statusCode = 400;
    throw err;
  }
  if (!decoded.email_verified) {
    const err = new Error("Verify your Google email before continuing.");
    err.statusCode = 403;
    throw err;
  }

  const email = String(decoded.email).toLowerCase().trim();
  const exists = await User.findOne({ email }).lean();
  if (exists) {
    const err = new Error("Account already exists. Please sign in instead.");
    err.statusCode = 409;
    err.errorCode = "ACCOUNT_EXISTS_SIGNIN";
    throw err;
  }

  const passwordHash = await bcrypt.hash(crypto.randomBytes(48).toString("hex"), SALT_ROUNDS);
  const user = await User.create({
    email,
    passwordHash,
    displayName: String(decoded.name || email.split("@")[0]).slice(0, 80),
    avatar: String(decoded.picture || ""),
    isEmailVerified: true,
    isProfileComplete: false,
    authProviders: [{ provider: "google", providerId: decoded.uid, connectedAt: new Date() }],
  });

  const rawRefresh = crypto.randomBytes(32).toString("hex");
  await appendRefreshSession(user, rawRefresh, meta);
  await LoginHistory.create({
    userId: user._id,
    method: "firebase_google_signup",
    ip: meta.ip || "",
    userAgent: meta.userAgent || "",
    success: true,
  });

  return {
    user,
    accessToken: signAccessToken(user),
    refreshToken: rawRefresh,
  };
}

module.exports = {
  signAccessToken,
  verifyAccessToken,
  registerUser,
  loginUser,
  refreshSession,
  logoutUser,
  toPublicUser,
  hashRefreshToken,
  getRefreshDays,
  issueTokenPairForEmail,
  issueTokenPairFromFirebaseDecoded,
  signupFromFirebaseDecoded,
};
