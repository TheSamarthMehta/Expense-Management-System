const { z } = require("zod");

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, "Invalid id");

const groupStatus = z.enum(["active", "inactive", "archived"]);
const memberRole = z.enum(["admin", "member"]);
const splitType = z.enum(["equal", "exact", "percentage"]);
const settlementMethod = z.enum(["cash", "upi", "bank", "other"]);

const splitItemSchema = z.object({
  userId: objectId,
  amount: z.number().nonnegative().optional(),
  percent: z.number().min(0).max(100).optional(),
});

exports.createGroupSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    description: z.string().trim().max(500).optional().default(""),
    avatarUrl: z.string().trim().max(2048).optional().default(""),
    currency: z.string().trim().min(2).max(8).optional().default("INR"),
  })
  .strict();

exports.updateGroupSchema = z
  .object({
    name: z.string().trim().min(1).max(80).optional(),
    description: z.string().trim().max(500).optional(),
    avatarUrl: z.string().trim().max(2048).optional(),
    currency: z.string().trim().min(2).max(8).optional(),
    status: groupStatus.optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one field is required",
  });

exports.listGroupsQuerySchema = z
  .object({
    q: z.string().trim().max(80).optional(),
    status: groupStatus.or(z.literal("all")).optional().default("all"),
    sortBy: z.enum(["recent", "spent", "members", "name"]).optional().default("recent"),
    limit: z.coerce.number().int().min(1).max(50).optional().default(12),
    cursor: z.string().optional(),
  })
  .strict();

exports.groupIdParamSchema = z.object({
  groupId: objectId,
});

exports.groupInviteResendParamsSchema = z.object({
  groupId: objectId,
  inviteId: objectId,
});

exports.groupInviteBodySchema = z
  .object({
    inviteeEmail: z.string().trim().email().optional(),
    inviteeUsername: z.string().trim().min(2).max(80).optional(),
  })
  .strict()
  .refine((value) => value.inviteeEmail || value.inviteeUsername, {
    message: "inviteeEmail or inviteeUsername is required",
  });

exports.memberRoleBodySchema = z
  .object({
    role: memberRole,
  })
  .strict();

exports.transferOwnershipBodySchema = z
  .object({
    newOwnerUserId: objectId,
  })
  .strict();

exports.addGroupMemberBodySchema = z
  .object({
    friendUserId: objectId,
  })
  .strict();

exports.createGroupExpenseSchema = z
  .object({
    title: z.string().trim().min(1).max(100),
    amount: z.number().positive(),
    category: z.string().trim().max(50).optional().default("other"),
    notes: z.string().trim().max(1000).optional().default(""),
    billImageUrl: z.string().trim().max(2048).optional().default(""),
    date: z.string().datetime(),
    paidBy: objectId,
    splitType,
    splitParticipants: z.array(objectId).min(1),
    splits: z.array(splitItemSchema).optional().default([]),
  })
  .strict();

exports.listGroupExpensesQuerySchema = z
  .object({
    cursor: z.string().optional(),
    limit: z.coerce.number().int().min(1).max(50).optional().default(20),
    category: z.string().trim().max(50).optional(),
    paidBy: objectId.optional(),
    from: z.string().datetime().optional(),
    to: z.string().datetime().optional(),
  })
  .strict();

exports.createSettlementSchema = z
  .object({
    fromUserId: objectId,
    toUserId: objectId,
    amount: z.number().positive(),
    method: settlementMethod.optional().default("cash"),
    reference: z.string().trim().max(120).optional().default(""),
    notes: z.string().trim().max(300).optional().default(""),
    settledAt: z.string().datetime().optional(),
  })
  .strict();

exports.activityQuerySchema = z
  .object({
    cursor: z.string().optional(),
    limit: z.coerce.number().int().min(1).max(100).optional().default(30),
    type: z.string().trim().max(60).optional(),
    userId: objectId.optional(),
    from: z.string().datetime().optional(),
    to: z.string().datetime().optional(),
  })
  .strict();
