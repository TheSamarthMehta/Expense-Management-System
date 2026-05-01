const mongoose = require("mongoose");
const User = require("../../models/UserModel");
const Expense = require("../../models/ExpenseModel");
const Income = require("../../models/IncomeModel");

function defaults() {
  return {
    notifications: {
      budgetAlerts: true,
      weeklyDigest: false,
      monthlyReport: true,
      largeExpenseAlert: true,
      largeExpenseThreshold: 5000,
      pushEnabled: false,
    },
    appearance: {
      theme: "system",
      accentColor: "indigo",
      compactMode: false,
      showCentsInAmounts: false,
      defaultLandingPage: "/dashboard",
    },
    security: {
      sessionTimeoutMinutes: 30,
      loginNotifications: true,
    },
    data: {
      autoBackup: false,
      backupFrequency: "weekly",
      lastBackupAt: null,
    },
  };
}

function toPlain(user) {
  if (user && typeof user.toObject === "function") return user.toObject();
  return user || {};
}

function mergeSettings(user) {
  const d = defaults();
  const u = toPlain(user);
  const s = u.settings || {};
  return {
    notifications: { ...d.notifications, ...(s.notifications || {}) },
    appearance: { ...d.appearance, ...(s.appearance || {}) },
    security: { ...d.security, ...(s.security || {}) },
    data: { ...d.data, ...(s.data || {}) },
  };
}

exports.getNotifications = async (req, res) => {
  try {
    const user = await User.findById(req.userId).lean();
    if (!user) return res.status(404).json({ message: "User not found" });
    const n = mergeSettings(user).notifications;
    const PushSubscription = require("../../models/PushSubscriptionModel");
    const sub = await PushSubscription.findOne({ userId: user._id }).lean();
    res.json({
      ...n,
      pushEndpoint: sub?.endpoint || null,
    });
  } catch (e) {
    res.status(500).json({ message: e.message || "Error" });
  }
};

exports.patchNotifications = async (req, res) => {
  try {
    const b = req.validated.body;
    const user = await User.findById(req.userId);
    if (!user) return res.status(404).json({ message: "User not found" });
    const cur = mergeSettings(user);
    user.settings = user.settings || {};
    user.settings.notifications = { ...cur.notifications, ...b };
    await user.save();
    const PushSubscription = require("../../models/PushSubscriptionModel");
    const sub = await PushSubscription.findOne({ userId: user._id }).lean();
    res.json({
      ...mergeSettings(user).notifications,
      pushEndpoint: sub?.endpoint || null,
    });
  } catch (e) {
    res.status(500).json({ message: e.message || "Error" });
  }
};

exports.getAppearance = async (req, res) => {
  try {
    const user = await User.findById(req.userId).lean();
    if (!user) return res.status(404).json({ message: "User not found" });
    res.json(mergeSettings(user).appearance);
  } catch (e) {
    res.status(500).json({ message: e.message || "Error" });
  }
};

exports.patchAppearance = async (req, res) => {
  try {
    const b = req.validated.body;
    const user = await User.findById(req.userId);
    if (!user) return res.status(404).json({ message: "User not found" });
    const cur = mergeSettings(user);
    user.settings = user.settings || {};
    user.settings.appearance = { ...cur.appearance, ...b };
    await user.save();
    res.json(mergeSettings(user).appearance);
  } catch (e) {
    res.status(500).json({ message: e.message || "Error" });
  }
};

exports.getSecurity = async (req, res) => {
  try {
    const user = await User.findById(req.userId).select("settings.security isTwoFactorEnabled").lean();
    if (!user) return res.status(404).json({ message: "User not found" });
    const sec = mergeSettings(user).security;
    res.json({
      sessionTimeoutMinutes: sec.sessionTimeoutMinutes,
      loginNotifications: sec.loginNotifications,
      twoFactorEnabled: !!user.isTwoFactorEnabled,
    });
  } catch (e) {
    res.status(500).json({ message: e.message || "Error" });
  }
};

exports.patchSecurity = async (req, res) => {
  try {
    const b = req.validated.body;
    const user = await User.findById(req.userId);
    if (!user) return res.status(404).json({ message: "User not found" });
    const cur = mergeSettings(user);
    user.settings = user.settings || {};
    user.settings.security = { ...cur.security, ...b };
    await user.save();
    res.json({
      ...mergeSettings(user).security,
      twoFactorEnabled: !!user.isTwoFactorEnabled,
    });
  } catch (e) {
    res.status(500).json({ message: e.message || "Error" });
  }
};

exports.getDataSettings = async (req, res) => {
  try {
    const user = await User.findById(req.userId).lean();
    if (!user) return res.status(404).json({ message: "User not found" });
    const d = mergeSettings(user).data;
    res.json({
      autoBackup: d.autoBackup,
      backupFrequency: d.backupFrequency,
      lastBackupAt: d.lastBackupAt ? new Date(d.lastBackupAt).toISOString() : null,
    });
  } catch (e) {
    res.status(500).json({ message: e.message || "Error" });
  }
};

exports.patchDataSettings = async (req, res) => {
  try {
    const b = req.validated.body;
    const user = await User.findById(req.userId);
    if (!user) return res.status(404).json({ message: "User not found" });
    const cur = mergeSettings(user);
    user.settings = user.settings || {};
    user.settings.data = { ...cur.data, ...b };
    await user.save();
    const d = mergeSettings(user).data;
    res.json({
      autoBackup: d.autoBackup,
      backupFrequency: d.backupFrequency,
      lastBackupAt: d.lastBackupAt ? new Date(d.lastBackupAt).toISOString() : null,
    });
  } catch (e) {
    res.status(500).json({ message: e.message || "Error" });
  }
};

exports.getStorage = async (req, res) => {
  try {
    const uid = new mongoose.Types.ObjectId(req.userId);
    const [expCount, incCount] = await Promise.all([
      Expense.countDocuments({ userId: uid, scope: "personal" }),
      Income.countDocuments({ userId: uid }),
    ]);
    const expenses = await Expense.find({ userId: uid, scope: "personal" })
      .select("title description category amount")
      .lean();
    const incomes = await Income.find({ userId: uid }).select("title description category amount").lean();
    let est = 0;
    for (const d of [...expenses, ...incomes]) {
      est += (d.title?.length || 0) + (d.description?.length || 0) + 64;
    }
    const attachmentsCount = 0;
    const attachmentsBytes = 0;
    res.json({
      transactions: { count: expCount + incCount, estimatedBytes: est },
      attachments: { count: attachmentsCount, totalBytes: attachmentsBytes },
      totalBytes: est + attachmentsBytes,
    });
  } catch (e) {
    res.status(500).json({ message: e.message || "Error" });
  }
};
