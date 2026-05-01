/**
 * Resolve dashboard / analytics time windows in local calendar terms.
 */

function startOfDay(d) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

function endOfDay(d) {
  const x = new Date(d);
  x.setHours(23, 59, 59, 999);
  return x;
}

/** Current calendar month [start, end] */
function currentMonthRange(now = new Date()) {
  const start = new Date(now.getFullYear(), now.getMonth(), 1);
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
  return { start: startOfDay(start), end: end };
}

/** Previous calendar month */
function previousMonthRange(now = new Date()) {
  const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const end = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999);
  return { start: startOfDay(start), end: end };
}

/** Last N days including today */
function lastNDays(n, now = new Date()) {
  const end = endOfDay(now);
  const start = startOfDay(new Date(now));
  start.setDate(start.getDate() - (n - 1));
  return { start, end };
}

/** Previous window of same length immediately before `start` */
function previousEqualRange(start, end) {
  const ms = end.getTime() - start.getTime();
  const prevEnd = new Date(start.getTime() - 1);
  const prevStart = new Date(prevEnd.getTime() - ms);
  return { start: startOfDay(prevStart), end: endOfDay(prevEnd) };
}

function parseDashboardPreset(preset) {
  const p = String(preset || "month").toLowerCase();
  const now = new Date();
  if (p === "30d" || p === "last-30") {
    const cur = lastNDays(30, now);
    const prev = previousEqualRange(cur.start, cur.end);
    return { label: "last_30_days", current: cur, previous: prev };
  }
  if (p === "year" || p === "ytd") {
    const start = new Date(now.getFullYear(), 0, 1);
    const end = endOfDay(now);
    const cur = { start: startOfDay(start), end };
    const prevStart = new Date(now.getFullYear() - 1, 0, 1);
    const prevEnd = new Date(
      now.getFullYear() - 1,
      now.getMonth(),
      now.getDate(),
      23,
      59,
      59,
      999
    );
    const prev = { start: startOfDay(prevStart), end: prevEnd };
    return { label: "year_to_date", current: cur, previous: prev };
  }
  const cur = currentMonthRange(now);
  const prev = previousMonthRange(now);
  return { label: "calendar_month", current: cur, previous: prev };
}

module.exports = {
  startOfDay,
  endOfDay,
  currentMonthRange,
  previousMonthRange,
  lastNDays,
  previousEqualRange,
  parseDashboardPreset,
};
