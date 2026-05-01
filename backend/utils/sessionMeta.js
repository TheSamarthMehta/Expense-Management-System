const https = require("https");

function parseDeviceName(userAgent) {
  try {
    const UAParser = require("ua-parser-js");
    const ua = new UAParser(String(userAgent || ""));
    const b = ua.getBrowser();
    const os = ua.getOS();
    const name = [b.name, os.name].filter(Boolean).join(" on ") || "Unknown device";
    return name.slice(0, 120);
  } catch {
    return "Unknown device";
  }
}

function lookupIpLocation(ip) {
  return new Promise((resolve) => {
    const clean = String(ip || "")
      .replace(/^::ffff:/, "")
      .trim();
    if (!clean || clean === "127.0.0.1" || clean === "::1" || clean.startsWith("192.168.") || clean.startsWith("10.")) {
      resolve("Local network");
      return;
    }
    const url = `http://ip-api.com/json/${encodeURIComponent(clean)}?fields=status,city,countryCode`;
    const req = https.get(url, { timeout: 4000 }, (res) => {
      let data = "";
      res.on("data", (c) => {
        data += c;
      });
      res.on("end", () => {
        try {
          const j = JSON.parse(data);
          if (j.status === "success" && (j.city || j.countryCode)) {
            resolve([j.city, j.countryCode].filter(Boolean).join(", "));
          } else {
            resolve("Unknown");
          }
        } catch {
          resolve("Unknown");
        }
      });
    });
    req.on("error", () => resolve("Unknown"));
    req.on("timeout", () => {
      req.destroy();
      resolve("Unknown");
    });
  });
}

async function enrichSessionMeta(req) {
  const userAgent = String(req.headers["user-agent"] || "").slice(0, 400);
  const ip = String(req.ip || req.socket?.remoteAddress || "").slice(0, 64);
  const deviceName = parseDeviceName(userAgent);
  const location = await lookupIpLocation(ip);
  return { userAgent, ip, device: "", deviceName, location };
}

module.exports = { parseDeviceName, lookupIpLocation, enrichSessionMeta };
