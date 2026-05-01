const mongoose = require("mongoose");
const multer = require("multer");
const CsvImportStaging = require("../../models/CsvImportStagingModel");
const Expense = require("../../models/ExpenseModel");
const Income = require("../../models/IncomeModel");

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 1024 * 1024 },
  fileFilter(_req, file, cb) {
    const ok = file.mimetype === "text/csv" || file.originalname?.toLowerCase().endsWith(".csv");
    cb(ok ? null : new Error("CSV file required"), ok);
  },
});

exports.importCsvMiddleware = upload.single("csv");

function parseCsvLine(line) {
  const out = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') {
      if (q && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        q = !q;
      }
    } else if (c === "," && !q) {
      out.push(cur.trim());
      cur = "";
    } else {
      cur += c;
    }
  }
  out.push(cur.trim());
  return out;
}

function parseCsv(text) {
  const lines = String(text || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length);
  if (!lines.length) return { headers: [], rows: [] };
  const headers = parseCsvLine(lines[0]);
  const rows = lines.slice(1).map(parseCsvLine);
  return { headers, rows };
}

function rowToObject(headers, row) {
  const o = {};
  headers.forEach((h, i) => {
    o[h] = row[i] ?? "";
  });
  return o;
}

exports.postImportPreview = async (req, res) => {
  try {
    if (!req.file?.buffer) return res.status(400).json({ message: "csv file required" });
    const text = req.file.buffer.toString("utf8");
    const { headers, rows } = parseCsv(text);
    if (!headers.length) return res.status(400).json({ message: "Empty CSV" });

    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const doc = await CsvImportStaging.create({
      userId: req.userId,
      headers,
      rows: rows.slice(0, 5000),
      expiresAt,
    });

    const previewRows = rows.slice(0, 5).map((r) => rowToObject(headers, r));
    const preview = previewRows.map((o) => ({
      date: o.date || o.Date || "",
      type: (o.type || o.Type || "expense").toLowerCase(),
      category: o.category || o.Category || "other",
      amount: Number(o.amount || o.Amount || 0) || 0,
      note: o.note || o.Note || o.title || o.Title || "",
    }));

    const errors = [];
    let skipped = 0;
    res.json({
      stagingId: String(doc._id),
      imported: 0,
      skipped,
      errors,
      preview,
    });
  } catch (e) {
    res.status(500).json({ message: e.message || "Import parse failed" });
  }
};

exports.postImportConfirm = async (req, res) => {
  try {
    const { stagingId, mapping } = req.validated.body;
    const doc = await CsvImportStaging.findOne({ _id: stagingId, userId: req.userId });
    if (!doc || doc.expiresAt < new Date()) {
      return res.status(400).json({ message: "Invalid or expired import session" });
    }
    const headers = doc.headers || [];
    const rows = doc.rows || [];
    const m = mapping || {};
    const pick = (obj, field, fallbacks = []) => {
      const headerName = m[field];
      if (headerName && obj[headerName] !== undefined && obj[headerName] !== "") {
        return obj[headerName];
      }
      for (const f of fallbacks) {
        if (obj[f] !== undefined && obj[f] !== "") return obj[f];
      }
      return "";
    };

    let imported = 0;
    const errors = [];
    const uid = new mongoose.Types.ObjectId(req.userId);

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const obj = rowToObject(headers, row);
      try {
        const dateStr = pick(obj, "date", ["date", "Date"]);
        const type = String(pick(obj, "type", ["type", "Type"]) || "expense").toLowerCase();
        const category = String(pick(obj, "category", ["category", "Category"]) || "other").slice(0, 50);
        const amount = Number(pick(obj, "amount", ["amount", "Amount"]));
        const note = String(
          pick(obj, "note", ["note", "Note", "title", "Title", "description", "Description"]) || "Imported"
        ).slice(0, 200);
        if (!dateStr || !Number.isFinite(amount) || amount <= 0) {
          errors.push({ row: i + 2, reason: "Invalid date or amount" });
          continue;
        }
        const date = new Date(dateStr);
        if (Number.isNaN(date.getTime())) {
          errors.push({ row: i + 2, reason: "Invalid date" });
          continue;
        }
        if (type === "income") {
          await Income.create({
            userId: uid,
            title: note.slice(0, 100),
            amount,
            category,
            date,
            description: note,
          });
        } else {
          await Expense.create({
            userId: uid,
            title: note.slice(0, 100),
            amount,
            category,
            date,
            description: note,
            scope: "personal",
          });
        }
        imported++;
      } catch (err) {
        errors.push({ row: i + 2, reason: err.message || "Row error" });
      }
    }

    await CsvImportStaging.deleteOne({ _id: doc._id });
    res.json({ imported, skipped: rows.length - imported - errors.length, errors });
  } catch (e) {
    res.status(500).json({ message: e.message || "Import failed" });
  }
};
