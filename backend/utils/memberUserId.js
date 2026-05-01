/**
 * Normalize `members[].userId` whether stored as ObjectId or populated `{ _id, ... }`.
 */
function resolveMemberUserId(member) {
  const raw = member?.userId;
  if (raw == null) return "";
  if (typeof raw === "object" && raw !== null && raw._id != null) {
    return String(raw._id);
  }
  return String(raw);
}

module.exports = { resolveMemberUserId };
