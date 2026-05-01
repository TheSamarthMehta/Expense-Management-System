const aiService = require("../services/aiService");
const { respondHttpError } = require("../utils/errorResponder");

const PERSONAL_FINANCE_SYSTEM = `You are an in-app AI assistant for an expense tracker called "Expense Management".
You help the signed-in user understand their personal spending, budgets, and savings — based ONLY on the
financial snapshot the server passes you in the prompt. Currency context is Indian Rupees (₹) unless noted.

Rules:
- Be concise. Prefer short, scannable answers (≤120 words for chat, ≤80 for insights).
- Use the snapshot data only. If the user asks about something not in the snapshot, say you don't have that detail.
- Never invent transactions or amounts. If a number isn't present, say so.
- Use plain English, no markdown headings. Bullets are okay.
- Format money as ₹X,XXX (no decimals unless paise are meaningful).
- Be encouraging and practical, not preachy.`;

const ALLOWED_CATEGORIES = [
  "food_dining",
  "transportation",
  "shopping",
  "entertainment",
  "health",
  "education",
  "housing",
  "utilities",
  "travel",
  "personal_care",
  "insurance",
  "investments",
  "gifts",
  "business",
  "salary",
  "freelance",
  "other",
];

/* -------------------------------------------------------------------------- */
/* Status                                                                      */
/* -------------------------------------------------------------------------- */

exports.getStatus = async (_req, res) => {
  res.status(200).json({ enabled: aiService.isAiEnabled() });
};

/* -------------------------------------------------------------------------- */
/* Smart insights — Dashboard card                                             */
/* -------------------------------------------------------------------------- */

exports.getInsights = async (req, res) => {
  try {
    const { lookbackDays } = req.validated.query;
    const ctx = await aiService.buildFinancialContext(req.userId, { lookbackDays });

    if (!aiService.isAiEnabled()) {
      return res.status(200).json({
        enabled: false,
        message: "AI insights are not configured on this server. Add GEMINI_API_KEY to enable.",
        snapshot: ctx,
      });
    }

    if (ctx.totals.transactionCount === 0) {
      return res.status(200).json({
        enabled: true,
        snapshot: ctx,
        insights: [],
        summary: "No personal expenses in the lookback window — add expenses to get AI insights.",
      });
    }

    const schema = {
      type: "object",
      properties: {
        summary: { type: "string", description: "1-sentence headline (≤120 chars)." },
        insights: {
          type: "array",
          items: {
            type: "object",
            properties: {
              title: { type: "string", description: "≤6 words." },
              detail: { type: "string", description: "≤30 words explanation, plain English." },
              tone: { type: "string", enum: ["positive", "neutral", "warning", "tip"] },
            },
            required: ["title", "detail", "tone"],
          },
          minItems: 3,
          maxItems: 5,
        },
      },
      required: ["summary", "insights"],
    };

    const prompt =
      `Analyze this user's last ${lookbackDays} days of personal finance activity and produce 3-5 insight bullets. ` +
      `Look for patterns: top categories, savings rate, budget adherence, day-over-day spending trends, ` +
      `unusually high category spend. Avoid generic advice.\n\n` +
      `SNAPSHOT (JSON):\n${JSON.stringify(ctx)}`;

    const result = await aiService.generateJson({
      system: PERSONAL_FINANCE_SYSTEM,
      prompt,
      schema,
      temperature: 0.4,
    });

    if (result.aiTemporarilyUnavailable) {
      return res.status(200).json({
        enabled: true,
        snapshot: ctx,
        insights: [],
        summary: "AI is busy right now. Please try again shortly.",
      });
    }

    if (!result.data) {
      return res.status(200).json({
        enabled: true,
        snapshot: ctx,
        insights: [],
        summary: "Could not generate insights right now. Try again in a minute.",
      });
    }

    res.status(200).json({
      enabled: true,
      snapshot: ctx,
      summary: result.data.summary,
      insights: result.data.insights,
    });
  } catch (error) {
    return respondHttpError(res, req, error);
  }
};

/* -------------------------------------------------------------------------- */
/* AI assistant chat                                                           */
/* -------------------------------------------------------------------------- */

exports.postChat = async (req, res) => {
  try {
    const { message, history } = req.validated.body;
    if (!aiService.isAiEnabled()) {
      return res.status(200).json({
        enabled: false,
        reply:
          "The AI assistant is not configured on this server. Ask the administrator to set GEMINI_API_KEY.",
      });
    }

    const ctx = await aiService.buildFinancialContext(req.userId, { lookbackDays: 90 });
    const grounded = `${PERSONAL_FINANCE_SYSTEM}

USER FINANCIAL SNAPSHOT (last 90 days, JSON — your single source of truth):
${JSON.stringify(ctx)}

If the user asks something not answerable from this snapshot, say so politely and suggest what data you would need.`;

    const result = await aiService.generateChat({
      system: grounded,
      history: history || [],
      userMessage: message,
      temperature: 0.5,
    });

    if (result.aiTemporarilyUnavailable) {
      return res.status(200).json({
        enabled: true,
        reply: "AI is currently under high load. Please try again in a minute.",
      });
    }

    res.status(200).json({
      enabled: true,
      reply: result.text || "I couldn't generate a reply just now. Try rephrasing your question.",
    });
  } catch (error) {
    return respondHttpError(res, req, error);
  }
};

/* -------------------------------------------------------------------------- */
/* Auto-categorize an expense                                                  */
/* -------------------------------------------------------------------------- */

exports.postCategorize = async (req, res) => {
  try {
    const { title, description, amount } = req.validated.body;
    if (!aiService.isAiEnabled()) {
      return res.status(200).json({ enabled: false, category: "other", confidence: 0 });
    }

    const schema = {
      type: "object",
      properties: {
        category: { type: "string", enum: ALLOWED_CATEGORIES },
        confidence: { type: "number", description: "0–1 confidence." },
        reason: { type: "string", description: "≤12 words why." },
      },
      required: ["category", "confidence"],
    };

    const prompt = `Pick the single best category for this expense.
Title: ${title}
Description: ${description || "(none)"}
Amount: ${amount ?? "(unknown)"}
Allowed categories: ${ALLOWED_CATEGORIES.join(", ")}.
Return JSON only.`;

    const result = await aiService.generateJson({
      system: "You are a categorization classifier. Output only valid JSON.",
      prompt,
      schema,
      temperature: 0.0,
    });

    if (result.aiTemporarilyUnavailable) {
      return res.status(200).json({ enabled: true, category: "other", confidence: 0 });
    }

    if (!result.data) {
      return res.status(200).json({ enabled: true, category: "other", confidence: 0 });
    }
    res.status(200).json({ enabled: true, ...result.data });
  } catch (error) {
    return respondHttpError(res, req, error);
  }
};

/* -------------------------------------------------------------------------- */
/* Parse free-form text into a structured expense draft                        */
/* -------------------------------------------------------------------------- */

exports.postParseExpense = async (req, res) => {
  try {
    const { text } = req.validated.body;
    if (!aiService.isAiEnabled()) {
      return res.status(200).json({ enabled: false, draft: null });
    }

    const schema = {
      type: "object",
      properties: {
        title: { type: "string", description: "Concise title (≤6 words)." },
        amount: { type: "number", description: "Numeric amount in user's currency." },
        category: { type: "string", enum: ALLOWED_CATEGORIES },
        date: {
          type: "string",
          description: "ISO date YYYY-MM-DD. Default to today if unspecified.",
        },
        description: { type: "string", description: "Original text or short paraphrase." },
        confidence: { type: "number", description: "0–1 confidence." },
      },
      required: ["title", "amount", "category", "date"],
    };

    const today = new Date().toISOString().slice(0, 10);
    const prompt = `Extract a structured expense from this free-form text. If something is missing, infer reasonably (default date = today: ${today}).
Allowed categories: ${ALLOWED_CATEGORIES.join(", ")}.
Text: "${text}"
Return JSON only.`;

    const result = await aiService.generateJson({
      system: "You are an extraction model for personal expenses. Output only valid JSON.",
      prompt,
      schema,
      temperature: 0.1,
    });

    if (result.aiTemporarilyUnavailable) {
      return res.status(200).json({ enabled: true, draft: null });
    }

    if (!result.data) {
      return res.status(200).json({ enabled: true, draft: null });
    }

    const amt = Number(result.data.amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      return res.status(200).json({ enabled: true, draft: null, parseError: "no_amount" });
    }

    res.status(200).json({
      enabled: true,
      draft: {
        title: String(result.data.title || text.slice(0, 60)),
        amount: amt,
        category: ALLOWED_CATEGORIES.includes(result.data.category) ? result.data.category : "other",
        date: typeof result.data.date === "string" ? result.data.date : today,
        description: String(result.data.description || text),
        confidence: Number.isFinite(result.data.confidence) ? result.data.confidence : 0.5,
      },
    });
  } catch (error) {
    return respondHttpError(res, req, error);
  }
};
