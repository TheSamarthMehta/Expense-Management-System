function toMinor(amount) {
  return Math.round(Number(amount) * 100);
}

function toMajor(minor) {
  return Number((minor / 100).toFixed(2));
}

function distributeEvenly(totalMinor, count) {
  const base = Math.floor(totalMinor / count);
  let remainder = totalMinor - base * count;
  return Array.from({ length: count }, (_, index) => {
    const bump = remainder > 0 ? 1 : 0;
    remainder = Math.max(0, remainder - 1);
    return { index, amount: base + bump };
  });
}

function normalizeSplits({ amount, splitType, participantIds, splits }) {
  const totalMinor = toMinor(amount);
  const normalizedParticipantIds = [...new Set(participantIds.map(String))];
  if (normalizedParticipantIds.length === 0) {
    throw new Error("At least one participant is required");
  }

  if (splitType === "equal") {
    const allocations = distributeEvenly(totalMinor, normalizedParticipantIds.length);
    return allocations.map((item) => ({
      userId: normalizedParticipantIds[item.index],
      amount: toMajor(item.amount),
      percent: Number(((item.amount / totalMinor) * 100).toFixed(4)),
    }));
  }

  if (splitType === "exact") {
    const byUser = new Map();
    for (const split of splits) {
      const userId = String(split.userId);
      if (!normalizedParticipantIds.includes(userId)) {
        throw new Error("Split user must be part of participants");
      }
      byUser.set(userId, toMinor(split.amount || 0));
    }
    const resolved = normalizedParticipantIds.map((userId) => ({
      userId,
      amountMinor: byUser.get(userId) || 0,
    }));
    const totalAllocated = resolved.reduce((sum, row) => sum + row.amountMinor, 0);
    if (totalAllocated !== totalMinor) {
      throw new Error("Exact split amounts must equal total amount");
    }
    return resolved.map((row) => ({
      userId: row.userId,
      amount: toMajor(row.amountMinor),
      percent: Number(((row.amountMinor / totalMinor) * 100).toFixed(4)),
    }));
  }

  if (splitType === "percentage") {
    const byUser = new Map();
    for (const split of splits) {
      const userId = String(split.userId);
      if (!normalizedParticipantIds.includes(userId)) {
        throw new Error("Split user must be part of participants");
      }
      byUser.set(userId, Number(split.percent || 0));
    }

    const percentages = normalizedParticipantIds.map((userId) => ({
      userId,
      percent: byUser.get(userId) || 0,
    }));
    const percentSum = percentages.reduce((sum, row) => sum + row.percent, 0);
    if (Math.abs(percentSum - 100) > 0.01) {
      throw new Error("Percentage split must total 100%");
    }

    const provisional = percentages.map((row) => ({
      userId: row.userId,
      percent: row.percent,
      amountMinor: Math.floor((row.percent / 100) * totalMinor),
    }));

    let used = provisional.reduce((sum, row) => sum + row.amountMinor, 0);
    let remainder = totalMinor - used;
    let cursor = 0;
    while (remainder > 0) {
      provisional[cursor % provisional.length].amountMinor += 1;
      remainder -= 1;
      cursor += 1;
    }

    return provisional.map((row) => ({
      userId: row.userId,
      amount: toMajor(row.amountMinor),
      percent: Number(row.percent.toFixed(4)),
    }));
  }

  throw new Error("Unsupported split type");
}

function simplifyDebts(balanceByUser) {
  const creditors = [];
  const debtors = [];

  for (const [userId, amount] of Object.entries(balanceByUser)) {
    if (amount > 0.009) creditors.push({ userId, amount });
    if (amount < -0.009) debtors.push({ userId, amount: Math.abs(amount) });
  }

  creditors.sort((a, b) => b.amount - a.amount);
  debtors.sort((a, b) => b.amount - a.amount);

  const transfers = [];
  let i = 0;
  let j = 0;
  while (i < debtors.length && j < creditors.length) {
    const debt = debtors[i];
    const credit = creditors[j];
    const settled = Math.min(debt.amount, credit.amount);
    if (settled > 0.009) {
      transfers.push({
        fromUserId: debt.userId,
        toUserId: credit.userId,
        amount: Number(settled.toFixed(2)),
      });
    }
    debt.amount = Number((debt.amount - settled).toFixed(2));
    credit.amount = Number((credit.amount - settled).toFixed(2));
    if (debt.amount <= 0.009) i += 1;
    if (credit.amount <= 0.009) j += 1;
  }

  return transfers;
}

module.exports = {
  normalizeSplits,
  simplifyDebts,
};
