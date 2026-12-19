"use strict";
const jwt = require("jsonwebtoken");
const { readCredential, credentialMatchesSession, serviceUnavailable } = require("../controllers/adminCredentials");
const production = process.env.NODE_ENV === "production";
const deny = res => res.status(401).json({
  success: false, code: "ADMIN_SESSION_EXPIRED",
  message: "Please sign in through Main Login.",
});
function security(req, res, next) {
  res.set("Cache-Control", "no-store, private");
  if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) {
    const documentUpload = req.method === "POST" &&
      /^\/months\/\d{4}-\d{2}\/entries\/[a-f0-9]{24}\/documents\/?$/i.test(req.path) && req.is("multipart/form-data");
    const allowed = (
      process.env.IC_ACCOUNTS_ORIGINS ||
      (!production ? "http://localhost:5173,http://127.0.0.1:5173" : "")
    )
      .split(",")
      .map((x) => x.trim());
    const origin = req.get("Origin") || "";
    if (
      !origin || req.get("X-IC-Accounts") !== "1" ||
      (!req.is("application/json") && !documentUpload)
    )
      return res
        .status(403)
        .json({ success: false, message: "Invalid request origin or format." });
    if (allowed.includes(origin)) return next();
    // If no dedicated origins are configured in production, use the existing
    // application CORS allowlist (not an arbitrary Origin or wildcard).
    if (production && !process.env.IC_ACCOUNTS_ORIGINS &&
        typeof req.app?.locals?.employeeOriginCheck === "function") {
      return req.app.locals.employeeOriginCheck(origin, (error, permitted) => {
        if (!error && permitted === true) return next();
        return res.status(403).json({ success: false, message: "Invalid request origin or format." });
      });
    }
    return res.status(403).json({ success: false, message: "Invalid request origin or format." });
  }
  next();
}

// Every Accounts request validates the bearer JWT AND the database credential version.
// Employee Accounts use their existing separate permission-scoped route adapter.
async function auth(req, res, next) {
  const token = /^Bearer\s+(\S+)$/i.exec(req.get("Authorization") || "")?.[1];
  if (!token) return deny(res);
  if (!process.env.JWT_SECRET) return serviceUnavailable(res);
  let claims;
  try {
    claims = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ["HS256"] });
    if (!claims || typeof claims !== "object" || claims.role !== "admin" ||
        !Number.isFinite(claims.exp) || typeof claims.username !== "string" || claims.aud || claims.iss)
      return deny(res);
  } catch { return deny(res); }
  try {
    const credential = await readCredential(claims.username);
    if (!credentialMatchesSession(claims, credential)) return deny(res);
    req.user = { username: credential.username, role: "admin" };
    // Compatibility for existing Accounts controllers and document actor labels.
    // This is a server-verified identity, not a separate persistent session.
    req.icaSession = { username: credential.username, role: "admin" };
    return next();
  } catch { return serviceUnavailable(res); }
}
module.exports = { security, auth };
