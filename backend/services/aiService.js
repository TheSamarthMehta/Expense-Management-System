/**
 * AI service — Google Gemini integration for the Expense Management System.
 *
 * Privacy posture:
 * - We never send raw transaction notes/titles to the model unless a feature
 *   explicitly requires it (categorize / parse-expense need the user input
 *   text by definition).
 * - For "insights" we only send aggregate statistics derived server-side.
 * - The API key never leaves the server. All AI calls are gated by `requireAuth`.
 *
 * Graceful degradation:
 * - If `GEMINI_API_KEY` is unset, we return a typed `{ aiUnavailable: true }`
 *   shape instead of throwing — the frontend renders an "AI not configured"
 *   empty state rather than a hard error.
 */

const mongoose = require("mongoose");
const ExpenseSchema = require("../models/ExpenseModel");
const IncomeSchema = require("../models/IncomeModel");
const BudgetSchema = require("../models/BudgetModel");

const DEFAULT_MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";
const MAX_TRANSIENT_RETRIES = 2;

let _client = null;
let _genAiModule = null;
function getClient() {
  if (!process.env.GEMINI_API_KEY) return null;
  if (_client) return _client;
  if (!_genAiModule) {
    // eslint-disable-next-line global-require
    _genAiModule = require("@google/genai");
  }
  const { GoogleGenAI } = _genAiModule;
  _client = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  return _client;
}

function isAiEnabled() {
  return Boolean(process.env.GEMINI_API_KEY);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function extractStatusCode(error) {
  if (!error || typeof error !== "object") return null;
  const direct = error.status ?? error.statusCode ?? error.code;
  if (typeof direct === "number") return direct;
  const message = typeof error.message === "string" ? error.message : "";
  const statusMatch = /"code"\s*:\s*(\d{3})/.exec(message);
  if (statusMatch) return Number(statusMatch[1]);
  return null;
}

function isTransientAiError(error) {
  const status = extractStatusCode(error);
  if (status === 429 || status === 503 || status === 504) return true;
  const msg = String(error?.message || "").toUpperCase();
  return msg.includes("UNAVAILABLE") || msg.includes("HIGH DEMAND") || msg.includes("RESOURCE_EXHAUSTED");
}

async function generateContentWithRetry({ model, contents, config }) {
  const client = getClient();
  if (!client) return { aiUnavailable: true, response: null };

  let attempt = 0;
  // Exponential backoff with light jitter for transient provider outages.
  while (attempt <= MAX_TRANSIENT_RETRIES) {
    try {
      const response = await client.models.generateContent({ model, contents, config });
      return { aiUnavailable: false, aiTemporarilyUnavailable: false, response };
    } catch (error) {
      const transient = isTransientAiError(error);
      if (!transient || attempt === MAX_TRANSIENT_RETRIES) {
        if (transient) {
          return { aiUnavailable: false, aiTemporarilyUnavailable: true, response: null };
        }
        throw error;
      }
      const waitMs = 300 * 2 ** attempt + Math.floor(Math.random() * 120);
      // eslint-disable-next-line no-await-in-loop
      await sleep(waitMs);
      attempt += 1;
    }
  }

  return { aiUnavailable: false, aiTemporarilyUnavailable: true, response: null };
}

/* -------------------------------------------------------------------------- */
/* Context builder                                                             */
/* -------------------------------------------------------------------------- */

/**
 * Build an aggregated, privacy-safe financial snapshot for the user.
 * Only totals/categories/dates — no individual transaction descriptions.
 */
async function buildFinancialContext(userId, { lookbackDays = 90 } = {}) {
  const uid = new mongoose.Types.ObjectId(userId);
  const now = new Date();
  const since = new Date(now);
  since.setHours(0, 0, 0, 0);
  since.setDate(since.getDate() - (lookbackDays - 1));

  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  monthStart.setHours(0, 0, 0, 0);

  const [
    expenseTotal,
    incomeTotal,
    expenseByCategory,
    monthExpenseTotal,
    monthIncomeTotal,
    monthBudgets,
    expenseByDay,
  ] = await Promise.all([
    ExpenseSchema.aggregate([
      { $match: { userId: uid, scope: "personal", date: { $gte: since } } },
      { $group: { _id: null, total: { $sum: "$amount" }, count: { $sum: 1 } } },
    ]),
    IncomeSchema.aggregate([
      { $match: { userId: uid, date: { $gte: since } } },
      { $group: { _id: null, total: { $sum: "$amount" }, count: { $sum: 1 } } },
    ]),
    ExpenseSchema.aggregate([
      { $match: { userId: uid, scope: "personal", date: { $gte: since } } },
      {
        $group: {
          _id: "$category",
          total: { $sum: "$amount" },
          count: { $sum: 1 },
        },
      },
      { $sort: { total: -1 } },
      { $limit: 10 },
      { $project: { category: "$_id", total: 1, count: 1, _id: 0 } },
    ]),
    ExpenseSchema.aggregate([
      { $match: { userId: uid, scope: "personal", date: { $gte: monthStart } } },
      { $group: { _id: null, total: { $sum: "$amount" }, count: { $sum: 1 } } },
    ]),
    IncomeSchema.aggregate([
      { $match: { userId: uid, date: { $gte: monthStart } } },
      { $group: { _id: null, total: { $sum: "$amount" } } },
    ]),
    BudgetSchema.find({
      userId: uid,
      year: now.getFullYear(),
      month: now.getMonth() + 1,
    })
      .select("category limit")
      .lean(),
    ExpenseSchema.aggregate([
      { $match: { userId: uid, scope: "personal", date: { $gte: since } } },
      {
        $group: {
          _id: { $dateToString: { format: "%Y-%m-%d", date: "$date" } },
          total: { $sum: "$amount" },
        },
      },
      { $sort: { _id: 1 } },
    ]),
  ]);

  const expTotal = expenseTotal[0]?.total ?? 0;
  const incTotal = incomeTotal[0]?.total ?? 0;
  const expCount = expenseTotal[0]?.count ?? 0;
  const monthExp = monthExpenseTotal[0]?.total ?? 0;
  const monthInc = monthIncomeTotal[0]?.total ?? 0;
  const daysWithExp = expenseByDay.length;
  const avgDailySpend = daysWithExp > 0 ? Math.round((expTotal / daysWithExp) * 100) / 100 : 0;
  const savingsRate = incTotal > 0 ? Math.round(((incTotal - expTotal) / incTotal) * 1000) / 10 : null;

  // Map per-category spend to budgets (current month)
  const monthCatTotalsAgg = await ExpenseSchema.aggregate([
    { $match: { userId: uid, scope: "personal", date: { $gte: monthStart } } },
    { $group: { _id: "$category", total: { $sum: "$amount" } } },
  ]);
  const monthCatTotals = new Map(monthCatTotalsAgg.map((r) => [r._id, r.total]));
  const budgetSnapshot = monthBudgets.map((b) => {
    const spent = monthCatTotals.get(b.category) ?? 0;
    const pct = b.limit > 0 ? Math.round((spent / b.limit) * 1000) / 10 : 0;
    return { category: b.category, limit: b.limit, spent: Math.round(spent * 100) / 100, percentUsed: pct };
  });

  return {
    lookbackDays,
    period: {
      from: since.toISOString().slice(0, 10),
      to: now.toISOString().slice(0, 10),
    },
    totals: {
      expenseLookback: Math.round(expTotal * 100) / 100,
      incomeLookback: Math.round(incTotal * 100) / 100,
      expenseThisMonth: Math.round(monthExp * 100) / 100,
      incomeThisMonth: Math.round(monthInc * 100) / 100,
      transactionCount: expCount,
      avgDailySpend,
      savingsRatePercent: savingsRate,
    },
    topCategories: expenseByCategory.map((c) => ({
      category: c.category,
      total: Math.round(c.total * 100) / 100,
      count: c.count,
    })),
    budgets: budgetSnapshot,
  };
}

/* -------------------------------------------------------------------------- */
/* Generation helpers                                                          */
/* -------------------------------------------------------------------------- */

/**
 * Call Gemini for free-form text and return the trimmed string.
 */
async function generateText({ system, prompt, temperature = 0.4 }) {
  if (!isAiEnabled()) {
    return { aiUnavailable: true, text: "" };
  }
  const model = DEFAULT_MODEL;
  const result = await generateContentWithRetry({
    model,
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    config: {
      temperature,
      systemInstruction: system,
    },
  });
  if (result.aiTemporarilyUnavailable) {
    return { aiUnavailable: false, aiTemporarilyUnavailable: true, text: "" };
  }
  const response = result.response;
  const text = response?.text || "";
  return { aiUnavailable: false, text: text.trim() };
}

/**
 * Call Gemini in JSON mode with an explicit JSON schema. Returns parsed object.
 */
async function generateJson({ system, prompt, schema, temperature = 0.2 }) {
  if (!isAiEnabled()) {
    return { aiUnavailable: true, data: null };
  }
  const model = DEFAULT_MODEL;
  const result = await generateContentWithRetry({
    model,
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    config: {
      temperature,
      systemInstruction: system,
      responseMimeType: "application/json",
      responseSchema: schema,
    },
  });
  if (result.aiTemporarilyUnavailable) {
    return { aiUnavailable: false, aiTemporarilyUnavailable: true, data: null };
  }
  const response = result.response;
  const raw = response?.text || "";
  try {
    const data = JSON.parse(raw);
    return { aiUnavailable: false, data };
  } catch {
    return { aiUnavailable: false, data: null, parseError: raw };
  }
}

/**
 * Multi-turn chat: pass a short conversation history. Each turn is
 * `{ role: 'user' | 'model', text: string }`.
 */
async function generateChat({ system, history, userMessage, temperature = 0.4 }) {
  if (!isAiEnabled()) {
    return { aiUnavailable: true, text: "" };
  }
  const model = DEFAULT_MODEL;
  const contents = [
    ...history.map((h) => ({
      role: h.role === "model" ? "model" : "user",
      parts: [{ text: h.text }],
    })),
    { role: "user", parts: [{ text: userMessage }] },
  ];
  const result = await generateContentWithRetry({
    model,
    contents,
    config: {
      temperature,
      systemInstruction: system,
    },
  });
  if (result.aiTemporarilyUnavailable) {
    return { aiUnavailable: false, aiTemporarilyUnavailable: true, text: "" };
  }
  const response = result.response;
  return { aiUnavailable: false, text: (response?.text || "").trim() };
}

module.exports = {
  isAiEnabled,
  buildFinancialContext,
  generateText,
  generateJson,
  generateChat,
};
