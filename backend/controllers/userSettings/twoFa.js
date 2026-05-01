const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const { authenticator } = require("otplib");
const QRCode = require("qrcode");
const User = require("../../models/UserModel");
const BackupCode = require("../../models/BackupCodeModel");

exports.post2faSetup = async (req, res) => {
  try {
    const secret = authenticator.generateSecret();
    const otpauth = authenticator.keyuri(String(req.userEmail || "user"), "SpendWise", secret);
    const qrCodeUrl = await QRCode.toDataURL(otpauth);
    await User.updateOne({ _id: req.userId }, { $set: { twoFactorPendingSecret: secret } });
    res.json({ secret, qrCodeUrl, backupCodes: [] });
  } catch (e) {
    res.status(500).json({ message: e.message || "2FA setup failed" });
  }
};

exports.post2faVerify = async (req, res) => {
  try {
    const { code } = req.validated.body;
    const user = await User.findById(req.userId).select("+twoFactorPendingSecret +twoFactorSecret").exec();
    if (!user) return res.status(404).json({ message: "User not found" });
    if (!user.twoFactorPendingSecret) {
      return res.status(400).json({ message: "Run 2FA setup first", success: false });
    }
    const ok = authenticator.verify({ token: String(code).trim(), secret: user.twoFactorPendingSecret });
    if (!ok) return res.status(400).json({ message: "Invalid code", success: false });

    user.twoFactorSecret = user.twoFactorPendingSecret;
    user.twoFactorPendingSecret = "";
    user.isTwoFactorEnabled = true;

    await BackupCode.deleteMany({ userId: user._id });
    const plainCodes = Array.from({ length: 8 }, () =>
      crypto.randomBytes(5).toString("hex").toUpperCase()
    );
    for (const c of plainCodes) {
      await BackupCode.create({
        userId: user._id,
        codeHash: await bcrypt.hash(c, 10),
      });
    }
    await user.save();
    res.json({ success: true, backupCodes: plainCodes });
  } catch (e) {
    res.status(500).json({ message: e.message || "Verify failed" });
  }
};

exports.post2faDisable = async (req, res) => {
  try {
    const { code } = req.validated.body;
    const user = await User.findById(req.userId).select("+twoFactorSecret").exec();
    if (!user) return res.status(404).json({ message: "User not found" });
    if (!user.isTwoFactorEnabled) return res.status(400).json({ message: "2FA not enabled", success: false });

    const token = String(code || "").trim();
    let valid = authenticator.verify({ token, secret: user.twoFactorSecret || "" });
    if (!valid) {
      const codes = await BackupCode.find({ userId: user._id, used: false });
      for (const row of codes) {
        if (await bcrypt.compare(token, row.codeHash)) {
          valid = true;
          row.used = true;
          row.usedAt = new Date();
          await row.save();
          break;
        }
      }
    }
    if (!valid) return res.status(400).json({ message: "Invalid code", success: false });

    user.twoFactorSecret = "";
    user.twoFactorPendingSecret = "";
    user.isTwoFactorEnabled = false;
    await user.save();
    await BackupCode.deleteMany({ userId: user._id });
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ message: e.message || "Disable failed" });
  }
};
