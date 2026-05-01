const { seedDemoForUser } = require("../services/demoSeedService");
const { buildDashboard } = require("../services/dashboardService");
const { respondHttpError } = require("../utils/errorResponder");

exports.seedDemo = async (req, res) => {
  const allow = process.env.NODE_ENV !== "production" || process.env.ENABLE_DEMO_SEED === "true";
  if (!allow) {
    return res.status(403).json({ message: "Demo seed is disabled in this environment" });
  }
  try {
    const result = await seedDemoForUser(req.userId);
    res.status(201).json({
      message: "Sample transactions loaded. Refresh the dashboard to see charts.",
      ...result,
    });
  } catch (e) {
    return respondHttpError(res, req, e);
  }
};

exports.getDashboard = async (req, res) => {
  try {
    const dashboard = await buildDashboard({
      userId: req.userId,
      preset: req.query.preset,
      timelineDays: req.query.timelineDays,
      chartFrom: req.query.chartFrom,
      chartTo: req.query.chartTo,
    });
    res.status(200).json(dashboard);
  } catch (error) {
    return respondHttpError(res, req, error);
  }
};
