const path = require("path");
require("dotenv").config({ path: path.join(__dirname, ".env") });

/**
 * Cloudinary's SDK reads CLOUDINARY_URL at require-time and throws if the value
 * is set but does not start with "cloudinary://". Normalize common .env issues
 * (BOM, quotes, whitespace); drop invalid values so the app can still boot.
 */
function normalizeCloudinaryEnv() {
  const raw = process.env.CLOUDINARY_URL;
  if (raw === undefined || raw === "") return;
  let u = String(raw).trim();
  if (u.charCodeAt(0) === 0xfeff) u = u.slice(1).trim();
  if (
    (u.startsWith('"') && u.endsWith('"')) ||
    (u.startsWith("'") && u.endsWith("'"))
  ) {
    u = u.slice(1, -1).trim();
  }
  if (!u.toLowerCase().startsWith("cloudinary://")) {
    console.warn(
      "[env] CLOUDINARY_URL must begin with cloudinary:// — removing invalid value. Avatar uploads will be disabled until it is fixed."
    );
    delete process.env.CLOUDINARY_URL;
    return;
  }
  process.env.CLOUDINARY_URL = u;
}
normalizeCloudinaryEnv();

const express = require("express");
const cors = require("cors");
const cookieParser = require("cookie-parser");
const helmet = require("helmet");
const { existsSync } = require("fs");
const http = require("http");
const { db } = require("./db/db");
const { createSocketServer } = require("./socket/io");

const app = express();
const httpServer = http.createServer(app);
const io = createSocketServer(httpServer);
app.locals.io = io;
const PORT = process.env.PORT || 5000;

const clientOrigin = process.env.CLIENT_URL || "http://localhost:5173";
const allowedOrigins = new Set(
  (process.env.CLIENT_URLS || clientOrigin)
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean)
);
const isProduction = process.env.NODE_ENV === "production";

if (isProduction) {
  // Required for secure cookies behind reverse proxies (Render, Railway, Nginx, etc).
  app.set("trust proxy", 1);
}

function validateRequiredEnv() {
  const missing = [];
  if (!process.env.MONGO_URI) missing.push("MONGO_URI");
  if (!process.env.JWT_ACCESS_SECRET && !process.env.JWT_SECRET) {
    missing.push("JWT_ACCESS_SECRET (or JWT_SECRET)");
  }
  if (isProduction && allowedOrigins.size === 0) {
    missing.push("CLIENT_URLS (or CLIENT_URL)");
  }
  if (missing.length > 0) {
    throw new Error(`Missing required environment variables: ${missing.join(", ")}`);
  }
}

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: "cross-origin" },
    crossOriginOpenerPolicy: { policy: "same-origin-allow-popups" },
  })
);
app.use(express.json({ limit: "2mb" }));
app.use(cookieParser());
app.use(
  cors({
    origin(origin, callback) {
      if (!origin) {
        callback(null, true);
        return;
      }
      if (!isProduction) {
        // Dev: allow dynamic host/IP origins so LAN testing works from any network.
        callback(null, true);
        return;
      }
      if (allowedOrigins.has(origin)) {
        callback(null, true);
        return;
      }
      callback(new Error(`CORS blocked for origin: ${origin}`));
    },
    credentials: true,
  })
);

app.use("/api/v1", require("./routes/transactions"));

const { respondHttpError } = require("./utils/errorResponder");
app.use((err, req, res, next) => {
  if (res.headersSent) {
    next(err);
    return;
  }
  if (!String(req.originalUrl || "").startsWith("/api")) {
    next(err);
    return;
  }
  respondHttpError(res, req, err);
});

app.use("/api/v1", (req, res) => {
  res.status(404).json({
    message: "Not found",
    method: req.method,
    path: req.originalUrl,
  });
});

const frontendBuild = path.join(__dirname, "./frontend/build");
if (existsSync(frontendBuild)) {
  app.use(express.static(frontendBuild));
  app.get("*", (req, res, next) => {
    if (req.path.startsWith("/api")) return next();
    const indexHtml = path.join(frontendBuild, "index.html");
    if (existsSync(indexHtml)) {
      return res.sendFile(indexHtml);
    }
    next();
  });
}

const server = () => {
  validateRequiredEnv();
  db();
  httpServer.listen(PORT, () => {
    console.log(`Listening on port ${PORT}`);
    console.log(`  CORS origin(s): ${Array.from(allowedOrigins).join(", ") || clientOrigin}`);
    console.log("  GET  /api/v1/health");
    console.log("  POST /api/v1/auth/register | login | refresh-token | logout");
  });
};

server();

module.exports = app;
