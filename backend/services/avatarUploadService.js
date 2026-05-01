const { Readable } = require("stream");

/** Lazy-load so a malformed CLOUDINARY_URL does not crash the process at import time. */
function getCloudinary() {
  return require("cloudinary").v2;
}

function configureCloudinary() {
  if (process.env.CLOUDINARY_URL) {
    const raw = String(process.env.CLOUDINARY_URL).trim();
    if (!raw.toLowerCase().startsWith("cloudinary://")) {
      return false;
    }
    getCloudinary().config();
    return true;
  }
  if (process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET) {
    getCloudinary().config({
      cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
      api_key: process.env.CLOUDINARY_API_KEY,
      api_secret: process.env.CLOUDINARY_API_SECRET,
    });
    return true;
  }
  return false;
}

function extractPublicIdFromSecureUrl(url) {
  try {
    const u = new URL(String(url));
    const parts = u.pathname.split("/").filter(Boolean);
    const uploadIdx = parts.indexOf("upload");
    if (uploadIdx === -1) return "";
    const after = parts.slice(uploadIdx + 1);
    const withoutVersion = after[0]?.startsWith("v") ? after.slice(1) : after;
    const joined = withoutVersion.join("/").replace(/\.[^/.]+$/, "");
    return joined || "";
  } catch {
    return "";
  }
}

async function destroyByPublicId(publicId) {
  if (!publicId || !configureCloudinary()) return;
  try {
    await getCloudinary().uploader.destroy(publicId, { resource_type: "image" });
  } catch {
    /* ignore */
  }
}

/**
 * @param {Buffer} buffer
 * @param {{ folder?: string }} opts
 * @returns {Promise<{ url: string, publicId: string }>}
 */
function uploadAvatarBuffer(buffer, opts = {}) {
  if (!configureCloudinary()) {
    const err = new Error("Cloudinary is not configured. Set CLOUDINARY_URL or CLOUDINARY_* env vars.");
    err.statusCode = 503;
    throw err;
  }
  const folder = opts.folder || process.env.CLOUDINARY_AVATAR_FOLDER || "ems-avatars";
  const cloudinary = getCloudinary();
  return new Promise((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream(
      {
        folder,
        resource_type: "image",
        allowed_formats: ["jpg", "jpeg", "png", "webp"],
        transformation: [{ width: 512, height: 512, crop: "fill", gravity: "face" }],
      },
      (error, result) => {
        if (error) return reject(error);
        if (!result?.secure_url) return reject(new Error("Upload failed"));
        resolve({ url: result.secure_url, publicId: result.public_id });
      }
    );
    Readable.from(buffer).pipe(uploadStream);
  });
}

module.exports = {
  configureCloudinary,
  uploadAvatarBuffer,
  destroyByPublicId,
  extractPublicIdFromSecureUrl,
};
