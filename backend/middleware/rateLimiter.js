const rateLimit = require("express-rate-limit");
const { ipKeyGenerator } = require("express-rate-limit");

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Too many attempts, try again later" },
});

/**
 * Cookie refresh is called often by SPAs (boot, 401 retry, tab focus). It must not share the
 * strict login/register bucket or users hit 429 after a few failed refreshes.
 */
const refreshTokenLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    message: "Too many session refresh requests. Try again in a minute.",
    errorCode: "REFRESH_RATE_LIMIT",
  },
});

const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 100,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Too many requests" },
});

/**
 * AI endpoints hit a paid/quota'd model — keep the per-user budget tight
 * so a runaway client cannot exhaust the project quota.
 */
const aiLimiter = rateLimit({
  windowMs: 60 * 1000,
  /** Onboarding runs several short Gemini calls; 15/min was too easy to hit with Strict Mode + effect churn. */
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req, res) => req.userId || ipKeyGenerator(req, res),
  message: {
    message: "Too many AI requests. Please wait a minute before trying again.",
    errorCode: "AI_RATE_LIMIT",
  },
});

module.exports = { authLimiter, refreshTokenLimiter, apiLimiter, aiLimiter };
