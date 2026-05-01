const express = require("express");
const groupController = require("../controllers/groupController");
const { validateRequest } = require("../middleware/validateRequest");
const { requireAuth } = require("../middleware/authMiddleware");
const { createGroup, patchGroup, inviteBody, groupExpenseCreate } = require("../validations/groupSchemas");

const router = express.Router();
router.use(requireAuth);

router.post("/", validateRequest(createGroup), groupController.create);
router.get("/", groupController.list);
router.get("/:id", groupController.getOne);
router.patch("/:id", validateRequest(patchGroup), groupController.patch);
router.post("/:id/invite", validateRequest(inviteBody), groupController.invite);

router.get("/:id/expenses", groupController.listExpenses);
router.post("/:id/expenses", validateRequest(groupExpenseCreate), groupController.createExpense);

router.get("/:id/balances", groupController.balances);

module.exports = router;
