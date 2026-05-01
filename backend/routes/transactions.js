const { requireAuth } = require("../middleware/auth");
const { validateRequest } = require("../middleware/validateRequest");
const {
  registerBodySchema,
  loginBodySchema,
  sendEmailOtpBodySchema,
  verifyEmailOtpBodySchema,
  firebaseSessionBodySchema,
} = require("../validations/authSchemas");
const { patchMeSchema } = require("../validations/profileSchemas");
const {
  notificationPatchSchema,
  appearancePatchSchema,
  securityPatchSchema,
  dataSettingsPatchSchema,
  twoFaVerifyBodySchema,
  twoFaDisableBodySchema,
  changePasswordBodySchema,
  deleteMonthBodySchema,
  deleteAllTxBodySchema,
  deleteAccountBodySchema,
  pushSubscriptionBodySchema,
  importConfirmBodySchema,
  sessionIdParamsSchema,
} = require("../validations/settingsSchemas");
const userPrefs = require("../controllers/userSettings/prefs");
const uploadAvatar = require("../controllers/userSettings/uploadAvatar");
const twoFa = require("../controllers/userSettings/twoFa");
const sessionsCtl = require("../controllers/userSettings/sessions");
const pushSub = require("../controllers/userSettings/pushSubscription");
const accountCtl = require("../controllers/userSettings/account");
const importCsv = require("../controllers/userSettings/importCsv");
const backupsCtl = require("../controllers/userSettings/backups");
const { authLimiter, refreshTokenLimiter, apiLimiter, aiLimiter } = require("../middleware/rateLimiter");
const auth = require("../controllers/auth");
const social = require("../controllers/social");
const groups = require("../controllers/groups");
const {
  createGroupSchema: createGroupV2Schema,
  updateGroupSchema,
  listGroupsQuerySchema,
  groupInviteBodySchema,
  groupInviteResendParamsSchema,
  memberRoleBodySchema,
  transferOwnershipBodySchema,
  addGroupMemberBodySchema,
  createGroupExpenseSchema,
  listGroupExpensesQuerySchema,
  createSettlementSchema,
  activityQuerySchema,
} = require("../validations/groupSchemas");
const {
  addExpense,
  getExpense,
  deleteExpense,
  updateExpense,
  importPaymentExpenses,
} = require("../controllers/expense");
const { addIncome, getIncomes, deleteIncome, updateIncome } = require("../controllers/income");
const { getProbabilityInsights } = require("../controllers/insights");
const ai = require("../controllers/ai");
const onboardingAi = require("../controllers/onboardingAi");
const {
  aiChatBodySchema,
  aiInsightsQuerySchema,
  aiCategorizeBodySchema,
  aiParseExpenseBodySchema,
} = require("../validations/aiSchemas");
const {
  onboardingFormatNameSchema,
  onboardingDetectPreferencesSchema,
  onboardingBudgetBreakdownSchema,
  onboardingBudgetVerdictSchema,
  onboardingProfileSummarySchema,
} = require("../validations/onboardingAiSchemas");
const { getDashboard, seedDemo } = require("../controllers/dashboard");
const budget = require("../controllers/budget");
const { exportTransactions } = require("../controllers/export");
const reports = require("../controllers/reports");
const { getHealth } = require("../controllers/health");
const { getExpenseAnomalies } = require("../controllers/anomalies");

const router = require("express").Router();

router.get("/health", getHealth);

router.post("/auth/register", authLimiter, validateRequest(registerBodySchema), auth.register);
router.post("/auth/login", authLimiter, validateRequest(loginBodySchema), auth.login);
router.post("/auth/refresh-token", refreshTokenLimiter, auth.refreshToken);
router.post("/auth/logout", auth.logout);
router.post("/auth/email-otp/send", authLimiter, validateRequest(sendEmailOtpBodySchema), auth.sendEmailOtp);
router.post(
  "/auth/email-otp/verify",
  authLimiter,
  validateRequest(verifyEmailOtpBodySchema),
  auth.verifyEmailOtp
);
router.post(
  "/auth/firebase-session",
  authLimiter,
  validateRequest(firebaseSessionBodySchema),
  auth.firebaseSession
);
router.post(
  "/auth/firebase-signup",
  authLimiter,
  validateRequest(firebaseSessionBodySchema),
  auth.firebaseSignup
);

router.get("/social/group-invites/:token/preview", groups.previewInvite);

router.use(requireAuth);
router.use(apiLimiter);

router.get("/auth/me", auth.getMe);
router.patch("/auth/me", validateRequest(patchMeSchema), auth.patchMe);

router.get("/auth/me/notifications", userPrefs.getNotifications);
router.patch("/auth/me/notifications", validateRequest(notificationPatchSchema), userPrefs.patchNotifications);
router.post("/auth/me/push-subscription", validateRequest(pushSubscriptionBodySchema), pushSub.postPushSubscription);

router.get("/auth/me/appearance", userPrefs.getAppearance);
router.patch("/auth/me/appearance", validateRequest(appearancePatchSchema), userPrefs.patchAppearance);

router.get("/auth/me/security", userPrefs.getSecurity);
router.patch("/auth/me/security", validateRequest(securityPatchSchema), userPrefs.patchSecurity);

router.get("/auth/me/data-settings", userPrefs.getDataSettings);
router.patch("/auth/me/data-settings", validateRequest(dataSettingsPatchSchema), userPrefs.patchDataSettings);
router.get("/auth/me/storage", userPrefs.getStorage);

router.post("/upload/avatar", uploadAvatar.uploadAvatarMiddleware, uploadAvatar.postUploadAvatar);

router.post("/auth/2fa/setup", twoFa.post2faSetup);
router.post("/auth/2fa/verify", validateRequest(twoFaVerifyBodySchema), twoFa.post2faVerify);
router.post("/auth/2fa/disable", validateRequest(twoFaDisableBodySchema), twoFa.post2faDisable);

router.get("/auth/sessions", sessionsCtl.listSessions);
router.delete("/auth/sessions/:id", validateRequest(sessionIdParamsSchema, "params"), sessionsCtl.deleteSession);
router.delete("/auth/sessions", sessionsCtl.deleteOtherSessions);

router.post("/auth/change-password", validateRequest(changePasswordBodySchema), accountCtl.changePassword);

router.get("/auth/me/backups", backupsCtl.listBackups);
router.post("/auth/me/backups", backupsCtl.createBackupNow);
router.get("/auth/me/backups/:id/download", backupsCtl.downloadBackup);

router.post("/transactions/import/csv", importCsv.importCsvMiddleware, importCsv.postImportPreview);
router.post(
  "/transactions/import/csv/confirm",
  validateRequest(importConfirmBodySchema),
  importCsv.postImportConfirm
);

router.delete(
  "/auth/me/transactions/month",
  validateRequest(deleteMonthBodySchema),
  accountCtl.deleteTransactionsMonth
);
router.delete("/auth/me/transactions", validateRequest(deleteAllTxBodySchema), accountCtl.deleteAllTransactions);
router.delete("/auth/me", validateRequest(deleteAccountBodySchema), accountCtl.deleteAccount);

router.post("/dashboard/seed-demo", seedDemo);
router.get("/dashboard", getDashboard);

router.get("/insights/probability", getProbabilityInsights);
router.get("/insights/anomalies", getExpenseAnomalies);

router.get("/ai/status", ai.getStatus);
router.get(
  "/ai/insights",
  aiLimiter,
  validateRequest(aiInsightsQuerySchema, "query"),
  ai.getInsights
);
router.post("/ai/chat", aiLimiter, validateRequest(aiChatBodySchema), ai.postChat);
router.post(
  "/ai/categorize",
  aiLimiter,
  validateRequest(aiCategorizeBodySchema),
  ai.postCategorize
);
router.post(
  "/ai/parse-expense",
  aiLimiter,
  validateRequest(aiParseExpenseBodySchema),
  ai.postParseExpense
);

router.post(
  "/ai/onboarding/format-name",
  aiLimiter,
  validateRequest(onboardingFormatNameSchema),
  onboardingAi.postFormatDisplayName
);
router.post(
  "/ai/onboarding/detect-preferences",
  aiLimiter,
  validateRequest(onboardingDetectPreferencesSchema),
  onboardingAi.postDetectPreferences
);
router.post(
  "/ai/onboarding/budget-breakdown",
  aiLimiter,
  validateRequest(onboardingBudgetBreakdownSchema),
  onboardingAi.postBudgetBreakdown
);
router.post(
  "/ai/onboarding/budget-verdict",
  aiLimiter,
  validateRequest(onboardingBudgetVerdictSchema),
  onboardingAi.postBudgetVerdict
);
router.post(
  "/ai/onboarding/profile-summary",
  aiLimiter,
  validateRequest(onboardingProfileSummarySchema),
  onboardingAi.postProfileSummary
);
router.post("/ai/onboarding/consent-explain", aiLimiter, onboardingAi.postConsentExplainer);

router.get("/budgets", budget.listBudgets);
router.post("/budgets", budget.createBudget);
router.patch("/budgets/:id", budget.updateBudget);
router.delete("/budgets/:id", budget.deleteBudget);
router.get("/budgets/summary", budget.getBudgetSummary);

router.get("/export/transactions", exportTransactions);
router.get("/reports/summary", reports.getSummary);

router.post("/import/payment-expenses", importPaymentExpenses);

router.get("/social/friends", social.listFriends);
router.get("/social/friends/requests/incoming", social.listIncomingRequests);
router.post("/social/friends/request", social.requestFriend);
router.post("/social/friends/requests/:friendshipId/accept", social.acceptFriend);
router.post("/social/friends/requests/:friendshipId/reject", social.rejectFriend);

router.post("/social/groups", validateRequest(createGroupV2Schema), groups.createGroup);
router.get("/social/groups", validateRequest(listGroupsQuerySchema, "query"), groups.listGroups);
router.get("/social/groups/:groupId", groups.getGroup);
router.patch("/social/groups/:groupId", validateRequest(updateGroupSchema), groups.updateGroup);
router.delete("/social/groups/:groupId", groups.archiveGroup);

router.post("/social/groups/:groupId/invites", validateRequest(groupInviteBodySchema), groups.inviteMember);
router.get("/social/groups/:groupId/invites", groups.listInvites);
router.get("/social/group-invites/me/pending", groups.listMyPendingInvites);
router.post(
  "/social/groups/:groupId/invites/:inviteId/resend",
  validateRequest(groupInviteResendParamsSchema, "params"),
  groups.resendInvite
);
router.post("/social/groups/invites/:token/accept", groups.acceptInvite);

router.post("/social/groups/:groupId/members", validateRequest(addGroupMemberBodySchema), groups.addMember);
router.patch(
  "/social/groups/:groupId/members/:memberId/role",
  validateRequest(memberRoleBodySchema),
  groups.updateMemberRole
);
router.delete("/social/groups/:groupId/members/:memberId", groups.removeMember);
router.post(
  "/social/groups/:groupId/ownership-transfer",
  validateRequest(transferOwnershipBodySchema),
  groups.transferOwnership
);
router.delete("/social/groups/:groupId/members/me", groups.leaveGroup);

router.get(
  "/social/groups/:groupId/expenses",
  validateRequest(listGroupExpensesQuerySchema, "query"),
  groups.listExpenses
);
router.post("/social/groups/:groupId/expenses", validateRequest(createGroupExpenseSchema), groups.createExpense);
router.post("/social/groups/:groupId/split-suggestion", groups.getSplitSuggestion);

router.get("/social/groups/:groupId/balances", groups.getBalances);
router.post(
  "/social/groups/:groupId/settlements",
  validateRequest(createSettlementSchema),
  groups.createSettlement
);
router.get("/social/groups/:groupId/activity", validateRequest(activityQuerySchema, "query"), groups.listActivity);
router.get("/social/groups/:groupId/analytics", groups.getAnalytics);

router.post("/add-income", addIncome);
router.get("/get-incomes", getIncomes);
router.patch("/income/:id", updateIncome);
router.delete("/delete-income/:id", deleteIncome);

router.post("/add-expense", addExpense);
router.get("/get-expenses", getExpense);
router.patch("/expense/:id", updateExpense);
router.delete("/delete-expense/:id", deleteExpense);

module.exports = router;
