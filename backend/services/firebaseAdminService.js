const admin = require("firebase-admin");
const fs = require("fs");
const path = require("path");

function normalizePrivateKey(value) {
  if (!value) return value;
  return String(value).replace(/\\n/g, "\n");
}

function readServiceAccountFromPath(filePath) {
  const resolved = path.isAbsolute(filePath)
    ? filePath
    : path.resolve(process.cwd(), filePath);
  try {
    const raw = fs.readFileSync(resolved, "utf8");
    return { config: JSON.parse(raw), resolvedPath: resolved };
  } catch (error) {
    return { error, resolvedPath: resolved };
  }
}

function parseJsonSafely(rawValue, sourceName) {
  try {
    return { config: JSON.parse(rawValue) };
  } catch (error) {
    return { error, sourceName };
  }
}

function buildFirebaseAdminConfigError(errors) {
  const details = errors
    .map((entry) => `- ${entry}`)
    .join("\n");
  const err = new Error(
    `Firebase Admin is not configured correctly. Tried the following sources:\n${details}\n` +
      "Set a valid FIREBASE_SERVICE_ACCOUNT_PATH, FIREBASE_SERVICE_ACCOUNT_JSON_B64, " +
      "FIREBASE_SERVICE_ACCOUNT_JSON, or use GOOGLE_APPLICATION_CREDENTIALS/application default."
  );
  err.statusCode = 503;
  err.errorCode = "FIREBASE_ADMIN_CONFIG";
  return err;
}

function getServiceAccountConfig() {
  const diagnostics = [];

  const pathValue = process.env.FIREBASE_SERVICE_ACCOUNT_PATH;
  if (pathValue && String(pathValue).trim()) {
    const fileResult = readServiceAccountFromPath(String(pathValue).trim());
    if (fileResult.config) {
      diagnostics.push(`FIREBASE_SERVICE_ACCOUNT_PATH: loaded ${fileResult.resolvedPath}`);
      return { mode: "cert", config: fileResult.config, diagnostics };
    }
    diagnostics.push(
      `FIREBASE_SERVICE_ACCOUNT_PATH: failed (${fileResult.error?.code || "read_error"}) at ${fileResult.resolvedPath}`
    );
  }

  const b64 = process.env.FIREBASE_SERVICE_ACCOUNT_JSON_B64;
  if (b64 && String(b64).trim()) {
    const decoded = Buffer.from(String(b64).trim(), "base64").toString("utf8");
    const parsed = parseJsonSafely(decoded, "FIREBASE_SERVICE_ACCOUNT_JSON_B64");
    if (parsed.config) {
      diagnostics.push("FIREBASE_SERVICE_ACCOUNT_JSON_B64: loaded");
      return { mode: "cert", config: parsed.config, diagnostics };
    }
    diagnostics.push("FIREBASE_SERVICE_ACCOUNT_JSON_B64: invalid JSON");
  }

  const json = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (json && String(json).trim()) {
    const parsed = parseJsonSafely(String(json), "FIREBASE_SERVICE_ACCOUNT_JSON");
    if (parsed.config) {
      diagnostics.push("FIREBASE_SERVICE_ACCOUNT_JSON: loaded");
      return { mode: "cert", config: parsed.config, diagnostics };
    }
    diagnostics.push("FIREBASE_SERVICE_ACCOUNT_JSON: invalid JSON");
  }

  if (process.env.GOOGLE_APPLICATION_CREDENTIALS || process.env.GCLOUD_PROJECT) {
    diagnostics.push("application default credentials: selected");
    return { mode: "applicationDefault", diagnostics };
  }

  throw buildFirebaseAdminConfigError(diagnostics.length ? diagnostics : ["no credential source configured"]);
}

function initIfNeeded() {
  if (!admin.apps.length) {
    const credentialSource = getServiceAccountConfig();
    if (credentialSource.mode === "applicationDefault") {
      admin.initializeApp({
        credential: admin.credential.applicationDefault(),
      });
      return;
    }

    const serviceAccount = credentialSource.config;
    if (serviceAccount && serviceAccount.private_key) {
      serviceAccount.private_key = normalizePrivateKey(serviceAccount.private_key);
    }
    admin.initializeApp({
      credential: admin.credential.cert(serviceAccount),
    });
  }
}

/**
 * @param {string} idToken
 * @returns {Promise<import("firebase-admin").auth.DecodedIdToken>}
 */
async function verifyIdToken(idToken) {
  initIfNeeded();
  return admin.auth().verifyIdToken(idToken);
}

module.exports = { verifyIdToken };
