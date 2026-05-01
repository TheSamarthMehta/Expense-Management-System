const ExpenseSchema = require("../models/ExpenseModel");
const IncomeSchema = require("../models/IncomeModel");

const DEMO_DESC = "EMS demo seed";
const DEMO_REF_PREFIX = "ems_demo_";

const EXPENSE_CATEGORIES = [
  "food_dining",
  "transportation",
  "shopping",
  "utilities",
  "entertainment",
  "health",
  "housing",
  "education",
  "other",
];

const EXPENSE_TITLES = {
  food_dining: ["Lunch — cafe", "Groceries", "Dinner delivery", "Coffee run"],
  transportation: ["Fuel", "Metro pass", "Ride share", "Parking"],
  shopping: ["Online order", "Clothing", "Electronics accessory", "Home supplies"],
  utilities: ["Electric bill", "Internet", "Mobile recharge", "Water bill"],
  entertainment: ["Streaming", "Movie tickets", "Concert", "Games"],
  health: ["Pharmacy", "Doctor visit copay", "Gym", "Vitamins"],
  housing: ["Rent share", "Maintenance", "Furniture"],
  education: ["Course fee", "Books", "Workshop"],
  other: ["Misc purchase", "Cash withdrawal", "Gift"],
};

function randItem(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function rndAmount(min, max) {
  return Math.round((min + Math.random() * (max - min)) * 100) / 100;
}

/**
 * Remove previous demo rows for this user, then insert realistic sample data.
 * @param {string} userId
 */
async function seedDemoForUser(userId) {
  await ExpenseSchema.deleteMany({
    userId,
    $or: [{ externalRef: { $regex: `^${DEMO_REF_PREFIX}` } }, { description: DEMO_DESC }],
  });
  await IncomeSchema.deleteMany({ userId, description: DEMO_DESC });

  const expenseDocs = [];
  let refIdx = 0;

  for (let dayOffset = 0; dayOffset < 56; dayOffset += 1) {
    const d = new Date();
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() - dayOffset);

    const n = dayOffset % 7 === 0 ? 3 : dayOffset % 3 === 0 ? 2 : 1;
    for (let k = 0; k < n; k += 1) {
      const cat = randItem(EXPENSE_CATEGORIES);
      const titles = EXPENSE_TITLES[cat] || EXPENSE_TITLES.other;
      expenseDocs.push({
        userId,
        title: randItem(titles),
        amount: rndAmount(120, 4200),
        type: "expense",
        date: new Date(d),
        category: cat,
        description: DEMO_DESC,
        scope: "personal",
        paymentApp: "manual",
        externalRef: `${DEMO_REF_PREFIX}${refIdx++}`,
      });
    }
  }

  await ExpenseSchema.insertMany(expenseDocs);

  const incomeDocs = [];
  for (let m = 0; m < 3; m += 1) {
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() - m);
    d.setHours(10, 0, 0, 0);
    incomeDocs.push({
      userId,
      title: m === 0 ? "Salary" : "Freelance payout",
      amount: m === 0 ? rndAmount(72000, 95000) : rndAmount(8000, 28000),
      type: "income",
      date: d,
      category: m === 0 ? "salary" : "freelance",
      description: DEMO_DESC,
    });
  }

  await IncomeSchema.insertMany(incomeDocs);

  return {
    expensesCreated: expenseDocs.length,
    incomesCreated: incomeDocs.length,
  };
}

module.exports = { seedDemoForUser, DEMO_DESC, DEMO_REF_PREFIX };
