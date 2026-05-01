const test = require("node:test");
const assert = require("node:assert/strict");
const { normalizeSplits, simplifyDebts } = require("../services/groups/balanceEngine");

test("normalizeSplits equal distributes remainder deterministically", () => {
  const splits = normalizeSplits({
    amount: 100,
    splitType: "equal",
    participantIds: ["a", "b", "c"],
    splits: [],
  });
  assert.equal(splits.length, 3);
  assert.equal(splits[0].amount + splits[1].amount + splits[2].amount, 100);
});

test("normalizeSplits exact validates totals", () => {
  const splits = normalizeSplits({
    amount: 90,
    splitType: "exact",
    participantIds: ["a", "b"],
    splits: [
      { userId: "a", amount: 40 },
      { userId: "b", amount: 50 },
    ],
  });
  assert.deepEqual(
    splits.map((row) => row.amount),
    [40, 50]
  );
});

test("simplifyDebts minimizes transfer count", () => {
  const transfers = simplifyDebts({
    a: -60,
    b: -40,
    c: 70,
    d: 30,
  });
  assert.equal(transfers.length, 3);
  const total = transfers.reduce((sum, row) => sum + row.amount, 0);
  assert.equal(total, 100);
});
