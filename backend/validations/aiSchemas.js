const { z } = require("zod");

/** Single message turn in the assistant chat. */
const chatTurnSchema = z.object({
  role: z.enum(["user", "model"]),
  text: z.string().trim().min(1).max(2000),
});

exports.aiChatBodySchema = z.object({
  message: z.string().trim().min(1, "Message is required").max(1000, "Message too long"),
  history: z.array(chatTurnSchema).max(20).optional().default([]),
});

exports.aiInsightsQuerySchema = z.object({
  lookbackDays: z
    .union([z.string(), z.number()])
    .optional()
    .transform((v) => {
      if (v === undefined || v === "") return 90;
      const n = Number(v);
      return Number.isFinite(n) ? n : 90;
    })
    .pipe(z.number().int().min(14).max(365)),
});

exports.aiCategorizeBodySchema = z.object({
  title: z.string().trim().min(1, "Title is required").max(120),
  description: z.string().trim().max(300).optional().default(""),
  amount: z
    .union([z.number(), z.string()])
    .optional()
    .transform((v) => {
      if (v === undefined || v === "") return undefined;
      const n = Number(v);
      return Number.isFinite(n) ? n : undefined;
    }),
});

exports.aiParseExpenseBodySchema = z.object({
  text: z
    .string()
    .trim()
    .min(3, "Provide at least a few words to parse")
    .max(300, "Keep it short — under 300 characters"),
});
