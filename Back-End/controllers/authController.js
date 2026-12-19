"use strict";

const jwt = require("jsonwebtoken");
const {
  readCredential,
  matchesPassword,
  reserveAttempt,
  serviceUnavailable,
} = require("./adminCredentials");

const login = async (req, res, next) => {
  try {
    const username = String(req.body?.username || "").trim();
    const password = String(req.body?.password || "");

    if (!username && !password)
      return res
        .status(400)
        .json({
          success: false,
          message: "Please enter username and password.",
        });
    if (!username)
      return res
        .status(400)
        .json({ success: false, message: "Please enter username." });
    if (!password)
      return res
        .status(400)
        .json({ success: false, message: "Please enter password." });

    const jwtSecret = process.env.JWT_SECRET;

    let credential;
    try {
      credential = await readCredential(username, true);
    } catch {
      return serviceUnavailable(res);
    }

    // Non-admin accounts keep the exact employee authentication path.
    if (!credential) {
      const employeeAuth = require("./administration/employeeAuthController");
      return employeeAuth.security(req, res, () =>
        employeeAuth.login(req, res, (error) =>
          employeeAuth.error(error, req, res, next),
        ),
      );
    }

    if (!jwtSecret) return serviceUnavailable(res);
    res.set("Cache-Control", "no-store, private");
    const invalid = () => res.status(401).json({
      success: false, message: "Invalid username or password.",
    });
    if (typeof req.body?.password !== "string" || password.length > 1024)
      return invalid();
    const clearAttempt = reserveAttempt(req, res, "login", credential.username);
    if (!clearAttempt) return;

    try {
      if (!await matchesPassword(password, credential)) return invalid();
    } catch {
      return serviceUnavailable(res);
    }

    const validUsername = credential.username;
    clearAttempt();
    const token = jwt.sign(
      {
        username: validUsername,
        role: "admin",
        adminCredentialVersion: credential.version,
      },
      jwtSecret,
      { expiresIn: "1d" },
    );

    return res
      .status(200)
      .json({
        success: true,
        message: "Login successful.",
        token,
        user: { username: validUsername },
      });
  } catch (error) {
    console.error("Admin login error:", error.message);
    return res
      .status(500)
      .json({ success: false, message: "Unable to login. Please try again." });
  }
};

// Existing verification URL now accepts only a current database administrator session.
const { getAdminProfile: verifyAdminSession } = require("./adminCredentials");

// Step 01: read-only administration access, after existing tripAccess verification.
const getAdministrationAccess = (req, res) => {
  res.set("Cache-Control", "no-store, private");
  if (req.user?.role !== "admin")
    return res
      .status(403)
      .json({ success: false, message: "Administrator access required." });
  const token = /^Bearer\s+(\S+)$/i.exec(req.get("authorization") || "")?.[1];
  const expiresAt = jwt.decode(token)?.exp * 1000;
  if (!Number.isFinite(expiresAt) || expiresAt <= Date.now())
    return res
      .status(401)
      .json({ success: false, message: "Session expired or invalid." });
  return res.json({
    success: true,
    user: { username: req.user.username, role: "admin" },
    expiresAt,
    permissions: { humanResources: true, accessManagement: true },
  });
};

module.exports = {
  login,
  verifyAdminSession,
  getAdministrationAccess,
};
