"use strict";
// Employee-only sessions never issue a main administrator or module JWT.
const crypto = require("crypto");
const { promisify } = require("util");
const mongoose = require("mongoose");
const { Employee, EmployeeCredential } = require("../../models/administration/Employee");
const {
  Role,
  registry,
  validatePermissions,
} = require("../../models/administration/Role");
const { EmployeePermission } = require("../../models/administration/EmployeePermission");
const scrypt = promisify(crypto.scrypt);
const production = process.env.NODE_ENV === "production";
const cookie = production ? "__Secure-otc_employee" : "otc_employee";
const options = {
  httpOnly: true,
  secure: production,
  sameSite: "strict",
  path: "/api/auth/employee",
};
const intercartingOptions = { ...options, path: "/api/intercarting" };
const tripOrdersOptions = { ...options, path: "/api/triporders" };
const ownVehicleOptions = { ...options, path: "/api/ownvehicles" };
const lifetime = 8 * 60 * 60 * 1000;
const idle = 30 * 60 * 1000;
const hash = (value) => crypto.createHash("sha256").update(value).digest("hex");
const isEmploymentEligible = (employee) =>
  !["resigned", "exited", "terminated"].includes(
    String(employee?.employmentStatus || "").trim().toLowerCase(),
  );
// The built-in _id index supplies uniqueness. No existing collection/index migration.
const Session =
  mongoose.models.EmployeeSession ||
  mongoose.model(
    "EmployeeSession",
    new mongoose.Schema(
      {
        _id: String,
        employeeId: { type: mongoose.Schema.Types.ObjectId, required: true },
        credentialVersion: Number,
        expiresAt: Date,
        lastActivity: Date,
      },
      { collection: "employeesessions", autoCreate: false, autoIndex: false },
    ),
  );
const attempts = new Map();
const wrap = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);
const invalid = (res) =>
  res
    .status(401)
    .json({
      success: false,
      message: "Invalid employee code or password, or account unavailable.",
    });
const clearCookies = (res) => {
  res.clearCookie(cookie, options);
  res.clearCookie(cookie, intercartingOptions);
  res.clearCookie(cookie, tripOrdersOptions);
  res.clearCookie(cookie, ownVehicleOptions);
};
function security(req, res, next) {
  res.set("Cache-Control", "no-store, private");
  if (req.method === "GET") return next();
  const origin = req.get("Origin");
  const orderUpload =
    /^\/key-account\/orders(?:\/|$)/.test(req.path) &&
    req.is("multipart/form-data");
  const accountsUpload = req.method === "POST" && req.is("multipart/form-data") &&
    /^\/ic-accounts\/months\/\d{4}-\d{2}\/entries\/[a-f0-9]{24}\/documents\/?$/i.test(req.path);
  const bodylessCraneDelete =
    req.method === "DELETE" &&
    /^\/key-account\/orders\/[a-f0-9]{24}\/crane-documents\/[^/]+\/?$/i.test(req.path) &&
    !req.headers["transfer-encoding"] &&
    Number(req.headers["content-length"] || 0) === 0;
  const bodylessOwnVehicleDelete =
    req.baseUrl === "/api/ownvehicles" &&
    req.method === "DELETE" &&
    /^\/\d+\/?$/i.test(req.path) &&
    !req.headers["transfer-encoding"] &&
    Number(req.headers["content-length"] || 0) === 0;
  const bodylessIntercartingDelete =
    req.baseUrl === "/api/intercarting" &&
    req.method === "DELETE" &&
    /^\/\d+\/?$/i.test(req.path) &&
    !req.headers["transfer-encoding"] &&
    Number(req.headers["content-length"] || 0) === 0;
  const ownVehicleUpload =
    req.baseUrl === "/api/ownvehicles" &&
    req.is("multipart/form-data") &&
    ((req.method === "POST" && req.path === "/") ||
      (req.method === "PUT" &&
        /^\/\d+(?:\/documents)?\/?$/i.test(req.path)));
  const trackingUpload =
    req.baseUrl === "/api/triporders" &&
    req.is("multipart/form-data") &&
    ((req.method === "POST" && /\/crane-documents\/?$/.test(req.path)) ||
      (req.method === "PUT" &&
        /\/(?:lr|pod|ewayBill|crane-trips\/[^/]+\/(?:pod|[^/]+))\/?$/i.test(
          req.path,
        )));
  const hrEmployeeUpload =
    req.is("multipart/form-data") &&
    req.method === "POST" &&
    /^\/human-resources\/employees\/[a-f0-9]{24}\/documents\/?$/i.test(
      req.path,
    );
  if (
    !origin ||
    (!req.is("application/json") &&
      !orderUpload &&
      !accountsUpload &&
      !ownVehicleUpload &&
      !trackingUpload &&
      !hrEmployeeUpload &&
      !bodylessCraneDelete &&
      !bodylessOwnVehicleDelete &&
      !bodylessIntercartingDelete)
  )
    return res
      .status(403)
      .json({ success: false, message: "Invalid request origin or format." });
  // Reuse the application's existing trusted-origin policy; CORS alone is not CSRF protection.
  req.app.locals.employeeOriginCheck(origin, (error, allowed) => {
    if (error || !allowed)
      return res
        .status(403)
        .json({ success: false, message: "Invalid request origin." });
    next();
  });
}
async function matches(password, encoded) {
  const valid = /^scrypt\$32768\$8\$3\$[a-f0-9]{32}\$[a-f0-9]{128}$/.test(
    encoded || "",
  );
  const parts = (
    valid
      ? encoded
      : "scrypt$32768$8$3$" + "0".repeat(32) + "$" + "0".repeat(128)
  ).split("$");
  const derived = await scrypt(password, parts[4], 64, {
    N: 32768,
    r: 8,
    p: 3,
    maxmem: 64 * 1024 * 1024,
  });
  return crypto.timingSafeEqual(derived, Buffer.from(parts[5], "hex")) && valid;
}
async function resolveEmployeeAccess(employee, credential, directConfig, session) {
  const config =
    directConfig === undefined
      ? await EmployeePermission.findOne({ employeeId: employee._id }).lean()
      : directConfig;
  let role = null;
  if (!config && /^[a-f0-9]{24}$/i.test(employee.assignedRole || "")) {
    let roleQuery = Role.findById(employee.assignedRole);
    if (session) roleQuery = roleQuery.session(session);
    role = await roleQuery.lean();
  }
  let permissions = [];
  if (config) {
    try {
      permissions = validatePermissions(config.permissions, { legacy: config.permissionVersion !== 2 });
    } catch {
      /* Invalid direct configurations fail closed without role fallback. */
    }
  } else if (role?.status === "Active") {
    try {
      permissions = validatePermissions(role.permissions, { legacy: true });
    } catch {
      /* Invalid legacy records fail closed. */
    }
  }
  // Both entry points include issue report views. Only Movement Entry
  // automatically includes In & Out. Do not modify stored permissions.
  const canViewMovementEntry = permissions.includes("intercarting.movementEntry.view");
  const canViewIntercartingDashboard = permissions.includes("intercarting.dashboard.view");
  const intercartingReportViews = [
    ...(canViewMovementEntry || canViewIntercartingDashboard
      ? ["intercarting.maintenanceReports.view", "intercarting.absentReports.view"]
      : []),
    ...(canViewMovementEntry ? ["intercarting.inOutReports.view"] : []),
  ];
  const effectivePermissions =
    credential.accountStatus === "Active" &&
    credential.mustChangePassword === false
      ? [...new Set([...permissions, ...intercartingReportViews])].sort()
      : [];
  return {
    directConfig: config,
    role,
    permissions,
    effectivePermissions,
    permissionSource: config ? "individual" : role ? "role" : "none",
  };
}
async function publicEmployee(employee, credential) {
  const access = await resolveEmployeeAccess(employee, credential);
  const role = access.role;
  const accessibleModules = registry
    .filter(
      (module) =>
        !module.key.startsWith("accessManagement.roles") &&
        !module.key.startsWith("accessManagement.employeePermissions") &&
        access.effectivePermissions.includes(module.key + ".view"),
    )
    .map((module) => ({
      key: module.key,
      name: module.name,
      parent: module.parent,
    }));
  return {
    id: String(employee._id),
    employeeCode: employee.employeeCode,
    employeeName: employee.employeeName,
    designation: employee.designation,
    department: employee.department || "",
    employmentStatus: employee.employmentStatus || "",
    accountStatus: credential.accountStatus,
    assignedRole: employee.assignedRole || null,
    roleName: role?.name || "Unassigned",
    roleStatus: role?.status || "Unavailable",
    permissionSource: access.permissionSource,
    accessConfigured: Boolean(access.directConfig),
    accessStatus: access.directConfig
      ? "Configured"
      : role?.status === "Active"
        ? "Legacy Role"
        : "Pending",
    effectivePermissions: access.effectivePermissions,
    authorizedModules: accessibleModules,
    mustChangePassword: credential.mustChangePassword !== false,
  };
}
const login = wrap(async (req, res) => {
  const code =
    typeof req.body?.username === "string"
      ? req.body.username.trim().toUpperCase()
      : "";
  const password = req.body?.password;
  if (
    code.length > 40 ||
    !/^(OTL-RSV|OTC-RS)[A-Z0-9-]+$/.test(code) ||
    typeof password !== "string" ||
    !password ||
    password.length > 128
  )
    return invalid(res);
  const now = Date.now();
  for (const [key, entry] of attempts)
    if (entry.until <= now) attempts.delete(key);
  const key = hash(String(req.ip) + ":" + code);
  const ipKey = hash(String(req.ip));
  for (const [bucket, limit] of [
    [key, 10],
    [ipKey, 100],
  ]) {
    const entry = attempts.get(bucket) || {
      count: 0,
      until: now + 15 * 60 * 1000,
    };
    if (entry.count >= limit || attempts.size >= 10000)
      return res
        .status(429)
        .json({
          success: false,
          message: "Too many attempts. Please try again later.",
        });
    entry.count++;
    attempts.set(bucket, entry);
  }
  const employee = await Employee.findOne({ employeeCode: code })
    .collation({ locale: "en", strength: 2 })
    .lean();
  const credential = employee
    ? await EmployeeCredential.findOne({ employeeId: employee._id })
        .select("+passwordHash")
        .lean()
    : null;
  const correct = await matches(password, credential?.passwordHash);
  if (
    !correct ||
    !credential?.generatedAt ||
    credential.accountStatus !== "Active" ||
    !isEmploymentEligible(employee)
  )
    return invalid(res);
  const identity = await publicEmployee(employee, credential);
  const token = crypto.randomBytes(32).toString("hex");
  const expiresAt = new Date(now + lifetime);
  await Session.create({
    _id: hash(token),
    employeeId: employee._id,
    credentialVersion: credential.generationVersion,
    expiresAt,
    lastActivity: new Date(now),
  });
  attempts.delete(key);
  res.cookie(cookie, token, { ...options, maxAge: lifetime });
  res.cookie(cookie, token, { ...intercartingOptions, maxAge: lifetime });
  res.cookie(cookie, token, { ...tripOrdersOptions, maxAge: lifetime });
  res.cookie(cookie, token, { ...ownVehicleOptions, maxAge: lifetime });
  return res.json({
    success: true,
    authentication: "employee",
    employee: identity,
    expiresAt,
    idleExpiresAt: new Date(now + idle),
  });
});
const auth = wrap(async (req, res, next) => {
  const token = (req.headers.cookie || "")
    .split(";")
    .map((value) => value.trim())
    .find((value) => value.startsWith(cookie + "="))
    ?.slice(cookie.length + 1);
  const deny = () => {
    clearCookies(res);
    return res
      .status(401)
      .json({
        success: false,
        message: "Employee session expired. Please sign in again.",
      });
  };
  if (!/^[a-f0-9]{64}$/.test(token || "")) return deny();
  const now = new Date();
  const session = await Session.findOne({
    _id: hash(token),
    expiresAt: { $gt: now },
    lastActivity: { $gt: new Date(+now - idle) },
  }).lean();
  if (!session) return deny();
  const [employee, credential] = await Promise.all([
    Employee.findById(session.employeeId).lean(),
    EmployeeCredential.findOne({ employeeId: session.employeeId }).lean(),
  ]);
  if (
    !employee ||
    !credential?.generatedAt ||
    credential.accountStatus !== "Active" ||
    !isEmploymentEligible(employee) ||
    credential.generationVersion !== session.credentialVersion
  )
    return deny();
  req.employeeSession = session;
  req.employeeIdentity = employee;
  req.employeeCredential = credential;
  // Resolve the current assignment and role for every request, never from browser storage.
  req.employeeAccess = await publicEmployee(employee, credential);
  next();
});
const session = (req, res) =>
  res.json({
    success: true,
    employee: req.employeeAccess,
    expiresAt: req.employeeSession.expiresAt,
    idleExpiresAt: new Date(+new Date(req.employeeSession.lastActivity) + idle),
  });
const activity = wrap(async (req, res) => {
  const now = new Date();
  await Session.updateOne(
    { _id: req.employeeSession._id },
    { $max: { lastActivity: now } },
  );
  req.employeeSession.lastActivity = now;
  return session(req, res);
});
const welcome = (req, res) => {
  if (req.employeeCredential.mustChangePassword !== false)
    return res
      .status(403)
      .json({
        success: false,
        code: "PASSWORD_CHANGE_REQUIRED",
        message: "Change your temporary password before continuing.",
      });
  return session(req, res);
};
const changePassword = wrap(async (req, res) => {
  const { currentPassword, newPassword, confirmNewPassword } = req.body || {};
  if (
    typeof currentPassword !== "string" ||
    currentPassword.length > 128 ||
    typeof newPassword !== "string" ||
    newPassword.length < 12 ||
    newPassword.length > 128 ||
    newPassword !== confirmNewPassword ||
    newPassword === currentPassword
  )
    return res
      .status(400)
      .json({
        success: false,
        message:
          "Use a different password of 12–128 characters and confirm it exactly.",
      });
  const credential = await EmployeeCredential.findOne({
    employeeId: req.employeeIdentity._id,
  })
    .select("+passwordHash")
    .lean();
  if (!credential || !(await matches(currentPassword, credential.passwordHash)))
    return invalid(res);
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = await scrypt(newPassword, salt, 64, {
    N: 32768,
    r: 8,
    p: 3,
    maxmem: 64 * 1024 * 1024,
  });
  const updated = await EmployeeCredential.updateOne(
    {
      _id: credential._id,
      accountStatus: "Active",
      generationVersion: req.employeeSession.credentialVersion,
      passwordHash: credential.passwordHash,
    },
    {
      $set: {
        passwordHash:
          "scrypt$32768$8$3$" + salt + "$" + derived.toString("hex"),
        mustChangePassword: false,
      },
      $inc: { generationVersion: 1 },
    },
  );
  if (updated.modifiedCount !== 1)
    return res
      .status(409)
      .json({
        success: false,
        message: "Credentials changed. Please sign in again.",
      });
  // Version binding immediately invalidates every old employee session, including this one.
  // Require a fresh login with the new password; no administrator/module session is touched.
  clearCookies(res);
  return res.json({
    success: true,
    message: "Password changed. Sign in with your new password.",
  });
});
const logout = wrap(async (req, res) => {
  const token = (req.headers.cookie || "")
    .split(";")
    .map((value) => value.trim())
    .find((value) => value.startsWith(cookie + "="))
    ?.slice(cookie.length + 1);
  if (/^[a-f0-9]{64}$/.test(token || ""))
    await Session.updateOne(
      { _id: hash(token) },
      { $set: { expiresAt: new Date(0) } },
    );
  clearCookies(res);
  return res.json({ success: true });
});
const revokeEmployeeSessions = (employeeId) =>
  Session.deleteMany({ employeeId });
const error = (err, req, res, next) => {
  if (res.headersSent) return next(err);
  console.error("Employee authentication failure:", err.name);
  return res
    .status(500)
    .json({
      success: false,
      message:
        "Employee authentication is temporarily unavailable. Please try again.",
    });
};
module.exports = {
  security,
  login,
  auth,
  session,
  activity,
  welcome,
  changePassword,
  logout,
  error,
  resolveEmployeeAccess,
  revokeEmployeeSessions,
};
