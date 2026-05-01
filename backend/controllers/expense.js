const mongoose = require("mongoose");
const ExpenseSchema = require("../models/ExpenseModel");
const GroupSchema = require("../models/GroupModel");
const { resolveMemberUserId } = require("../utils/memberUserId");
const { parsePositiveAmount } = require("../utils/validation");
const { respondHttpError, logDeveloperError } = require("../utils/errorResponder");
const {
  parsePagination,
  parseSort,
  buildDateRange,
  buildTextFilter,
  mergeFilters,
} = require("../utils/listQuery");

const PAYMENT_APPS = ExpenseSchema.PAYMENT_APPS || [
  "manual",
  "google_pay",
  "bhim",
  "phonepe",
  "paytm",
  "amazon_pay",
  "other",
];

function normalizePaymentApp(v) {
  const s = String(v || "manual").toLowerCase();
  return PAYMENT_APPS.includes(s) ? s : "other";
}

function isGroupMember(group, userId) {
  const uid = String(userId);
  return group.members.some((m) => resolveMemberUserId(m) === uid);
}

exports.addExpense = async (req, res) => {
  const {
    title,
    amount,
    category,
    description,
    date,
    paymentApp,
    externalRef,
    groupId,
  } = req.body;

  try {
    if (!title || !category || !description || !date) {
      return res.status(400).json({ message: "All fields are required!" });
    }
    const num = parsePositiveAmount(amount);
    if (num == null) {
      return res.status(400).json({ message: "Amount must be a positive number!" });
    }

    let scope = "personal";
    let gid = null;
    if (groupId) {
      const g = await GroupSchema.findById(groupId);
      if (!g) return res.status(404).json({ message: "Group not found" });
      if (!isGroupMember(g, req.userId)) {
        return res.status(403).json({ message: "You are not a member of this group" });
      }
      scope = "group";
      gid = g._id;
    }

    const doc = await ExpenseSchema.create({
      userId: req.userId,
      title,
      amount: num,
      category,
      description,
      date,
      scope,
      groupId: gid,
      paymentApp: normalizePaymentApp(paymentApp),
      externalRef: externalRef != null ? String(externalRef).slice(0, 120).trim() : "",
    });
    res.status(200).json({ message: "Expense Added", id: doc._id, expense: doc });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        message: "Duplicate payment reference for this app — already logged (you can edit or delete the existing entry).",
      });
    }
    return respondHttpError(res, req, error);
  }
};

/**
 * Bulk add from mobile after user approves (e.g. parsed SMS / share from Google Pay, BHIM).
 * Each item: same as addExpense; skips duplicates when externalRef matches.
 */
exports.importPaymentExpenses = async (req, res) => {
  try {
    const { items } = req.body;
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ message: "items array is required" });
    }
    if (items.length > 200) {
      return res.status(400).json({ message: "Maximum 200 items per request" });
    }

    const created = [];
    const skipped = [];
    const errors = [];

    for (let i = 0; i < items.length; i++) {
      const row = items[i];
      try {
        const {
          title,
          amount,
          category,
          description,
          date,
          paymentApp,
          externalRef,
          groupId,
        } = row;
        if (!title || !category || !description || !date) {
          errors.push({ index: i, message: "missing required fields" });
          continue;
        }
        const num = parsePositiveAmount(amount);
        if (num == null) {
          errors.push({ index: i, message: "invalid amount" });
          continue;
        }

        let scope = "personal";
        let gid = null;
        if (groupId) {
          const g = await GroupSchema.findById(groupId);
          if (!g || !isGroupMember(g, req.userId)) {
            errors.push({ index: i, message: "invalid group" });
            continue;
          }
          scope = "group";
          gid = g._id;
        }

        const ext = externalRef != null ? String(externalRef).slice(0, 120).trim() : "";
        if (ext) {
          const dup = await ExpenseSchema.findOne({
            userId: req.userId,
            paymentApp: normalizePaymentApp(paymentApp),
            externalRef: ext,
          }).lean();
          if (dup) {
            skipped.push({ index: i, reason: "duplicate_externalRef", id: dup._id });
            continue;
          }
        }

        const doc = await ExpenseSchema.create({
          userId: req.userId,
          title,
          amount: num,
          category,
          description,
          date,
          scope,
          groupId: gid,
          paymentApp: normalizePaymentApp(paymentApp),
          externalRef: ext,
        });
        created.push(doc);
      } catch (e) {
        if (e.code === 11000) {
          skipped.push({ index: i, reason: "duplicate_key" });
        } else {
          logDeveloperError(e, req, { importRowIndex: i });
          errors.push({ index: i, message: "This row could not be imported." });
        }
      }
    }

    res.status(200).json({
      message: "Import finished",
      createdCount: created.length,
      skippedCount: skipped.length,
      errorCount: errors.length,
      created,
      skipped,
      errors,
    });
  } catch (error) {
    return respondHttpError(res, req, error);
  }
};

exports.getExpense = async (req, res) => {
  try {
    const { usePaging, page, limit, skip } = parsePagination(req.query);
    const sort = parseSort(req.query, "createdAt");
    const dr = buildDateRange(req.query);
    const cat = req.query.category ? String(req.query.category).trim() : null;
    const text = buildTextFilter(req.query);

    const base = {
      userId: new mongoose.Types.ObjectId(req.userId),
      scope: "personal",
    };
    const filter = mergeFilters(base, dr, cat, text);

    if (!usePaging) {
      const items = await ExpenseSchema.find(filter).sort(sort).lean();
      return res.status(200).json(items);
    }

    const [items, total] = await Promise.all([
      ExpenseSchema.find(filter).sort(sort).skip(skip).limit(limit).lean(),
      ExpenseSchema.countDocuments(filter),
    ]);

    res.status(200).json({
      data: items,
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit) || 1,
      },
    });
  } catch (error) {
    return respondHttpError(res, req, error);
  }
};

exports.updateExpense = async (req, res) => {
  try {
    const { id } = req.params;
    const {
      title,
      amount,
      category,
      description,
      date,
      paymentApp,
      externalRef,
    } = req.body;
    const updates = {};
    if (title !== undefined) updates.title = title;
    if (category !== undefined) updates.category = category;
    if (description !== undefined) updates.description = description;
    if (date !== undefined) updates.date = date;
    if (amount !== undefined) {
      const num = parsePositiveAmount(amount);
      if (num == null) {
        return res.status(400).json({ message: "Amount must be a positive number!" });
      }
      updates.amount = num;
    }
    if (paymentApp !== undefined) updates.paymentApp = normalizePaymentApp(paymentApp);
    if (externalRef !== undefined) {
      updates.externalRef = String(externalRef).slice(0, 120).trim();
    }

    const doc = await ExpenseSchema.findOneAndUpdate(
      { _id: id, userId: req.userId },
      updates,
      { new: true, runValidators: true }
    );
    if (!doc) return res.status(404).json({ message: "Expense not found" });
    res.status(200).json(doc);
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ message: "Duplicate external reference for this payment app" });
    }
    return respondHttpError(res, req, error);
  }
};

exports.deleteExpense = async (req, res) => {
  const { id } = req.params;
  try {
    const doc = await ExpenseSchema.findOneAndDelete({ _id: id, userId: req.userId });
    if (!doc) return res.status(404).json({ message: "Expense not found" });
    res.status(200).json({ message: "Expense Deleted" });
  } catch (err) {
    return respondHttpError(res, req, err);
  }
};
