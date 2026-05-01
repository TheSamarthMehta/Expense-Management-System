const User = require("../../models/UserModel");
const PushSubscription = require("../../models/PushSubscriptionModel");

exports.postPushSubscription = async (req, res) => {
  try {
    const { endpoint, keys } = req.validated.body;
    await PushSubscription.findOneAndUpdate(
      { endpoint },
      {
        userId: req.userId,
        endpoint,
        p256dh: keys.p256dh,
        auth: keys.auth,
      },
      { upsert: true, new: true }
    );
    await User.updateOne(
      { _id: req.userId },
      { $set: { "settings.notifications.pushEnabled": true } }
    );
    res.status(200).json({ ok: true });
  } catch (e) {
    res.status(500).json({ message: e.message || "Failed to save push subscription" });
  }
};
