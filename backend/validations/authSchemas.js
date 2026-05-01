const { z } = require("zod");

const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .regex(/[A-Z]/, "Password must contain an uppercase letter")
  .regex(/[0-9]/, "Password must contain a number")
  .regex(/[^A-Za-z0-9]/, "Password must contain a special character");

exports.registerBodySchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(80),
  email: z.string().trim().email("Invalid email"),
  password: passwordSchema,
});

exports.loginBodySchema = z.object({
  email: z.string().trim().email("Invalid email"),
  password: z.string().min(1, "Password is required"),
});

exports.sendEmailOtpBodySchema = z.object({
  email: z.string().trim().email("Invalid email"),
  name: z.string().trim().min(1).max(80).optional(),
});

exports.verifyEmailOtpBodySchema = z.object({
  email: z.string().trim().email("Invalid email"),
  code: z.string().trim().regex(/^\d{6}$/, "Code must be 6 digits"),
});

exports.firebaseSessionBodySchema = z.object({
  idToken: z.string().min(20, "Invalid token"),
  email: z.string().trim().email("Invalid email").optional(),
});

exports.emptyBodySchema = z.object({}).strict();
