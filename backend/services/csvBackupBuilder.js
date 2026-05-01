const mongoose = require("mongoose");
const Expense = require("../models/ExpenseModel");
const Income = require("../models/IncomeModel");

function csvEscape(val) {
  const s = val == null ? "" : String(val);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function rowsToCsv(headers, rows) {
  const lines = [headers.map(csvEscape).join(",")];
  for (const row of rows) {
    lines.push(row.map(csvEscape).join(","));
  }
  return lines.join("\r\n");
}

/**
 * @param {string|mongoose.Types.ObjectId} userId
 */
async function buildUserTransactionsCsv(userId) {
  const uid = typeof userId === "string" ? new mongoose.Types.ObjectId(userId) : userId;
  const headers = [
    "type",
    "title",
    "amount",
    "category",
    "date",
    "description",
    "paymentApp",
    "externalRef",
    "createdAt",
  ];
  const rows = [];
  const expenses = await Expense.find({ userId: uid, scope: "personal" }).sort({ date: -1 }).lean();
  const incomes = await Income.find({ userId: uid }).sort({ date: -1 }).lean();
  for (const doc of expenses) {
    rows.push([
      "expense",
      doc.title,
      doc.amount,
      doc.category,
      doc.date ? new Date(doc.date).toISOString() : "",
      doc.description || "",
      doc.paymentApp || "",
      doc.externalRef || "",
      doc.createdAt ? new Date(doc.createdAt).toISOString() : "",
    ]);
  }
  for (const doc of incomes) {
    rows.push([
      "income",
      doc.title,
      doc.amount,
      doc.category,
      doc.date ? new Date(doc.date).toISOString() : "",
      doc.description || "",
      "",
      "",
      doc.createdAt ? new Date(doc.createdAt).toISOString() : "",
    ]);
  }
  rows.sort((a, b) => new Date(b[4]) - new Date(a[4]));
  const csv = rowsToCsv(headers, rows);
  return { csv, transactionCount: rows.length };
}

module.exports = { buildUserTransactionsCsv, csvEscape, rowsToCsv };
