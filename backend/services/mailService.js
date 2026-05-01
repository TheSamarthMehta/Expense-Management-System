const fs = require("fs");
const path = require("path");
const nodemailer = require("nodemailer");

/** Cached file contents; `false` means missing or unreadable (use inline fallback). */
let otpHtmlTemplateCache = null;

function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function getMailConfig() {
  const host = process.env.SMTP_HOST || "";
  const port = Number(process.env.SMTP_PORT || 587);
  const user = process.env.SMTP_USER || "";
  const pass = process.env.SMTP_PASS || "";
  const secure = String(process.env.SMTP_SECURE || "false").toLowerCase() === "true";
  const from = process.env.SMTP_FROM || user || "";

  return { host, port, user, pass, secure, from };
}

function canSendEmail() {
  const cfg = getMailConfig();
  return Boolean(cfg.host && cfg.user && cfg.pass && cfg.from);
}

function createTransporter() {
  const cfg = getMailConfig();
  if (!canSendEmail()) {
    return null;
  }
  return nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    auth: {
      user: cfg.user,
      pass: cfg.pass,
    },
  });
}

function loadOtpEmailHtmlTemplate() {
  if (otpHtmlTemplateCache !== null) {
    return otpHtmlTemplateCache;
  }
  const templatePath = path.join(__dirname, "..", "templates", "otp-secure-signin-email.html");
  try {
    otpHtmlTemplateCache = fs.readFileSync(templatePath, "utf8");
  } catch {
    otpHtmlTemplateCache = false;
  }
  return otpHtmlTemplateCache;
}

function escapeHtmlAttributeUrl(value) {
  const raw = String(value || "").trim();
  if (!raw || raw === "#") {
    return "#";
  }
  try {
    const u = new URL(raw);
    if (u.protocol !== "http:" && u.protocol !== "https:" && u.protocol !== "mailto:") {
      return "#";
    }
    return escapeHtml(u.toString());
  } catch {
    return "#";
  }
}

function buildEmailOtpTemplate(payload) {
  const userNamePlain = String(payload.userName || "there")
    .trim()
    .slice(0, 120)
    .replace(/[\r\n\0\x0B]+/g, " ");
  const appNamePlain = String(payload.appName || "Expense Management")
    .trim()
    .slice(0, 120)
    .replace(/[\r\n\0\x0B]+/g, " ");
  const appName = escapeHtml(appNamePlain);
  const userName = escapeHtml(userNamePlain);
  const codeRaw = String(payload.code || "").replace(/\D/g, "").slice(0, 6);
  const code = codeRaw.padStart(6, "0");
  const codeEscaped = escapeHtml(code);
  const expiryMinutes = Number(payload.expiryMinutes || 10);
  const currentYear = new Date().getFullYear();

  const digits = code.split("").map((ch) => escapeHtml(ch));
  while (digits.length < 6) {
    digits.unshift("0");
  }

  const text = `Hi ${userNamePlain}, your ${appNamePlain} verification code is ${code}. This code expires in ${expiryMinutes} minutes.`;

  const fileTemplate = loadOtpEmailHtmlTemplate();
  if (typeof fileTemplate === "string" && fileTemplate.length > 0) {
    const privacyUrl = escapeHtmlAttributeUrl(process.env.PRIVACY_POLICY_URL);
    const unsubscribeUrl = escapeHtmlAttributeUrl(process.env.EMAIL_UNSUBSCRIBE_URL);
    const helpUrl = escapeHtmlAttributeUrl(process.env.HELP_URL);

    const html = fileTemplate
      .replace(/\{\{USER_NAME\}\}/g, userName)
      .replace(/\{\{OTP_D1\}\}/g, digits[0] || "")
      .replace(/\{\{OTP_D2\}\}/g, digits[1] || "")
      .replace(/\{\{OTP_D3\}\}/g, digits[2] || "")
      .replace(/\{\{OTP_D4\}\}/g, digits[3] || "")
      .replace(/\{\{OTP_D5\}\}/g, digits[4] || "")
      .replace(/\{\{OTP_D6\}\}/g, digits[5] || "")
      .replace(/\{\{YEAR\}\}/g, String(currentYear))
      .replace(/\{\{PRIVACY_POLICY_URL\}\}/g, privacyUrl)
      .replace(/\{\{UNSUBSCRIBE_URL\}\}/g, unsubscribeUrl)
      .replace(/\{\{HELP_URL\}\}/g, helpUrl)
      .replace(/\{\{OTP_EXPIRY_MINUTES\}\}/g, String(expiryMinutes));

    return { html, text };
  }

  const html = `
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${appName} Verification Code</title>
  </head>
  <body style="margin:0;padding:0;background:#06070f;font-family:Inter,Segoe UI,Roboto,Arial,sans-serif;color:#f5f7ff;">
    <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background:#06070f;padding:36px 14px;">
      <tr>
        <td align="center">
          <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width:620px;background:linear-gradient(145deg,#0f1325,#0a0f1c);border:1px solid rgba(123,97,255,0.35);border-radius:22px;overflow:hidden;">
            <tr>
              <td style="padding:30px 32px 16px;background:radial-gradient(circle at top right,rgba(111,76,255,0.28),transparent 58%);">
                <p style="margin:0;color:#99a8ff;font-size:12px;letter-spacing:0.14em;text-transform:uppercase;">${appName}</p>
                <h1 style="margin:10px 0 8px;font-size:28px;line-height:1.25;color:#ffffff;">Your secure sign-in code</h1>
                <p style="margin:0;color:#b8c3ff;font-size:14px;line-height:1.6;">Hi ${userName}, use this one-time code to continue signing in.</p>
              </td>
            </tr>
            <tr>
              <td style="padding:8px 32px 6px;">
                <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border:1px solid rgba(117,137,255,0.32);border-radius:16px;background:linear-gradient(145deg,#171f3f,#111833);">
                  <tr>
                    <td align="center" style="padding:18px 12px;">
                      <div style="font-size:33px;letter-spacing:0.34em;font-weight:700;color:#eef1ff;">${codeEscaped}</div>
                      <p style="margin:10px 0 0;color:#a8b4e8;font-size:12px;">Expires in ${expiryMinutes} minutes</p>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td style="padding:16px 32px 30px;">
                <p style="margin:0 0 8px;color:#9aa6db;font-size:13px;line-height:1.6;">For your security, never share this code with anyone. ${appName} support will never ask for it.</p>
                <p style="margin:0;color:#6f7aac;font-size:12px;line-height:1.5;">If you did not attempt to sign in, you can safely ignore this email.</p>
              </td>
            </tr>
            <tr>
              <td style="padding:14px 20px;border-top:1px solid rgba(151,170,255,0.14);text-align:center;color:#7d89bb;font-size:11px;">
                © ${currentYear} ${appName}. All rights reserved.
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return { html, text };
}

async function sendEmail(params) {
  const cfg = getMailConfig();
  const transporter = createTransporter();
  if (!transporter) {
    return { sent: false, mode: "log-only" };
  }

  try {
    await transporter.sendMail({
      from: cfg.from,
      to: params.to,
      subject: params.subject,
      text: params.text,
      html: params.html,
    });
  } catch (error) {
    const e = new Error(
      "Email delivery failed. Check SMTP_HOST/SMTP_USER/SMTP_PASS and provider settings."
    );
    e.statusCode = 502;
    e.cause = error;
    throw e;
  }

  return { sent: true, mode: "smtp" };
}

function resolvePublicAppUrl() {
  const single = String(process.env.CLIENT_URL || "").trim();
  const firstList = String(process.env.CLIENT_URLS || "")
    .split(",")[0]
    ?.trim() || "";
  const base = (single || firstList || "http://localhost:5173").replace(/\/$/, "");
  return base;
}

function buildGroupInviteEmailHtml(payload) {
  const inviterName = escapeHtml(payload.inviterName);
  const inviterEmail = escapeHtml(payload.inviterEmail);
  const groupName = escapeHtml(payload.groupName);
  const acceptUrl = escapeHtmlAttributeUrl(payload.acceptUrl);
  const acceptUrlPlain = String(payload.acceptUrl || "").trim();
  const year = new Date().getFullYear();

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>SpendWise group invitation</title>
  </head>
  <body style="margin:0;padding:0;background:#0d1117;font-family:system-ui,-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#e6edf3;">
    <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background:#0d1117;padding:32px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width:560px;background:#161b22;border:1px solid #30363d;border-radius:12px;overflow:hidden;">
            <tr>
              <td style="padding:28px 28px 8px;">
                <p style="margin:0 0 6px;font-size:11px;letter-spacing:0.12em;text-transform:uppercase;color:#8b949e;">SpendWise</p>
                <h1 style="margin:0 0 12px;font-size:22px;line-height:1.35;color:#f0f6fc;">You've been invited to a group</h1>
                <p style="margin:0;font-size:14px;line-height:1.6;color:#8b949e;">
                  <strong style="color:#e6edf3;">${inviterName}</strong>
                  ${inviterEmail ? ` <span style="color:#6e7681;">(${inviterEmail})</span>` : ""}
                  invited you to join <strong style="color:#2dd4bf;">${groupName}</strong>.
                </p>
              </td>
            </tr>
            <tr>
              <td style="padding:8px 28px 20px;">
                <a href="${acceptUrl}" style="display:inline-block;padding:12px 22px;border-radius:8px;background:linear-gradient(90deg,#2dd4bf,#34d399);color:#0d1117;font-weight:600;font-size:14px;text-decoration:none;">
                  Accept invitation
                </a>
              </td>
            </tr>
            <tr>
              <td style="padding:0 28px 24px;">
                <p style="margin:0 0 8px;font-size:12px;color:#6e7681;">Or copy this link:</p>
                <p style="margin:0;word-break:break-all;font-size:12px;line-height:1.5;color:#58a6ff;">${escapeHtml(
                  acceptUrlPlain
                )}</p>
                <p style="margin:16px 0 0;font-size:12px;line-height:1.5;color:#8b949e;">This invite expires in <strong style="color:#e6edf3;">72 hours</strong>.</p>
              </td>
            </tr>
            <tr>
              <td style="padding:14px 20px;border-top:1px solid #30363d;text-align:center;font-size:11px;color:#6e7681;">
                © ${year} SpendWise
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

async function sendMailWithResendOrSmtp(params) {
  const resendKey = String(process.env.RESEND_API_KEY || "").trim();
  if (resendKey) {
    const from = String(process.env.RESEND_FROM || "SpendWise <onboarding@resend.dev>").trim();
    const resp = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [params.to],
        subject: params.subject,
        html: params.html,
        text: params.text,
      }),
    });
    if (!resp.ok) {
      const body = await resp.text();
      const e = new Error(`Resend email failed (${resp.status}): ${body}`);
      e.statusCode = 502;
      throw e;
    }
    return { sent: true, mode: "resend" };
  }

  if (!canSendEmail()) {
    return { sent: false, mode: "none" };
  }

  return sendEmail(params);
}

async function sendGroupInviteEmail({ to, inviterName, inviterEmail, groupName, token }) {
  const base = resolvePublicAppUrl();
  const acceptUrl = `${base}/invitations/accept?token=${encodeURIComponent(token)}`;
  const text = `You've been invited to join "${groupName}" on SpendWise by ${inviterName}${
    inviterEmail ? ` (${inviterEmail})` : ""
  }.\n\nAccept (expires in 72 hours):\n${acceptUrl}\n`;
  const html = buildGroupInviteEmailHtml({
    inviterName: inviterName || "Someone",
    inviterEmail: inviterEmail || "",
    groupName: groupName || "Group",
    acceptUrl,
  });
  return sendMailWithResendOrSmtp({
    to,
    subject: "You've been invited to join a group on SpendWise",
    html,
    text,
  });
}

module.exports = {
  buildEmailOtpTemplate,
  sendEmail,
  canSendEmail,
  sendGroupInviteEmail,
};
