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

function validUsername(username) {
  return typeof username === "string" &&
    /^[A-Za-z][A-Za-z0-9._-]{2,39}$/.test(username) &&
    !/^(OTL-RSV|OTC-RS)/i.test(username);
}

async function readCredential(username, includeHash = false) {
  if (!validUsername(username)) return null;
  const record = await collection().findOne(
    { _id: key(username) },
    { projection: {
      username: 1, role: 1, accountStatus: 1, version: 1, passwordChangedAt: 1,
      ...(includeHash ? { passwordHash: 1 } : {}),
    } },
  );
  if (!record) return null;
  if (
    record.username !== username || record.role !== "admin" ||
    !["Active", "Disabled"].includes(record.accountStatus) ||
    !versionPattern.test(record.version || "") ||
    (includeHash && !hashPattern.test(record.passwordHash || ""))
  ) throw new Error("Administrator credential is not provisioned or invalid.");
  return record;
}

function credentialMatchesSession(payload, record) {
  return Boolean(record && record.accountStatus === "Active" &&
    payload.role === "admin" && payload.username === record.username &&
    payload.adminCredentialVersion === record.version);
}

async function matchesPassword(password, record) {
  if (!record || record.accountStatus !== "Active") return false;
  const parts = hashPattern.exec(record.passwordHash);
  if (!parts) throw new Error("Invalid administrator password hash.");
  const derived = await scrypt(password, parts[1], 64, hashOptions);
  return crypto.timingSafeEqual(derived, Buffer.from(parts[2], "hex"));
}

async function passwordFields(newPassword) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = await scrypt(newPassword, salt, 64, hashOptions);
  return {
    passwordHash: "scrypt$32768$8$3$" + salt + "$" + derived.toString("hex"),
    version: crypto.randomBytes(16).toString("hex"),
    passwordChangedAt: new Date(),
  };
}

async function replacePassword(username, previous, newPassword) {
  // Update the existing account atomically. Never create an account from an HTTP request.
  if (!previous) return false;
  const result = await collection().updateOne(
    { _id: key(username), username, role: "admin", accountStatus: "Active", version: previous.version },
    { $set: await passwordFields(newPassword) },
    { writeConcern: { w: "majority" } },
  );
  return result.modifiedCount === 1;
}

// Offline provisioning only: call from the setup script, never an API route.
async function provisionAdmin(username, password) {
  if (!validUsername(username)) throw new Error("Use a valid non-employee administrator username.");
  if (typeof password !== "string" || password.length < 12 || password.length > 128 || !password.trim())
    throw new Error("Use a password of 12–128 characters.");
  const store = collection();
  const existing = await store.findOne({ _id: key(username) });
  if (existing?.username || existing?.role || existing?.accountStatus)
    throw new Error("Administrator account already provisioned. Use My Profile to change its password.");
  // Preserve the existing key from the prior Admin Profile release; no collection is deleted.
  const fields = {
    username,
    role: "admin",
    accountStatus: "Active",
    ...await passwordFields(password),
  };
  if (existing) {
    if (!versionPattern.test(existing.version || "") || !hashPattern.test(existing.passwordHash || ""))
      throw new Error("Existing legacy administrator record is invalid. Stop and review it.");
    const result = await store.updateOne(
      { _id: key(username), version: existing.version, username: { $exists: false },
        role: { $exists: false }, accountStatus: { $exists: false } },
      { $set: fields },
      { writeConcern: { w: "majority" } },
    );
    if (result.modifiedCount !== 1) throw new Error("Administrator record changed. Retry after reviewing it.");
  } else {
    // The unique _id index prevents duplicate provisioning for the same username.
    await store.insertOne({ _id: key(username), ...fields, createdAt: new Date() },
      { writeConcern: { w: "majority" } });
  }
  return { username, role: "admin", accountStatus: "Active" };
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
  if (!token || !process.env.JWT_SECRET) return null;
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ["HS256"] });
    if (
      !payload || typeof payload !== "object" ||
      !Number.isFinite(payload.exp) ||
      !validUsername(payload.username) ||
      (payload.role !== "admin" && !(allowLegacyRole && (!payload.role || payload.role === "tracking"))) ||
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
  if (/^\/auth\/login\/?$/i.test(req.path) ||
      /^\/auth\/employee(?:\/|$)/i.test(req.path)) return next();
  const payload = adminPayload(req, true);
  if (!payload) return next();
  // Explicitly retire previously issued shared Tracking tokens.
  if (payload.role === "tracking") return expired(res);
  try {
    const record = await readCredential(payload.username);
    // Preserve unrelated legacy module tokens without a role; known old admin tokens are revoked.
    if (!payload.role && !record) return next();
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
  readCredential, matchesPassword, credentialMatchesSession, reserveAttempt, serviceUnavailable, provisionAdmin,
  guardChangedAdminSessions, getAdminProfile, changeAdminPassword,
};
