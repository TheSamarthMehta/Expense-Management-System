/**
 * Onboarding-only prompts via Google Gemini (same stack as `aiService.js`).
 * Uses `GEMINI_API_KEY` and optional `GEMINI_MODEL` from the environment.
 */

const aiService = require("./aiService");

const SYSTEM =
  "You are a precise assistant for a personal finance app onboarding flow. " +
  "Follow instructions exactly. When JSON is requested, respond with only valid JSON—no markdown fences, no prose.";

function isConfigured() {
  return aiService.isAiEnabled();
}

function stripCodeFences(text) {
  return String(text || "")
    .replace(/```json/gi, "")
    .replace(/```/g, "")
    .trim();
}

function safeParseJson(text) {
  try {
    return JSON.parse(stripCodeFences(text));
  } catch {
    return null;
  }
}

/**
 * @param {string} prompt
 * @param {number} [temperature]
 * @returns {Promise<string>}
 */
async function geminiPrompt(prompt, temperature = 0.35) {
  if (!isConfigured()) {
    return "";
  }
  const result = await aiService.generateText({
    system: SYSTEM,
    prompt,
    temperature,
  });
  if (result.aiUnavailable || result.aiTemporarilyUnavailable) {
    return "";
  }
  return String(result.text || "").trim();
}

/**
 * @param {string} rawName
 */
async function formatDisplayName(rawName) {
  const prompt =
    `The user typed this name: '${rawName.replace(/'/g, "′")}'. ` +
    "Return a properly formatted full name with correct capitalization and spacing. " +
    "Return only the formatted name, nothing else.";
  const text = (await geminiPrompt(prompt, 0.25)).trim();
  const singleLine = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)[0] ?? "";
  return singleLine.replace(/^["']|["']$/g, "").trim();
}

/**
 * @param {{ timezone: string; locale: string }} ctx
 */
async function detectPreferences(ctx) {
  const prompt =
    `Based on timezone '${ctx.timezone}' and browser locale '${ctx.locale}', suggest the most appropriate: ` +
    "1) currency code and label, 2) timezone display name, 3) language code. " +
    "Return only valid JSON: " +
    '{ "currency_code": string, "currency_label": string, "timezone": string, "language": string }';
  const raw = await geminiPrompt(prompt, 0.25);
  const parsed = safeParseJson(raw);
  if (!parsed || typeof parsed !== "object") return null;
  return {
    currency_code: String(parsed.currency_code || "").trim().toUpperCase(),
    currency_label: String(parsed.currency_label || "").trim(),
    timezone: String(parsed.timezone || "").trim(),
    language: String(parsed.language || "").trim().toLowerCase(),
  };
}

/**
 * @param {{ currency: string; categories: string[] }} ctx
 */
async function budgetBreakdown(ctx) {
  const cats = ctx.categories.join(", ");
  const prompt =
    `A user (currency: ${ctx.currency}) selected these monthly expense categories: ${cats}. ` +
    "Suggest a realistic monthly budget breakdown for each category and a recommended total. " +
    'Return only JSON: { "breakdown": [{ "category": string, "suggested_amount": number }], "total_suggested": number }';
  const raw = await geminiPrompt(prompt, 0.35);
  const parsed = safeParseJson(raw);
  if (!parsed || typeof parsed !== "object") return null;
  const breakdown = Array.isArray(parsed.breakdown) ? parsed.breakdown : [];
  const cleaned = breakdown
    .map((row) => ({
      category: String(row?.category || "").trim(),
      suggested_amount: Number(row?.suggested_amount),
    }))
    .filter((row) => row.category && Number.isFinite(row.suggested_amount) && row.suggested_amount >= 0);
  const total = Number(parsed.total_suggested);
  return {
    breakdown: cleaned,
    total_suggested: Number.isFinite(total) ? total : null,
  };
}

/**
 * @param {{ amount: number; currency: string; categories: string[] }} ctx
 */
async function budgetVerdict(ctx) {
  const cats = ctx.categories.join(", ");
  const prompt =
    `User set a monthly budget of ${ctx.amount} ${ctx.currency} with categories: ${cats}. ` +
    "Analyze if this is realistic. " +
    'Return JSON: { "verdict": "tight"|"reasonable"|"comfortable", "message": string (max 12 words), "emoji": string }';
  const raw = await geminiPrompt(prompt, 0.3);
  const parsed = safeParseJson(raw);
  if (!parsed || typeof parsed !== "object") return null;
  const verdict = String(parsed.verdict || "").toLowerCase();
  if (!["tight", "reasonable", "comfortable"].includes(verdict)) return null;
  const message = String(parsed.message || "")
    .trim()
    .split(/\s+/)
    .slice(0, 12)
    .join(" ");
  const emoji = String(parsed.emoji || "").trim().slice(0, 8);
  return { verdict, message, emoji };
}

/**
 * @param {{ name: string; currency: string; timezone: string; categories: string[]; monthlyBudget: number }} ctx
 */
async function profileSummary(ctx) {
  const cats = ctx.categories.join(", ");
  const prompt =
    "Generate a friendly 2-sentence personalized financial profile summary for onboarding completion. " +
    `User: name=${ctx.name}, currency=${ctx.currency}, timezone=${ctx.timezone}, categories=${cats}, monthly budget=${ctx.monthlyBudget}. ` +
    "Make it encouraging and specific to their setup. No markdown.";
  return (await geminiPrompt(prompt, 0.45)).trim();
}

async function consentExplainer() {
  const prompt =
    "Explain in simple, friendly language (2 sentences max, no jargon) what this means: " +
    "'Your financial data is confidential. Support will never ask for your password or full card number in chat.' " +
    "Make it reassuring.";
  return (await geminiPrompt(prompt, 0.35)).trim();
}

module.exports = {
  isConfigured,
  formatDisplayName,
  detectPreferences,
  budgetBreakdown,
  budgetVerdict,
  profileSummary,
  consentExplainer,
};
