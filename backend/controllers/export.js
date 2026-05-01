const mongoose = require("mongoose");
const ExpenseSchema = require("../models/ExpenseModel");
const IncomeSchema = require("../models/IncomeModel");
const { buildDateRange, buildTextFilter, mergeFilters } = require("../utils/listQuery");
const { respondHttpError } = require("../utils/errorResponder");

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

exports.exportTransactions = async (req, res) => {
  try {
    const uid = new mongoose.Types.ObjectId(req.userId);
    const type = String(req.query.type || "all").toLowerCase();
    const dr = buildDateRange(req.query);
    const text = buildTextFilter(req.query);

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

    const pushExpense = (doc) => {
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
    };

    const pushIncome = (doc) => {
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
    };

    if (type === "all" || type === "income") {
      const base = { userId: uid };
      const filter = mergeFilters(base, dr, req.query.category || null, text);
      const incomes = await IncomeSchema.find(filter).sort({ date: -1 }).lean();
      incomes.forEach((d) => pushIncome(d));
    }

    if (type === "all" || type === "expense") {
      const base = { userId: uid, scope: "personal" };
      const filter = mergeFilters(base, dr, req.query.category || null, text);
      const expenses = await ExpenseSchema.find(filter).sort({ date: -1 }).lean();
      expenses.forEach((d) => pushExpense(d));
    }

    if (type === "all") {
      rows.sort((a, b) => new Date(b[4]) - new Date(a[4]));
    }

    const csv = rowsToCsv(headers, rows);
    const filename = `transactions_${new Date().toISOString().slice(0, 10)}.csv`;

    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    res.status(200).send("\uFEFF" + csv);
  } catch (error) {
    return respondHttpError(res, req, error);
  }
};
