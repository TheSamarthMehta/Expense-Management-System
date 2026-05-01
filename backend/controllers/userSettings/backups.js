const fs = require("fs").promises;
const path = require("path");
const crypto = require("crypto");
const User = require("../../models/UserModel");
const UserBackup = require("../../models/UserBackupModel");
const { buildUserTransactionsCsv } = require("../../services/csvBackupBuilder");

const UPLOAD_ROOT = path.join(__dirname, "../../uploads/backups");

async function ensureDir() {
  await fs.mkdir(UPLOAD_ROOT, { recursive: true });
}

exports.listBackups = async (req, res) => {
  try {
    const list = await UserBackup.find({ userId: req.userId })
      .sort({ createdAt: -1 })
      .limit(5)
      .lean();
    res.json({
      backups: list.map((b) => ({
        id: String(b._id),
        createdAt: b.createdAt.toISOString(),
        sizeBytes: b.sizeBytes,
        downloadUrl: `/api/v1/auth/me/backups/${b._id}/download`,
        transactionCount: b.transactionCount,
      })),
    });
  } catch (e) {
    res.status(500).json({ message: e.message || "Error" });
  }
};

exports.createBackupNow = async (req, res) => {
  try {
    await ensureDir();
    const { csv, transactionCount } = await buildUserTransactionsCsv(req.userId);
    const buf = Buffer.from("\uFEFF" + csv, "utf8");
    const id = crypto.randomBytes(12).toString("hex");
    const fileName = `${req.userId}-${id}.csv`;
    const storagePath = path.join(UPLOAD_ROOT, fileName);
    await fs.writeFile(storagePath, buf);

    const doc = await UserBackup.create({
      userId: req.userId,
      storagePath: fileName,
      sizeBytes: buf.length,
      transactionCount,
    });

    await User.updateOne(
      { _id: req.userId },
      { $set: { "settings.data.lastBackupAt": new Date() } }
    );

    res.json({
      downloadUrl: `/api/v1/auth/me/backups/${doc._id}/download`,
      id: String(doc._id),
    });
  } catch (e) {
    res.status(500).json({ message: e.message || "Backup failed" });
  }
};

exports.downloadBackup = async (req, res) => {
  try {
    const b = await UserBackup.findOne({ _id: req.params.id, userId: req.userId }).lean();
    if (!b) return res.status(404).json({ message: "Backup not found" });
    const full = path.join(UPLOAD_ROOT, path.basename(b.storagePath));
    const data = await fs.readFile(full);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="backup-${b._id}.csv"`);
    res.send(data);
  } catch (e) {
    res.status(500).json({ message: e.message || "Error" });
  }
};
