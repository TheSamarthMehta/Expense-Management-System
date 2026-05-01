/**
 * Shared list parsing for expense/income GET endpoints.
 */

function parsePagination(query) {
  const usePaging = query.page != null || query.limit != null;
  const page = Math.max(1, parseInt(String(query.page || "1"), 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(String(query.limit || "20"), 10) || 20));
  return { usePaging, page, limit, skip: (page - 1) * limit };
}

function parseSort(query, defaultField = "createdAt") {
  const order = String(query.order || "desc").toLowerCase() === "asc" ? 1 : -1;
  const sortBy = ["date", "amount", "createdAt", "category"].includes(String(query.sort))
    ? String(query.sort)
    : defaultField;
  return { [sortBy]: order };
}

function buildDateRange(query) {
  let from = null;
  let to = null;
  if (query.from) {
    const d = new Date(query.from);
    if (!Number.isNaN(d.getTime())) from = d;
  }
  if (query.to) {
    const d = new Date(query.to);
    if (!Number.isNaN(d.getTime())) to = d;
  }
  return { from, to };
}

function buildTextFilter(query) {
  const q = query.q ? String(query.q).trim() : "";
  if (!q) return null;
  return {
    $or: [
      { title: new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i") },
      { category: new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i") },
      { description: new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i") },
    ],
  };
}

function mergeFilters(base, dateRange, category, textFilter) {
  const filter = { ...base };
  if (dateRange.from || dateRange.to) {
    filter.date = {};
    if (dateRange.from) filter.date.$gte = dateRange.from;
    if (dateRange.to) filter.date.$lte = dateRange.to;
  }
  if (category) filter.category = category;
  if (textFilter) {
    return { $and: [filter, textFilter] };
  }
  return filter;
}

module.exports = {
  parsePagination,
  parseSort,
  buildDateRange,
  buildTextFilter,
  mergeFilters,
};
