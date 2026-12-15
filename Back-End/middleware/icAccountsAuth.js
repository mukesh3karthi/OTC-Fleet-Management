const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const Session = require("../models/icaccounts/ICAccountSession");
const production = process.env.NODE_ENV === "production";
const cookie = production ? "__Host-ica_session" : "ica_session";
const options = {
  httpOnly: true,
  secure: production,
  sameSite: "strict",
  path: "/",
};
const hash = (s) => crypto.createHash("sha256").update(s).digest("hex");
const secret = () => process.env.IC_ACCOUNTS_JWT_SECRET;
const ready = () =>
  Boolean(
    secret()?.length >= 32 &&
    secret() !== process.env.JWT_SECRET &&
    process.env.IC_ACCOUNTS_USERNAME &&
    /^([a-f0-9]{32}):([a-f0-9]{128})$/.test(
      process.env.IC_ACCOUNTS_PASSWORD_HASH || "",
    ),
  );
const wrap = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);
const deny = (res) =>
  res
    .status(401)
    .json({ success: false, message: "Please sign in to IC Accounts." });
function security(req, res, next) {
  res.set("Cache-Control", "no-store, private");
  if (!ready())
    return res
      .status(503)
      .json({
        success: false,
        message: "Accounts authentication is not configured.",
      });
  if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) {
    const documentUpload = req.method === "POST" &&
      /^\/months\/\d{4}-\d{2}\/entries\/[a-f0-9]{24}\/documents\/?$/i.test(req.path) && req.is("multipart/form-data");
    const allowed = (
      process.env.IC_ACCOUNTS_ORIGINS ||
      (!production ? "http://localhost:5173,http://127.0.0.1:5173" : "")
    )
      .split(",")
      .map((x) => x.trim());
    if (
      !allowed.includes(req.get("Origin") || "") ||
      req.get("X-IC-Accounts") !== "1" ||
      (!req.is("application/json") && !documentUpload)
    )
      return res
        .status(403)
        .json({ success: false, message: "Invalid request origin or format." });
  }
  next();
}
const auth = wrap(async (req, res, next) => {
  const unauthenticated = () =>
    req.method === "POST" && req.path === "/auth/logout" ? next() : deny(res);
  const token = (req.headers.cookie || "")
    .split(";")
    .map((x) => x.trim())
    .find((x) => x.startsWith(cookie + "="))
    ?.slice(cookie.length + 1);
  let claims;
  try {
    claims = jwt.verify(token, secret(), {
      algorithms: ["HS256"],
      issuer: "otc-ic-accounts",
      audience: "ic-accounts",
    });
  } catch {
    return unauthenticated();
  }
  if (
    claims.role !== "icaccounts" ||
    claims.sub !== process.env.IC_ACCOUNTS_USERNAME ||
    typeof claims.jti !== "string"
  )
    return unauthenticated();
  const now = new Date();
  const query = {
    sid: hash(claims.jti),
    username: claims.sub,
    expiresAt: { $gt: now },
    lastActivity: { $gt: new Date(+now - 900000) },
  };
  const passive = req.path === "/auth/session";
  const session = passive
    ? await Session.findOne(query)
    : await Session.findOneAndUpdate(
        query,
        { $max: { lastActivity: now } },
        { new: true },
      );
  if (!session) return unauthenticated();
  req.icaSession = session;
  next();
});
module.exports = { security, auth, wrap, cookie, options, hash, secret };
