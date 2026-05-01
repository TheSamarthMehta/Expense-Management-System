const XLSX = require("xlsx");
const PDFDocument = require("pdfkit");
const Expense = require("../models/Expense");

async function listForUser(userId, filters) {
  const q = { userId, groupId: null };
  if (filters.dateFrom) q.date = { ...q.date, $gte: new Date(filters.dateFrom) };
  if (filters.dateTo) q.date = { ...q.date, $lte: new Date(filters.dateTo) };
  if (filters.type) q.type = filters.type;
  return Expense.find(q).sort({ date: -1 }).limit(5000).lean();
}

async function buildExcelBuffer(userId, filters) {
  const rows = await listForUser(userId, filters);
  const sheetRows = rows.map((r) => ({
    Date: r.date,
    Title: r.title,
    Amount: r.amount,
    Type: r.type,
    Category: r.category,
    Payment: r.paymentMethod,
  }));
  const ws = XLSX.utils.json_to_sheet(sheetRows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Transactions");
  const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
  return buf;
}

async function buildPdfBuffer(userId, filters) {
  const rows = await listForUser(userId, filters);
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 50 });
    /** @type {Buffer[]} */
    const chunks = [];
    doc.on("data", (c) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    doc.fontSize(18).text("Expense report", { align: "center" });
    doc.moveDown();
    doc.fontSize(10).text(`User: ${userId}`);
    doc.moveDown();
    rows.slice(0, 200).forEach((r) => {
      doc.text(`${r.date?.toISOString?.().slice(0, 10)}  ${r.title}  ${r.amount} ${r.type}`);
    });
    doc.end();
  });
}

module.exports = {
  buildExcelBuffer,
  buildPdfBuffer,
  listForUser,
};
