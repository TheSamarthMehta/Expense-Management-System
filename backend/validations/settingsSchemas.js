const { z } = require("zod");

const notificationPatch = z
  .object({
    budgetAlerts: z.boolean().optional(),
    weeklyDigest: z.boolean().optional(),
    monthlyReport: z.boolean().optional(),
    largeExpenseAlert: z.boolean().optional(),
    largeExpenseThreshold: z.number().int().min(1).max(1_000_000_000).optional(),
    pushEnabled: z.boolean().optional(),
  })
  .strict()
  .refine((d) => Object.keys(d).length > 0, { message: "At least one field is required" });

exports.notificationPatchSchema = notificationPatch;

exports.appearancePatchSchema = z
  .object({
    theme: z.enum(["light", "dark", "system"]).optional(),
    accentColor: z.enum(["indigo", "violet", "emerald", "rose", "amber"]).optional(),
    compactMode: z.boolean().optional(),
    showCentsInAmounts: z.boolean().optional(),
    defaultLandingPage: z.enum(["/dashboard", "/expenses", "/budget", "/reports"]).optional(),
  })
  .strict()
  .refine((d) => Object.keys(d).length > 0, { message: "At least one field is required" });

exports.securityPatchSchema = z
  .object({
    sessionTimeoutMinutes: z.number().int().min(0).max(720).optional(),
    loginNotifications: z.boolean().optional(),
  })
  .strict()
  .refine((d) => Object.keys(d).length > 0, { message: "At least one field is required" });

exports.dataSettingsPatchSchema = z
  .object({
    autoBackup: z.boolean().optional(),
    backupFrequency: z.enum(["daily", "weekly", "monthly"]).optional(),
  })
  .strict()
  .refine((d) => Object.keys(d).length > 0, { message: "At least one field is required" });

exports.twoFaVerifyBodySchema = z
  .object({
    code: z.string().trim().min(6).max(12),
  })
  .strict();

exports.twoFaDisableBodySchema = z
  .object({
    code: z.string().trim().min(6).max(32),
  })
  .strict();

exports.changePasswordBodySchema = z
  .object({
    currentPassword: z.string().min(1).max(200),
    newPassword: z
      .string()
      .min(8)
      .max(200)
      .refine((s) => /[0-9]/.test(s), "New password must contain a number")
      .refine((s) => /[^A-Za-z0-9]/.test(s), "New password must contain a symbol"),
  })
  .strict();

exports.deleteMonthBodySchema = z
  .object({
    confirmation: z.literal("CLEAR MONTH"),
  })
  .strict();

exports.deleteAllTxBodySchema = z
  .object({
    confirmation: z.literal("DELETE"),
  })
  .strict();

exports.deleteAccountBodySchema = z
  .object({
    confirmation: z.string().trim().min(3).max(120),
  })
  .strict();

exports.pushSubscriptionBodySchema = z
  .object({
    endpoint: z.string().min(8).max(2048),
    keys: z
      .object({
        p256dh: z.string().min(1).max(5000),
        auth: z.string().min(1).max(5000),
      })
      .strict(),
  })
  .strict();

exports.importConfirmBodySchema = z
  .object({
    stagingId: z.string().min(1),
    mapping: z
      .object({
        date: z.string().optional(),
        type: z.string().optional(),
        category: z.string().optional(),
        amount: z.string().optional(),
        note: z.string().optional(),
      })
      .strict(),
  })
  .strict();

exports.sessionIdParamsSchema = z.object({
  id: z.string().min(1),
});
