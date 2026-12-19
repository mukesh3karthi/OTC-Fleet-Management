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

    const validUsername = process.env.ADMIN_USERNAME;
    const jwtSecret = process.env.JWT_SECRET;

    if (!validUsername || !jwtSecret) {
      console.error("Admin authentication environment variables are missing.");
      return res
        .status(503)
        .json({
          success: false,
          message:
            "Authentication service is not configured. Contact the administrator.",
        });
    }

    // Keep the existing employee sign-in path separate.
    if (username !== validUsername) {
      const employeeAuth = require("./administration/employeeAuthController");
      return employeeAuth.security(req, res, () =>
        employeeAuth.login(req, res, (error) =>
          employeeAuth.error(error, req, res, next),
        ),
      );
    }

    res.set("Cache-Control", "no-store, private");
    const invalid = () => res.status(401).json({
      success: false, message: "Invalid username or password.",
    });
    if (typeof req.body?.password !== "string" || password.length > 1024)
      return invalid();
    const clearAttempt = reserveAttempt(req, res, "login", validUsername);
    if (!clearAttempt) return;

    let credential;
    try {
      credential = await readCredential(validUsername, true);
      if (!await matchesPassword(password, credential)) return invalid();
    } catch {
      return serviceUnavailable(res);
    }

    clearAttempt();
    const token = jwt.sign(
      {
        username: validUsername,
        role: "admin",
        ...(credential ? { adminCredentialVersion: credential.version } : {}),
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

// Dedicated fixed Tracking credentials, supplied via backend environment.
// Never expose TRACKING_PASSWORD through VITE_* or React source files.
const loginTracking = (req, res) => {
  const username = String(req.body?.username || "").trim();
  const password = String(req.body?.password || "");
  if (!username || !password.trim()) {
    return res
      .status(400)
      .json({ success: false, message: "Please enter username and password." });
  }

  const validUsername = process.env.TRACKING_USERNAME;
  const validPassword = process.env.TRACKING_PASSWORD;
  const jwtSecret = process.env.JWT_SECRET;
  if (!validUsername || !validPassword || !jwtSecret) {
    return res
      .status(503)
      .json({
        success: false,
        message: "Tracking authentication is not configured.",
      });
  }

  if (username !== validUsername || password !== validPassword) {
    return res
      .status(401)
      .json({ success: false, message: "Invalid username or password." });
  }

  const token = jwt.sign(
    { username: validUsername, role: "tracking" },
    jwtSecret,
    { expiresIn: "8h" },
  );
  return res
    .status(200)
    .json({
      success: true,
      token,
      user: { username: validUsername, role: "tracking" },
    });
};

const verifyAdminSession = (req, res) => {
  const header = req.get("authorization") || "";
  const match = /^Bearer\s+(\S+)$/i.exec(header);
  if (!match)
    return res
      .status(401)
      .json({ success: false, message: "Authentication required." });

  if (!process.env.JWT_SECRET)
    return res
      .status(503)
      .json({
        success: false,
        message: "Authentication service is not configured.",
      });

  try {
    const decoded = jwt.verify(match[1], process.env.JWT_SECRET, {
      algorithms: ["HS256"],
    });
    if (decoded.role !== "tracking" || typeof decoded.username !== "string") {
      return res
        .status(403)
        .json({ success: false, message: "Access denied." });
    }
    return res
      .status(200)
      .json({
        success: true,
        user: { username: decoded.username, role: "admin" },
      });
  } catch {
    return res
      .status(401)
      .json({
        success: false,
        message: "Session expired or invalid. Please sign in again.",
      });
  }
};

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
  loginTracking,
  verifyAdminSession,
  getAdministrationAccess,
};
