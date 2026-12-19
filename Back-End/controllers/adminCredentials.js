"use strict";

const crypto = require("node:crypto");
const { promisify } = require("node:util");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");

const scrypt = promisify(crypto.scrypt);
const hashOptions = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const hashPattern = /^scrypt\$32768\$8\$3\$([a-f0-9]{32})\$([a-f0-9]{128})$/;
const versionPattern = /^[a-f0-9]{32}$/;

const serviceUnavailable = (res) => {
  res.set("Cache-Control", "no-store, private");
  return res.status(503).json({
    success: false,
    message: "Administrator authentication is temporarily unavailable. Please try again.",
  });
};
const expired = (res) => {
  res.set("Cache-Control", "no-store, private");
  return res.status(401).json({
    success: false,
    code: "ADMIN_SESSION_EXPIRED",
    message: "Session expired or password changed. Please sign in again.",
  });
};

function collection() {
  if (mongoose.connection.readyState !== 1 || !mongoose.connection.db)
    throw new Error("Administrator credential database unavailable.");
  return mongoose.connection.db.collection("admincredentials");
}

function key(username) {
  return "main-admin:" + username;
}

async function readCredential(username, includeHash = false) {
  const record = await collection().findOne(
    { _id: key(username) },
    { projection: { version: 1, passwordChangedAt: 1, ...(includeHash ? { passwordHash: 1 } : {}) } },
  );
  if (record && (!versionPattern.test(record.version || "") ||
    (includeHash && !hashPattern.test(record.passwordHash || ""))))
    throw new Error("Invalid administrator credential record.");
  return record;
}

function credentialMatchesSession(payload, record) {
  // Preserve already-issued admin tokens only until the first in-app password change.
  return record
    ? payload.adminCredentialVersion === record.version
    : payload.adminCredentialVersion === undefined;
}

async function matchesPassword(password, record) {
  if (record) {
    const parts = hashPattern.exec(record.passwordHash);
    if (!parts) throw new Error("Invalid administrator password hash.");
    const derived = await scrypt(password, parts[1], 64, hashOptions);
    return crypto.timingSafeEqual(derived, Buffer.from(parts[2], "hex"));
  }
  // The existing backend environment password is used ONLY before migration.
  const initialPassword = process.env.ADMIN_PASSWORD;
  if (!initialPassword) throw new Error("Initial administrator password is not configured.");
  const digest = (value) => crypto.createHash("sha256").update(value).digest();
  return crypto.timingSafeEqual(digest(password), digest(initialPassword));
}

async function replacePassword(username, previous, newPassword) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = await scrypt(newPassword, salt, 64, hashOptions);
  const fields = {
    passwordHash: "scrypt$32768$8$3$" + salt + "$" + derived.toString("hex"),
    version: crypto.randomBytes(16).toString("hex"),
    passwordChangedAt: new Date(),
  };
  const store = collection();
  if (previous) {
    // Compare-and-swap guards against concurrent changes.
    const result = await store.updateOne(
      { _id: key(username), version: previous.version },
      { $set: fields },
      { writeConcern: { w: "majority" } },
    );
    return result.modifiedCount === 1;
  }
  try {
    // MongoDB's built-in unique _id index protects the initial migration.
    await store.insertOne({ _id: key(username), ...fields }, { writeConcern: { w: "majority" } });
    return true;
  } catch (error) {
    if (error.code === 11000) return false;
    throw error;
  }
}

// Applies only to administrator password operations; other login flows are unchanged.
// Same bounded, process-local approach used by the existing employee controller.
const attempts = new Map();
const windowMs = 15 * 60 * 1000;
function reserveAttempt(req, res, operation, username) {
  const now = Date.now();
  for (const [id, entry] of attempts) {
    if (entry.until <= now) attempts.delete(id);
  }
  const id = JSON.stringify([operation, username, String(req.ip || "")]);
  const entry = attempts.get(id) || { count: 0, until: now + windowMs };
  if (entry.count >= 10 || (!attempts.has(id) && attempts.size >= 10000)) {
    res.set("Retry-After", String(Math.max(1, Math.ceil((entry.until - now) / 1000))));
    res.status(429).json({ success: false, message: "Too many attempts. Please try again later." });
    return null;
  }
  entry.count++;
  attempts.set(id, entry);
  return () => attempts.delete(id);
}

function adminPayload(req, allowLegacyRole = false) {
  const token = /^Bearer\s+(\S+)$/i.exec(req.get("authorization") || "")?.[1];
  if (!token || !process.env.JWT_SECRET || !process.env.ADMIN_USERNAME) return null;
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ["HS256"] });
    if (
      !payload || typeof payload !== "object" ||
      !Number.isFinite(payload.exp) ||
      payload.username !== process.env.ADMIN_USERNAME ||
      (payload.role !== "admin" && !(allowLegacyRole && !payload.role)) ||
      payload.aud || payload.iss
    ) return null;
    return payload;
  } catch {
    return null;
  }
}

// Enforce revocation across the existing API without replacing its authorization logic.
// Non-admin bearer tokens and employee cookie sessions retain their own middleware.
async function guardChangedAdminSessions(req, res, next) {
  if (/^\/auth\/(?:login|tracking\/login)\/?$/i.test(req.path) ||
      /^\/auth\/employee(?:\/|$)/i.test(req.path)) return next();
  const payload = adminPayload(req, true);
  if (!payload) return next();
  try {
    const record = await readCredential(payload.username);
    if (!credentialMatchesSession(payload, record)) return expired(res);
    return next();
  } catch {
    return serviceUnavailable(res);
  }
}

async function getAdminProfile(req, res) {
  res.set("Cache-Control", "no-store, private");
  const payload = adminPayload(req);
  if (!payload) return expired(res);
  try {
    const record = await readCredential(payload.username);
    if (!credentialMatchesSession(payload, record)) return expired(res);
    return res.json({
      success: true,
      user: { username: payload.username, role: "admin" },
      passwordChangedAt: record?.passwordChangedAt || null,
    });
  } catch {
    return serviceUnavailable(res);
  }
}

async function changeAdminPassword(req, res) {
  res.set("Cache-Control", "no-store, private");
  const payload = adminPayload(req);
  if (!payload) return expired(res);
  if (!req.is("application/json"))
    return res.status(415).json({ success: false, message: "JSON request required." });
  const { currentPassword, newPassword, confirmNewPassword } = req.body || {};
  if (
    typeof currentPassword !== "string" || !currentPassword || currentPassword.length > 1024 ||
    typeof newPassword !== "string" || newPassword.length < 12 || newPassword.length > 128 ||
    !newPassword.trim() || newPassword !== confirmNewPassword || newPassword === currentPassword
  ) return res.status(400).json({
    success: false,
    message: "Use a different password of 12–128 characters and confirm it exactly.",
  });

  try {
    const previous = await readCredential(payload.username, true);
    if (!credentialMatchesSession(payload, previous)) return expired(res);
    const clearAttempt = reserveAttempt(req, res, "change-password", payload.username);
    if (!clearAttempt) return;
    if (!await matchesPassword(currentPassword, previous))
      return res.status(400).json({ success: false, message: "Current password is incorrect." });
    if (!await replacePassword(payload.username, previous, newPassword))
      return res.status(409).json({ success: false, message: "Password changed in another session. Sign in again." });

    clearAttempt();
    return res.json({ success: true, message: "Password changed. Please sign in with your new password." });
  } catch {
    return serviceUnavailable(res);
  }
}

module.exports = {
  readCredential, matchesPassword, reserveAttempt, serviceUnavailable,
  guardChangedAdminSessions, getAdminProfile, changeAdminPassword,
};
