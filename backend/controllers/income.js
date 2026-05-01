const mongoose = require("mongoose");
const IncomeSchema = require("../models/IncomeModel");
const { parsePositiveAmount } = require("../utils/validation");
const { respondHttpError } = require("../utils/errorResponder");
const {
  parsePagination,
  parseSort,
  buildDateRange,
  buildTextFilter,
  mergeFilters,
} = require("../utils/listQuery");

exports.addIncome = async (req, res) => {
  const { title, amount, category, description, date } = req.body;

  try {
    if (!title || !category || !description || !date) {
      return res.status(400).json({ message: "All fields are required!" });
    }
    const num = parsePositiveAmount(amount);
    if (num == null) {
      return res.status(400).json({ message: "Amount must be a positive number!" });
    }

    const doc = await IncomeSchema.create({
      userId: req.userId,
      title,
      amount: num,
      category,
      description,
      date,
    });
    res.status(200).json({ message: "Income Added", id: doc._id });
  } catch (error) {
    return respondHttpError(res, req, error);
  }
};

exports.getIncomes = async (req, res) => {
  try {
    const { usePaging, page, limit, skip } = parsePagination(req.query);
    const sort = parseSort(req.query, "createdAt");
    const dr = buildDateRange(req.query);
    const cat = req.query.category ? String(req.query.category).trim() : null;
    const text = buildTextFilter(req.query);

    const base = { userId: new mongoose.Types.ObjectId(req.userId) };
    const filter = mergeFilters(base, dr, cat, text);

    if (!usePaging) {
      const items = await IncomeSchema.find(filter).sort(sort).lean();
      return res.status(200).json(items);
    }

    const [items, total] = await Promise.all([
      IncomeSchema.find(filter).sort(sort).skip(skip).limit(limit).lean(),
      IncomeSchema.countDocuments(filter),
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

exports.updateIncome = async (req, res) => {
  try {
    const { id } = req.params;
    const { title, amount, category, description, date } = req.body;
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

    const doc = await IncomeSchema.findOneAndUpdate(
      { _id: id, userId: req.userId },
      updates,
      { new: true, runValidators: true }
    );
    if (!doc) return res.status(404).json({ message: "Income not found" });
    res.status(200).json(doc);
  } catch (error) {
    return respondHttpError(res, req, error);
  }
};

exports.deleteIncome = async (req, res) => {
  const { id } = req.params;
  try {
    const doc = await IncomeSchema.findOneAndDelete({ _id: id, userId: req.userId });
    if (!doc) return res.status(404).json({ message: "Income not found" });
    res.status(200).json({ message: "Income Deleted" });
  } catch (err) {
    return respondHttpError(res, req, err);
  }
};
