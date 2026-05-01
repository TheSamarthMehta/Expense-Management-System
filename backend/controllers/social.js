const mongoose = require("mongoose");
const UserSchema = require("../models/UserModel");
const FriendshipSchema = require("../models/FriendshipModel");
const GroupSchema = require("../models/GroupModel");
const ExpenseSchema = require("../models/ExpenseModel");
const { respondHttpError } = require("../utils/errorResponder");

function otherUserId(friendship, me) {
  const meStr = String(me);
  if (String(friendship.requester) === meStr) return friendship.recipient;
  return friendship.requester;
}

/** GET /social/friends */
exports.listFriends = async (req, res) => {
  try {
    const uid = req.userId;
    const list = await FriendshipSchema.find({
      status: "accepted",
      $or: [{ requester: uid }, { recipient: uid }],
    })
      .populate("requester", "email displayName")
      .populate("recipient", "email displayName")
      .lean();

    const friends = list.map((f) => {
      const other =
        String(f.requester._id) === String(uid) ? f.recipient : f.requester;
      return {
        friendshipId: f._id,
        user: {
          id: other._id,
          email: other.email,
          displayName: other.displayName,
        },
        since: f.updatedAt,
      };
    });

    res.status(200).json({ friends });
  } catch (error) {
    return respondHttpError(res, req, error);
  }
};

/** POST /social/friends/request { targetEmail } */
exports.requestFriend = async (req, res) => {
  try {
    const { targetEmail } = req.body;
    if (!targetEmail) return res.status(400).json({ message: "targetEmail is required" });

    const email = String(targetEmail).toLowerCase().trim();
    const me = await UserSchema.findById(req.userId);
    if (!me) return res.status(404).json({ message: "User not found" });
    if (me.email === email) {
      return res.status(400).json({ message: "You cannot add yourself" });
    }

    const target = await UserSchema.findOne({ email });
    if (!target) {
      return res.status(404).json({ message: "No user with that email" });
    }

    const existing = await FriendshipSchema.findOne({
      $or: [
        { requester: me._id, recipient: target._id },
        { requester: target._id, recipient: me._id },
      ],
    });

    if (existing) {
      if (existing.status === "accepted") {
        return res.status(409).json({ message: "You are already friends" });
      }
      if (existing.status === "pending") {
        return res.status(409).json({ message: "A friend request already exists" });
      }
      if (existing.status === "rejected") {
        await FriendshipSchema.deleteOne({ _id: existing._id });
      }
    }

    const friendship = await FriendshipSchema.create({
      requester: me._id,
      recipient: target._id,
      status: "pending",
    });

    res.status(201).json({
      id: friendship._id,
      status: friendship.status,
      direction: "outgoing",
      to: { id: target._id, email: target.email, displayName: target.displayName },
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ message: "A friend request already exists" });
    }
    return respondHttpError(res, req, error);
  }
};

/** GET /social/friends/requests — incoming pending */
exports.listIncomingRequests = async (req, res) => {
  try {
    const rows = await FriendshipSchema.find({
      recipient: req.userId,
      status: "pending",
    })
      .populate("requester", "email displayName")
      .sort({ createdAt: -1 })
      .lean();

    res.status(200).json({
      incoming: rows.map((r) => ({
        friendshipId: r._id,
        from: {
          id: r.requester._id,
          email: r.requester.email,
          displayName: r.requester.displayName,
        },
        createdAt: r.createdAt,
      })),
    });
  } catch (error) {
    return respondHttpError(res, req, error);
  }
};

/** POST /social/friends/requests/:friendshipId/accept */
exports.acceptFriend = async (req, res) => {
  try {
    const { friendshipId } = req.params;
    const f = await FriendshipSchema.findById(friendshipId);
    if (!f) return res.status(404).json({ message: "Request not found" });
    if (String(f.recipient) !== String(req.userId)) {
      return res.status(403).json({ message: "Not your request to accept" });
    }
    if (f.status !== "pending") {
      return res.status(400).json({ message: "Request is not pending" });
    }
    f.status = "accepted";
    await f.save();
    res.status(200).json({ message: "Friend request accepted", friendshipId: f._id });
  } catch (error) {
    return respondHttpError(res, req, error);
  }
};

/** POST /social/friends/requests/:friendshipId/reject */
exports.rejectFriend = async (req, res) => {
  try {
    const { friendshipId } = req.params;
    const f = await FriendshipSchema.findById(friendshipId);
    if (!f) return res.status(404).json({ message: "Request not found" });
    if (String(f.recipient) !== String(req.userId)) {
      return res.status(403).json({ message: "Not your request" });
    }
    if (f.status !== "pending") {
      return res.status(400).json({ message: "Request is not pending" });
    }
    await FriendshipSchema.deleteOne({ _id: f._id });
    res.status(200).json({ message: "Friend request rejected" });
  } catch (error) {
    return respondHttpError(res, req, error);
  }
};

async function areFriends(a, b) {
  const f = await FriendshipSchema.findOne({
    status: "accepted",
    $or: [
      { requester: a, recipient: b },
      { requester: b, recipient: a },
    ],
  });
  return !!f;
}

function isMember(group, userId) {
  return group.members.some((m) => String(m.userId) === String(userId));
}

/** POST /social/groups { name, description? } */
exports.createGroup = async (req, res) => {
  try {
    const body = req.validated ? req.validated.body : req.body;
    const name = body.name != null ? String(body.name).trim().slice(0, 80) : "";
    if (!name) {
      return res.status(400).json({ message: "name is required" });
    }
    const description =
      body.description != null ? String(body.description).trim().slice(0, 500) : "";
    const group = await GroupSchema.create({
      name,
      description,
      createdBy: req.userId,
      members: [{ userId: req.userId, role: "admin", joinedAt: new Date() }],
    });
    const populated = await GroupSchema.findById(group._id).populate(
      "members.userId",
      "email displayName"
    );
    res.status(201).json(populated);
  } catch (error) {
    return respondHttpError(res, req, error);
  }
};

/** GET /social/groups */
exports.listGroups = async (req, res) => {
  try {
    const groups = await GroupSchema.find({ "members.userId": req.userId })
      .sort({ updatedAt: -1 })
      .populate("members.userId", "email displayName")
      .lean();
    res.status(200).json({ groups });
  } catch (error) {
    return respondHttpError(res, req, error);
  }
};

/** GET /social/groups/:groupId */
exports.getGroup = async (req, res) => {
  try {
    const g = await GroupSchema.findById(req.params.groupId).populate(
      "members.userId",
      "email displayName"
    );
    if (!g) return res.status(404).json({ message: "Group not found" });
    if (!isMember(g, req.userId)) {
      return res.status(403).json({ message: "Not a member of this group" });
    }
    res.status(200).json(g);
  } catch (error) {
    return respondHttpError(res, req, error);
  }
};

/** POST /social/groups/:groupId/members { friendUserId } */
exports.addGroupMember = async (req, res) => {
  try {
    const { friendUserId } = req.body;
    if (!friendUserId) return res.status(400).json({ message: "friendUserId is required" });

    const g = await GroupSchema.findById(req.params.groupId);
    if (!g) return res.status(404).json({ message: "Group not found" });

    const member = g.members.find((m) => String(m.userId) === String(req.userId));
    if (!member || member.role !== "admin") {
      return res.status(403).json({ message: "Only group admins can add members" });
    }

    if (!mongoose.Types.ObjectId.isValid(friendUserId)) {
      return res.status(400).json({ message: "Invalid friendUserId" });
    }

    if (String(friendUserId) === String(req.userId)) {
      return res.status(400).json({ message: "You are already in the group" });
    }

    if (!(await areFriends(req.userId, friendUserId))) {
      return res.status(403).json({ message: "You can only add users you are friends with" });
    }

    if (isMember(g, friendUserId)) {
      return res.status(409).json({ message: "User is already in the group" });
    }

    g.members.push({ userId: friendUserId, role: "member", joinedAt: new Date() });
    await g.save();
    const updated = await GroupSchema.findById(g._id).populate("members.userId", "email displayName");
    res.status(200).json(updated);
  } catch (error) {
    return respondHttpError(res, req, error);
  }
};

/** DELETE /social/groups/:groupId/members/me */
exports.leaveGroup = async (req, res) => {
  try {
    const g = await GroupSchema.findById(req.params.groupId);
    if (!g) return res.status(404).json({ message: "Group not found" });
    if (!isMember(g, req.userId)) {
      return res.status(403).json({ message: "Not a member" });
    }
    g.members = g.members.filter((m) => String(m.userId) !== String(req.userId));
    if (g.members.length === 0) {
      await GroupSchema.deleteOne({ _id: g._id });
      await ExpenseSchema.deleteMany({ groupId: g._id });
      return res.status(200).json({ message: "Left group; group removed (was empty)" });
    }
    const stillAdmin = g.members.some((m) => m.role === "admin");
    if (!stillAdmin) {
      g.members[0].role = "admin";
    }
    await g.save();
    res.status(200).json({ message: "Left group" });
  } catch (error) {
    return respondHttpError(res, req, error);
  }
};

/** GET /social/groups/:groupId/expenses */
exports.listGroupExpenses = async (req, res) => {
  try {
    const g = await GroupSchema.findById(req.params.groupId);
    if (!g) return res.status(404).json({ message: "Group not found" });
    if (!isMember(g, req.userId)) {
      return res.status(403).json({ message: "Not a member of this group" });
    }

    const items = await ExpenseSchema.find({
      groupId: g._id,
      scope: "group",
    })
      .sort({ date: -1 })
      .populate("userId", "displayName email")
      .lean();

    res.status(200).json({ groupId: g._id, expenses: items });
  } catch (error) {
    return respondHttpError(res, req, error);
  }
};
