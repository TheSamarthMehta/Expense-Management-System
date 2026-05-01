const multer = require("multer");
const User = require("../../models/UserModel");
const { uploadAvatarBuffer, destroyByPublicId, extractPublicIdFromSecureUrl } = require("../../services/avatarUploadService");
const authService = require("../../services/authService");

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024 },
  fileFilter(_req, file, cb) {
    const ok = ["image/jpeg", "image/png", "image/webp"].includes(file.mimetype);
    cb(ok ? null : new Error("Only JPEG, PNG, or WebP images are allowed"), ok);
  },
});

exports.uploadAvatarMiddleware = upload.single("file");

exports.postUploadAvatar = async (req, res) => {
  try {
    if (!req.file?.buffer) {
      return res.status(400).json({ message: "file field required" });
    }
    const user = await User.findById(req.userId).select("avatar avatarPublicId").exec();
    if (!user) return res.status(404).json({ message: "User not found" });

    const { url, publicId } = await uploadAvatarBuffer(req.file.buffer);

    const oldPid = user.avatarPublicId || (user.avatar ? extractPublicIdFromSecureUrl(user.avatar) : "");
    if (oldPid) await destroyByPublicId(oldPid);

    user.avatar = url;
    user.avatarPublicId = publicId;
    await user.save();

    const fresh = await User.findById(req.userId).lean();
    res.status(200).json({ url, user: authService.toPublicUser(fresh) });
  } catch (e) {
    const status = e.statusCode || 500;
    res.status(status).json({ message: e.message || "Upload failed" });
  }
};
