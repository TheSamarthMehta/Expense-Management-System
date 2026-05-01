const crypto = require("crypto");
const EmailOtp = require("../models/EmailOtpModel");
const { buildEmailOtpTemplate, canSendEmail, sendEmail } = require("./mailService");

const OTP_TTL_MINUTES = 10;
const OTP_LENGTH = 6;

function normalizeEmail(email) {
  return String(email || "").toLowerCase().trim();
}

function hashCode(code) {
  return crypto.createHash("sha256").update(String(code), "utf8").digest("hex");
}

function generateCode() {
  const random = crypto.randomInt(0, 10 ** OTP_LENGTH);
  return String(random).padStart(OTP_LENGTH, "0");
}

function maskedEmail(email) {
  const value = normalizeEmail(email);
  const [name, domain] = value.split("@");
  if (!name || !domain) {
    return value;
  }
  const first = name.slice(0, 2);
  const hidden = "*".repeat(Math.max(1, name.length - 2));
  return `${first}${hidden}@${domain}`;
}

async function sendSigninOtp(input, meta) {
  const email = normalizeEmail(input.email);
  const displayName = String(input.name || "there").trim().slice(0, 80);
  const appName = String(process.env.APP_NAME || "Expense Management").trim();

  const code = generateCode();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + OTP_TTL_MINUTES * 60 * 1000);
  const codeHash = hashCode(code);

  await EmailOtp.updateMany(
    {
      email,
      purpose: "signin_gate",
      consumedAt: null,
      expiresAt: { $gt: now },
    },
    { $set: { consumedAt: now } }
  );

  await EmailOtp.create({
    email,
    purpose: "signin_gate",
    codeHash,
    expiresAt,
    consumedAt: null,
    attempts: 0,
    maxAttempts: 5,
    ip: meta.ip || "",
    userAgent: meta.userAgent || "",
  });

  const subject = `${appName} verification code: ${code}`;
  const template = buildEmailOtpTemplate({
    appName,
    userName: displayName || "there",
    code,
    expiryMinutes: OTP_TTL_MINUTES,
  });

  let mailResult;
  try {
    mailResult = await sendEmail({
      to: email,
      subject,
      html: template.html,
      text: template.text,
    });
  } catch (mailError) {
    if (process.env.NODE_ENV !== "production") {
      console.error("[email-otp] smtp failure:", mailError);
      mailResult = { sent: false, mode: "log-only" };
    } else {
      throw mailError;
    }
  }

  if (!mailResult.sent && process.env.NODE_ENV !== "production") {
    console.log(`[dev-email-otp] ${email} => ${code}`);
  }

  return {
    message: `Verification code sent to ${maskedEmail(email)}`,
    expiresInSeconds: OTP_TTL_MINUTES * 60,
    email,
    emailMasked: maskedEmail(email),
    deliveryMode: mailResult.mode,
    // Non-production fallback keeps development unblocked when SMTP is not configured.
    previewCode: !mailResult.sent && process.env.NODE_ENV !== "production" ? code : undefined,
    smtpConfigured: canSendEmail(),
  };
}

async function verifySigninOtp(input) {
  const email = normalizeEmail(input.email);
  const otp = String(input.code || "").trim();
  const now = new Date();
  const codeHash = hashCode(otp);

  const record = await EmailOtp.findOne({
    email,
    purpose: "signin_gate",
    consumedAt: null,
    expiresAt: { $gt: now },
  })
    .sort({ createdAt: -1 })
    .select("+codeHash")
    .exec();

  if (!record) {
    const err = new Error("Code expired or not found. Please request a new code.");
    err.statusCode = 400;
    throw err;
  }

  if (record.attempts >= record.maxAttempts) {
    record.consumedAt = now;
    await record.save();
    const err = new Error("Too many invalid attempts. Please request a new code.");
    err.statusCode = 429;
    throw err;
  }

  const given = Buffer.from(codeHash, "hex");
  const expected = Buffer.from(record.codeHash, "hex");
  const valid =
    given.length === expected.length && crypto.timingSafeEqual(given, expected);

  if (!valid) {
    record.attempts += 1;
    await record.save();
    const err = new Error("Invalid verification code.");
    err.statusCode = 400;
    throw err;
  }

  record.consumedAt = now;
  await record.save();

  return {
    ok: true,
    message: "Email code verified successfully.",
    email,
  };
}

module.exports = {
  sendSigninOtp,
  verifySigninOtp,
};
