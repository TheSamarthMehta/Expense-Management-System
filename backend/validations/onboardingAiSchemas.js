const { z } = require("zod");

exports.onboardingFormatNameSchema = z
  .object({
    rawName: z.string().trim().min(1, "Name is required").max(120),
  })
  .strict();

exports.onboardingDetectPreferencesSchema = z
  .object({
    timezone: z.string().trim().min(1).max(120),
    locale: z.string().trim().min(1).max(40),
  })
  .strict();

exports.onboardingBudgetBreakdownSchema = z
  .object({
    currency: z.string().trim().min(2).max(8),
    categories: z.array(z.string().trim().min(1).max(40)).min(1).max(20),
  })
  .strict();

exports.onboardingBudgetVerdictSchema = z
  .object({
    amount: z.coerce.number().finite().positive().max(1_000_000_000),
    currency: z.string().trim().min(2).max(8),
    categories: z.array(z.string().trim().min(1).max(40)).min(1).max(20),
  })
  .strict();

exports.onboardingProfileSummarySchema = z
  .object({
    name: z.string().trim().min(2).max(80),
    currency: z.string().trim().min(2).max(8),
    timezone: z.string().trim().min(1).max(64),
    categories: z.array(z.string().trim().min(1).max(40)).min(1).max(20),
    monthlyBudget: z.coerce.number().finite().positive().max(1_000_000_000),
  })
  .strict();
