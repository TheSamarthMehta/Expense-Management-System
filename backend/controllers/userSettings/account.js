const bcrypt = require("bcryptjs");
const mongoose = require("mongoose");
const User = require("../../models/UserModel");
const Expense = require("../../models/ExpenseModel");
const Income = require("../../models/IncomeModel");
const Budget = require("../../models/BudgetModel");
const PushSubscription = require("../../models/PushSubscriptionModel");
const BackupCode = require("../../models/BackupCodeModel");
const UserBackup = require("../../models/UserBackupModel");
const CsvImportStaging = require("../../models/CsvImportStagingModel");
const authService = require("../../services/authService");

exports.changePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.validated.body;
    const user = await User.findById(req.userId).select("+passwordHash +refreshTokens authProviders").exec();
    if (!user) return res.status(404).json({ message: "User not found" });
    const providers = Array.isArray(user.authProviders) ? user.authProviders : [];
    const hasLocal = providers.some((p) => p.provider === "local");
    if (!hasLocal) {
      return res.status(400).json({ message: "Password change is not available for this sign-in method." });
    }
    const ok = await bcrypt.compare(String(currentPassword), user.passwordHash);
    if (!ok) return res.status(401).json({ message: "Incorrect current password" });

    user.passwordHash = await bcrypt.hash(String(newPassword), 12);
    const rawRefresh = req.cookies?.refreshToken;
    const currentHash = rawRefresh ? authService.hashRefreshToken(String(rawRefresh)) : null;
    const tokens = user.refreshTokens || [];
    if (currentHash) {
      user.refreshTokens = tokens.filter((t) => t.tokenHash === currentHash);
    } else {
      user.refreshTokens = [];
    }
    await user.save();
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ message: e.message || "Failed to change password" });
  }
};

exports.deleteTransactionsMonth = async (req, res) => {
  try {
    const { confirmation } = req.validated.body;
    if (confirmation !== "CLEAR MONTH") {
      return res.status(400).json({ message: "Invalid confirmation" });
    }
    const uid = new mongoose.Types.ObjectId(req.userId);
    const start = new Date();
    start.setDate(1);
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setMonth(end.getMonth() + 1);

    const [expDel, incDel] = await Promise.all([
      Expense.deleteMany({ userId: uid, scope: "personal", date: { $gte: start, $lt: end } }),
      Income.deleteMany({ userId: uid, date: { $gte: start, $lt: end } }),
    ]);
    res.json({ deletedCount: expDel.deletedCount + incDel.deletedCount });
  } catch (e) {
    res.status(500).json({ message: e.message || "Failed" });
  }
};

exports.deleteAllTransactions = async (req, res) => {
  try {
    const { confirmation } = req.validated.body;
    if (confirmation !== "DELETE") {
      return res.status(400).json({ message: "Invalid confirmation" });
    }
    const uid = new mongoose.Types.ObjectId(req.userId);
    const [expDel, incDel, budDel] = await Promise.all([
      Expense.deleteMany({ userId: uid, scope: "personal" }),
      Income.deleteMany({ userId: uid }),
      Budget.deleteMany({ userId: uid }),
    ]);
    res.json({ deletedCount: expDel.deletedCount + incDel.deletedCount + budDel.deletedCount });
  } catch (e) {
    res.status(500).json({ message: e.message || "Failed" });
  }
};

exports.deleteAccount = async (req, res) => {
  try {
    const { confirmation } = req.validated.body;
    const user = await User.findById(req.userId).lean();
    if (!user) return res.status(404).json({ message: "User not found" });
    if (String(confirmation) !== String(user.email)) {
      return res.status(400).json({ message: "Confirmation must match your email" });
    }
    const uid = user._id;
    await Promise.all([
      Expense.deleteMany({ userId: uid }),
      Income.deleteMany({ userId: uid }),
      Budget.deleteMany({ userId: uid }),
      PushSubscription.deleteMany({ userId: uid }),
      BackupCode.deleteMany({ userId: uid }),
      UserBackup.deleteMany({ userId: uid }),
      CsvImportStaging.deleteMany({ userId: uid }),
    ]);
    await User.deleteOne({ _id: uid });
    res.status(204).send();
  } catch (e) {
    res.status(500).json({ message: e.message || "Failed" });
  }
};
