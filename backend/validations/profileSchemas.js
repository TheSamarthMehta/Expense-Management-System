const { z } = require("zod");

/** Base64 data URLs from legacy clients; prefer HTTPS avatar URLs (≤2048). */
const AVATAR_MAX_LEN = 120_000;

exports.patchMeSchema = z
  .object({
    name: z.string().trim().min(2).max(50).optional(),
    currency: z.string().trim().min(2).max(8).optional(),
    timezone: z.string().trim().min(1).max(64).optional(),
    language: z.string().trim().min(1).max(16).optional(),
    avatar: z
      .union([z.string().url().max(2048), z.string().max(AVATAR_MAX_LEN), z.literal("")])
      .optional(),
    isProfileComplete: z.literal(true).optional(),
  })
  .strict()
  .refine((d) => Object.keys(d).length > 0, { message: "At least one field is required" });

exports.createGroupSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    description: z.string().trim().max(500).optional(),
  })
  .strict();
