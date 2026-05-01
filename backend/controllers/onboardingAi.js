const onboardingAi = require("../services/geminiOnboardingService");
const { respondHttpError } = require("../utils/errorResponder");

function transientFailure() {
  return { ok: false, reason: "unavailable" };
}

function notConfigured() {
  return { ok: false, reason: "not_configured" };
}

exports.postFormatDisplayName = async (req, res) => {
  try {
    if (!onboardingAi.isConfigured()) {
      return res.status(200).json(notConfigured());
    }
    const { rawName } = req.validated.body;
    const formatted = await onboardingAi.formatDisplayName(rawName);
    if (!formatted) {
      return res.status(200).json(transientFailure());
    }
    return res.status(200).json({ ok: true, formatted });
  } catch (error) {
    const status = /** @type {{ statusCode?: number }} */ (error)?.statusCode;
    if (status === 429 || status === 503 || status === 504) {
      return res.status(200).json(transientFailure());
    }
    return respondHttpError(res, req, error);
  }
};

exports.postDetectPreferences = async (req, res) => {
  try {
    if (!onboardingAi.isConfigured()) {
      return res.status(200).json(notConfigured());
    }
    const { timezone, locale } = req.validated.body;
    const data = await onboardingAi.detectPreferences({ timezone, locale });
    if (!data) {
      return res.status(200).json(transientFailure());
    }
    return res.status(200).json({ ok: true, data });
  } catch (error) {
    const status = /** @type {{ statusCode?: number }} */ (error)?.statusCode;
    if (status === 429 || status === 503 || status === 504) {
      return res.status(200).json(transientFailure());
    }
    return respondHttpError(res, req, error);
  }
};

exports.postBudgetBreakdown = async (req, res) => {
  try {
    if (!onboardingAi.isConfigured()) {
      return res.status(200).json(notConfigured());
    }
    const { currency, categories } = req.validated.body;
    const data = await onboardingAi.budgetBreakdown({ currency, categories });
    if (!data || !Array.isArray(data.breakdown)) {
      return res.status(200).json(transientFailure());
    }
    return res.status(200).json({ ok: true, data });
  } catch (error) {
    const status = /** @type {{ statusCode?: number }} */ (error)?.statusCode;
    if (status === 429 || status === 503 || status === 504) {
      return res.status(200).json(transientFailure());
    }
    return respondHttpError(res, req, error);
  }
};

exports.postBudgetVerdict = async (req, res) => {
  try {
    if (!onboardingAi.isConfigured()) {
      return res.status(200).json(notConfigured());
    }
    const { amount, currency, categories } = req.validated.body;
    const data = await onboardingAi.budgetVerdict({ amount, currency, categories });
    if (!data) {
      return res.status(200).json(transientFailure());
    }
    return res.status(200).json({ ok: true, data });
  } catch (error) {
    const status = /** @type {{ statusCode?: number }} */ (error)?.statusCode;
    if (status === 429 || status === 503 || status === 504) {
      return res.status(200).json(transientFailure());
    }
    return respondHttpError(res, req, error);
  }
};

exports.postProfileSummary = async (req, res) => {
  try {
    if (!onboardingAi.isConfigured()) {
      return res.status(200).json(notConfigured());
    }
    const { name, currency, timezone, categories, monthlyBudget } = req.validated.body;
    const summary = await onboardingAi.profileSummary({
      name,
      currency,
      timezone,
      categories,
      monthlyBudget,
    });
    if (!summary) {
      return res.status(200).json(transientFailure());
    }
    return res.status(200).json({ ok: true, summary });
  } catch (error) {
    const status = /** @type {{ statusCode?: number }} */ (error)?.statusCode;
    if (status === 429 || status === 503 || status === 504) {
      return res.status(200).json(transientFailure());
    }
    return respondHttpError(res, req, error);
  }
};

exports.postConsentExplainer = async (req, res) => {
  try {
    if (!onboardingAi.isConfigured()) {
      return res.status(200).json(notConfigured());
    }
    const explanation = await onboardingAi.consentExplainer();
    if (!explanation) {
      return res.status(200).json(transientFailure());
    }
    return res.status(200).json({ ok: true, explanation });
  } catch (error) {
    const status = /** @type {{ statusCode?: number }} */ (error)?.statusCode;
    if (status === 429 || status === 503 || status === 504) {
      return res.status(200).json(transientFailure());
    }
    return respondHttpError(res, req, error);
  }
};
