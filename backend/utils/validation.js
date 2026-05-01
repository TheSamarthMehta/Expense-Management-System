function parsePositiveAmount(amount) {
  const n = typeof amount === "number" ? amount : Number(amount);
  if (!Number.isFinite(n) || n <= 0) return null;
  return n;
}

function parseOptionalAmount(amount) {
  if (amount === undefined || amount === null || amount === "") return null;
  const n = typeof amount === "number" ? amount : Number(amount);
  if (!Number.isFinite(n) || n < 0) return undefined;
  return n;
}

module.exports = { parsePositiveAmount, parseOptionalAmount };
