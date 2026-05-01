const User = require("../models/UserModel");
const authService = require("../services/authService");
const { destroyByPublicId, extractPublicIdFromSecureUrl } = require("../services/avatarUploadService");
const emailOtpService = require("../services/emailOtpService");
const { respondHttpError, logDeveloperError } = require("../utils/errorResponder");
const { enrichSessionMeta } = require("../utils/sessionMeta");

function refreshCookieOptions() {
  const days = authService.getRefreshDays();
  const maxAge = days * 24 * 60 * 60 * 1000;
  const isProduction = process.env.NODE_ENV === "production";
  const sameSite = process.env.COOKIE_SAME_SITE || (isProduction ? "none" : "lax");
  const secure =
    process.env.COOKIE_SECURE === "true" ||
    (process.env.COOKIE_SECURE !== "false" && isProduction);
  const domain = process.env.COOKIE_DOMAIN || undefined;

  return {
    httpOnly: true,
    secure,
    sameSite,
    domain,
    maxAge,
    path: "/",
  };
}

function setRefreshCookie(res, rawRefresh) {
  res.cookie("refreshToken", rawRefresh, refreshCookieOptions());
}

function clearRefreshCookie(res) {
  const isProduction = process.env.NODE_ENV === "production";
  const sameSite = process.env.COOKIE_SAME_SITE || (isProduction ? "none" : "lax");
  const secure =
    process.env.COOKIE_SECURE === "true" ||
    (process.env.COOKIE_SECURE !== "false" && isProduction);
  const domain = process.env.COOKIE_DOMAIN || undefined;

  res.clearCookie("refreshToken", {
    httpOnly: true,
    secure,
    sameSite,
    domain,
    path: "/",
  });
}

exports.register = async (req, res) => {
  try {
    const body = req.validated.body;
    const result = await authService.registerUser(body, await enrichSessionMeta(req));
    setRefreshCookie(res, result.refreshToken);
    if (process.env.NODE_ENV !== "production" && process.env.LOG_EMAIL_TOKENS === "true") {
      console.log("[dev] email verification token:", result.emailVerificationToken);
    }
    res.status(201).json({
      accessToken: result.accessToken,
      user: authService.toPublicUser(result.user),
    });
  } catch (e) {
    return respondHttpError(res, req, e);
  }
};

exports.login = async (req, res) => {
  try {
    const body = req.validated.body;
    const result = await authService.loginUser(body, await enrichSessionMeta(req));
    setRefreshCookie(res, result.refreshToken);
    res.status(200).json({
      accessToken: result.accessToken,
      user: authService.toPublicUser(result.user),
    });
  } catch (e) {
    return respondHttpError(res, req, e);
  }
};

exports.refreshToken = async (req, res) => {
  try {
    const raw = req.cookies?.refreshToken;
    if (!raw) {
      clearRefreshCookie(res);
      return res
        .status(401)
        .json({ message: "Refresh token required", errorCode: "REFRESH_MISSING" });
    }
    const result = await authService.refreshSession(raw, await enrichSessionMeta(req));
    setRefreshCookie(res, result.refreshToken);
    res.status(200).json({
      accessToken: result.accessToken,
      user: authService.toPublicUser(result.user),
    });
  } catch (e) {
    clearRefreshCookie(res);
    return respondHttpError(res, req, e);
  }
};

exports.logout = async (req, res) => {
  try {
    const raw = req.cookies?.refreshToken;
    if (req.userId && raw) {
      await authService.logoutUser(req.userId, raw);
    } else if (raw) {
      const tokenHash = authService.hashRefreshToken(raw);
      await User.updateOne(
        { "refreshTokens.tokenHash": tokenHash },
        { $pull: { refreshTokens: { tokenHash } } }
      );
    } else if (req.userId) {
      await authService.logoutUser(req.userId, null);
    }
    clearRefreshCookie(res);
    res.status(200).json({ message: "Logged out" });
  } catch (e) {
    return respondHttpError(res, req, e);
  }
};

exports.getMe = async (req, res) => {
  try {
    const user = await User.findById(req.userId).lean();
    if (!user || !user.isActive) return res.status(404).json({ message: "User not found" });
    res.status(200).json(authService.toPublicUser(user));
  } catch (e) {
    return respondHttpError(res, req, e);
  }
};

exports.patchMe = async (req, res) => {
  try {
    const b = req.validated.body;
    const prev = await User.findById(req.userId).select("avatar avatarPublicId").lean();
    const updates = {};
    if (b.name !== undefined) updates.displayName = b.name;
    if (b.currency !== undefined) updates.currency = String(b.currency).toUpperCase().slice(0, 8);
    if (b.timezone !== undefined) updates.timezone = b.timezone;
    if (b.language !== undefined) updates.language = b.language;
    if (b.avatar !== undefined) {
      updates.avatar = b.avatar;
      const url = String(b.avatar || "");
      if (url && url.includes("res.cloudinary.com")) {
        updates.avatarPublicId = extractPublicIdFromSecureUrl(url);
      } else {
        updates.avatarPublicId = "";
      }
      const oldPid =
        prev?.avatarPublicId || (prev?.avatar ? extractPublicIdFromSecureUrl(prev.avatar) : "");
      const newPid = updates.avatarPublicId || "";
      if (oldPid && oldPid !== newPid) {
        await destroyByPublicId(oldPid);
      }
    }
    if (b.isProfileComplete !== undefined) updates.isProfileComplete = true;
    const user = await User.findByIdAndUpdate(req.userId, { $set: updates }, { new: true }).lean();
    if (!user || !user.isActive) return res.status(404).json({ message: "User not found" });
    res.status(200).json(authService.toPublicUser(user));
  } catch (e) {
    return respondHttpError(res, req, e);
  }
};

exports.sendEmailOtp = async (req, res) => {
  try {
    const body = req.validated.body;
    const result = await emailOtpService.sendSigninOtp(body, await enrichSessionMeta(req));
    res.status(200).json(result);
  } catch (e) {
    return respondHttpError(res, req, e);
  }
};

exports.verifyEmailOtp = async (req, res) => {
  try {
    const body = req.validated.body;
    const result = await emailOtpService.verifySigninOtp(body);
    const session = await authService.issueTokenPairForEmail(result.email, await enrichSessionMeta(req));
    if (session) {
      setRefreshCookie(res, session.refreshToken);
      return res.status(200).json({
        ...result,
        accessToken: session.accessToken,
        user: authService.toPublicUser(session.user),
      });
    }
    return res.status(200).json({
      ...result,
      needsFirebaseSession: true,
    });
  } catch (e) {
    return respondHttpError(res, req, e);
  }
};

exports.firebaseSession = async (req, res) => {
  try {
    const { verifyIdToken } = require("../services/firebaseAdminService");
    const body = req.validated.body;
    const decoded = await verifyIdToken(body.idToken);
    if (body.email) {
      const expected = String(body.email).toLowerCase().trim();
      const actual = String(decoded.email || "").toLowerCase().trim();
      if (!actual || actual !== expected) {
        return res.status(400).json({ message: "Email does not match this sign-in session." });
      }
    }
    const session = await authService.issueTokenPairFromFirebaseDecoded(decoded, await enrichSessionMeta(req));
    setRefreshCookie(res, session.refreshToken);
    res.status(200).json({
      accessToken: session.accessToken,
      user: authService.toPublicUser(session.user),
    });
  } catch (e) {
    if (e.errorCode === "FIREBASE_ADMIN_CONFIG") {
      logDeveloperError(e, req, { area: "firebase-session" });
      return res.status(503).json({
        message:
          "Sign-in with Google is temporarily unavailable. Please try again later or use email sign-in.",
        errorCode: "FIREBASE_ADMIN_CONFIG",
      });
    }
    return respondHttpError(res, req, e);
  }
};

exports.firebaseSignup = async (req, res) => {
  try {
    const { verifyIdToken } = require("../services/firebaseAdminService");
    const body = req.validated.body;
    const decoded = await verifyIdToken(body.idToken);
    if (body.email) {
      const expected = String(body.email).toLowerCase().trim();
      const actual = String(decoded.email || "").toLowerCase().trim();
      if (!actual || actual !== expected) {
        return res.status(400).json({ message: "Email does not match this signup session." });
      }
    }
    const session = await authService.signupFromFirebaseDecoded(decoded, await enrichSessionMeta(req));
    setRefreshCookie(res, session.refreshToken);
    res.status(201).json({
      accessToken: session.accessToken,
      user: authService.toPublicUser(session.user),
    });
  } catch (e) {
    if (e.errorCode === "FIREBASE_ADMIN_CONFIG") {
      logDeveloperError(e, req, { area: "firebase-signup" });
      return res.status(503).json({
        message:
          "Google sign-up is temporarily unavailable. Please try again later or register with email.",
        errorCode: "FIREBASE_ADMIN_CONFIG",
      });
    }
    return respondHttpError(res, req, e);
  }
};
