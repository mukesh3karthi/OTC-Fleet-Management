"use strict";
const crypto = require("crypto");
const { promisify } = require("util");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const { Employee, EmployeeCredential, EmployeeAudit } = require("../../models/administration/Employee");
const { Role } = require("../../models/administration/Role");
const scrypt = promisify(crypto.scrypt);
const coreFields = ["employeeCode", "employeeName", "designation"];
const profileFields = [...coreFields, "department", "officialEmail", "dateOfJoining", "branchOffice", "siteLocation", "employmentType", "reportingManager", "confirmationDate", "employmentStatus", "workLocation", "highestQualification", "totalExperience", "previousCompany", "previousDesignation", "remarks"];
const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const wrap = handler => async (req, res) => {
  try { res.json({ success: true, ...await handler(req) }); }
  catch (error) {
    if (error.code === 11000) return res.status(409).json({ success: false, message: "Employee Code already exists. Refresh and retry; existing records were not overwritten." });
    if (error.name === "VersionError") return res.status(409).json({ success: false, message: "Employee changed. Refresh before saving again." });
    if (error.name === "ValidationError") return res.status(400).json({ success: false, message: "Check the supplied employee fields. Only Employee Code, Employee Name and Designation are mandatory." });
    if (!error.status) console.error("Employee management request failed", { name: error.name, code: error.code });
    res.status(error.status || 500).json({ success: false, message: error.status ? error.message : "Unable to complete employee management request. Please retry." });
  }
};
const code = value => String(value || "").trim().toUpperCase();
function profile(input, importing = false) {
  if (!input || typeof input !== "object" || Array.isArray(input)) fail(400, "Invalid employee details.");
  const allowed = importing ? coreFields : profileFields;
  for (const field of Object.keys(input)) if (!allowed.includes(field) && field !== "version") fail(400, "Field is not available for credential-management access: " + field);
  const result = {};
  for (const field of allowed) {
    if (!Object.hasOwn(input, field)) continue;
    const value = input[field];
    if (value != null && !["string", "number"].includes(typeof value)) fail(400, "Invalid value for " + field + ".");
    result[field] = value == null || String(value).trim() === "" ? null : String(value).trim();
  }
  result.employeeCode = code(result.employeeCode);
  for (const field of coreFields) if (!result[field]) fail(400, "Employee Code, Employee Name and Designation are required.");
  if (!/^(OTL-RSV|OTC-RS)[A-Z0-9-]+$/.test(result.employeeCode) || result.employeeCode.length > 40) fail(400, "Use the existing OTL-RSV or OTC-RS Employee Code format.");
  if (result.totalExperience != null) {
    result.totalExperience = Number(result.totalExperience);
    if (!Number.isFinite(result.totalExperience) || result.totalExperience < 0 || result.totalExperience > 80) fail(400, "Enter valid total experience between 0 and 80 years, or leave it blank.");
  }
  return result;
}
const id = value => {
  if (typeof value !== "string" || !/^[a-f\d]{24}$/i.test(value)) fail(400, "Invalid employee ID.");
  return value.toLowerCase();
};
const safeCredential = credential => ({
  credentialStatus: credential?.generatedAt ? "Created" : "Pending",
  accountStatus: credential?.accountStatus || "Inactive",
  generatedAt: credential?.generatedAt || null,
  mustChangePassword: credential?.mustChangePassword !== false,
  credentialVersion: credential?.generationVersion ?? 0,
});
const publicEmployee = (employee, credential, details = true) => ({
  id: String(employee._id), ...Object.fromEntries((details ? profileFields : [...coreFields, "department"]).map(field => [field, employee[field] ?? null])),
  username: employee.employeeCode, version: employee.__v, ...safeCredential(credential),
  assignedRole: employee.assignedRoleName || employee.assignedRole || "Unassigned",
});
async function attachRoleNames(employees) {
  const ids = employees.map(employee => employee.assignedRole).filter(value => typeof value === "string" && /^[a-f\d]{24}$/i.test(value));
  if (!ids.length) return;
  const roles = await Role.find({ _id: { $in: ids } }).select("name").lean();
  const names = new Map(roles.map(role => [String(role._id), role.name]));
  for (const employee of employees) employee.assignedRoleName = names.get(employee.assignedRole);
}
const audit = (req, employeeId, action, fields, session) => EmployeeAudit.create([{ employeeId, actor: req.user.username, action, fields }], { session });
const transaction = async handler => {
  const session = await mongoose.startSession();
  try { return await session.withTransaction(() => handler(session)); }
  finally { await session.endSession(); }
};

exports.list = wrap(async req => {
  const query = {};
  const search = String(req.query.search || "").trim().slice(0, 160);
  if (search) {
    const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    query.$or = ["employeeCode", "employeeName", "designation", "department"].map(field => ({ [field]: { $regex: escaped, $options: "i" } }));
  }
  if (req.query.designation) query.designation = String(req.query.designation).slice(0, 120);
  const credentialFilter = {};
  if (req.query.credentialStatus) {
    if (!["Created", "Pending"].includes(req.query.credentialStatus)) fail(400, "Invalid credential filter.");
    credentialFilter.generatedAt = req.query.credentialStatus === "Created" ? { $ne: null } : null;
  }
  if (req.query.accountStatus) {
    if (!["Active", "Inactive"].includes(req.query.accountStatus)) fail(400, "Invalid account filter.");
    credentialFilter.accountStatus = req.query.accountStatus;
  }
  if (Object.keys(credentialFilter).length) query._id = { $in: await EmployeeCredential.find(credentialFilter).distinct("employeeId") };
  const page = Math.max(1, parseInt(req.query.page, 10) || 1), limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 50));
  const [employees, total, totalEmployees, credentialsCreated, activeAccounts, designations] = await Promise.all([
    Employee.find(query).sort({ employeeCode: 1 }).collation({ locale: "en", numericOrdering: true }).skip((page - 1) * limit).limit(limit).lean(),
    Employee.countDocuments(query), Employee.countDocuments(),
    EmployeeCredential.countDocuments({ generatedAt: { $ne: null } }),
    EmployeeCredential.countDocuments({ accountStatus: "Active" }), Employee.distinct("designation"),
  ]);
  const credentials = await EmployeeCredential.find({ employeeId: { $in: employees.map(e => e._id) } }).lean();
  const byId = new Map(credentials.map(c => [String(c.employeeId), c]));
  await attachRoleNames(employees);
  return { employees: employees.map(e => publicEmployee(e, byId.get(String(e._id)), false)), total, page, limit,
    stats: { totalEmployees, credentialsCreated, pendingCredentials: totalEmployees - credentialsCreated, activeAccounts, inactiveAccounts: totalEmployees - activeAccounts },
    designations: designations.sort(), employeeSignInEnabled: false, sensitiveDataEnabled: false };
});
exports.get = wrap(async req => {
  const employee = await Employee.findById(id(req.params.id)).lean();
  if (!employee) fail(404, "Employee not found.");
  await attachRoleNames([employee]);
  return { employee: publicEmployee(employee, await EmployeeCredential.findOne({ employeeId: employee._id }).lean()), sensitiveDataEnabled: false, employeeSignInEnabled: false };
});
exports.create = wrap(async req => {
  const data = profile(req.body);
  return transaction(async session => {
    const [employee] = await Employee.create([data], { session });
    const [credential] = await EmployeeCredential.create([{ employeeId: employee._id }], { session });
    await audit(req, employee._id, "Created", Object.keys(data), session);
    return { employee: publicEmployee(employee, credential) };
  });
});
exports.update = wrap(async req => {
  const data = profile(req.body);
  if (!Number.isInteger(req.body.version) || req.body.version < 0) fail(400, "Refresh employee details before editing.");
  return transaction(async session => {
    const employee = await Employee.findById(id(req.params.id)).session(session);
    if (!employee) fail(404, "Employee not found.");
    if (employee.__v !== req.body.version) fail(409, "Employee changed. Refresh before saving again.");
    employee.set(data); await employee.save({ session });
    await audit(req, employee._id, "Updated", Object.keys(data), session);
    return { employee: publicEmployee(employee, await EmployeeCredential.findOne({ employeeId: employee._id }).session(session)) };
  });
});

function importRows(input) {
  if (!Array.isArray(input) || !input.length || input.length > 1000) fail(400, "Import between 1 and 1000 employee rows.");
  if (input.some(row => !row || typeof row !== "object" || Array.isArray(row) || coreFields.some(field => row[field] != null && !["string", "number"].includes(typeof row[field])))) fail(400, "Invalid employee import row.");
  return input.map(row => ({ employeeCode: code(row.employeeCode), employeeName: String(row.employeeName || "").trim(), designation: String(row.designation || "").trim() }));
}
const digest = rows => crypto.createHash("sha256").update(JSON.stringify(rows)).digest("hex");
exports.previewImport = wrap(async req => {
  const rows = importRows(req.body?.rows), seen = new Set();
  const existing = new Set((await Employee.find({ employeeCode: { $in: rows.map(row => row.employeeCode) } }).collation({ locale: "en", strength: 2 }).distinct("employeeCode")).map(code));
  const ready = [], preview = [];
  for (let index = 0; index < rows.length; index++) {
    const row = rows[index]; let status = "Ready", message = "New employee";
    try { await new Employee(profile(row, true)).validate(); }
    catch (error) { status = "Invalid"; message = error.status ? error.message : "Check Employee Code, Employee Name and Designation."; }
    if (status === "Ready" && existing.has(row.employeeCode)) { status = "Existing"; message = "Already exists; details and credentials will be preserved."; }
    else if (status === "Ready" && seen.has(row.employeeCode)) { status = "Duplicate"; message = "Repeated Employee Code in this workbook."; }
    seen.add(row.employeeCode);
    if (status === "Ready") ready.push(row);
    preview.push({ ...row, row: index + 1, status, message });
  }
  const previewToken = jwt.sign({ digest: digest(ready), actor: req.user.username }, process.env.JWT_SECRET, { algorithm: "HS256", issuer: "otc-administration", audience: "employee-import", expiresIn: "10m" });
  return { preview, ready, previewToken };
});
exports.confirmImport = wrap(async req => {
  const rows = importRows(req.body?.rows);
  let claims;
  try { claims = jwt.verify(req.body.previewToken, process.env.JWT_SECRET, { algorithms: ["HS256"], issuer: "otc-administration", audience: "employee-import" }); }
  catch { fail(409, "Import preview expired or is invalid. Preview the workbook again."); }
  if (claims.actor !== req.user.username || claims.digest !== digest(rows)) fail(409, "Import preview changed. Preview the workbook again.");
  return transaction(async session => {
    const data = rows.map(row => profile(row, true));
    const existing = new Set((await Employee.find({ employeeCode: { $in: data.map(row => row.employeeCode) } }).collation({ locale: "en", strength: 2 }).session(session).distinct("employeeCode")).map(code));
    const fresh = data.filter(row => !existing.has(row.employeeCode));
    if (!fresh.length) return { imported: 0, skipped: rows.length };
    const employees = await Employee.insertMany(fresh, { session });
    await EmployeeCredential.insertMany(employees.map(employee => ({ employeeId: employee._id })), { session });
    await EmployeeAudit.insertMany(employees.map(employee => ({ employeeId: employee._id, actor: req.user.username, action: "Imported", fields: coreFields })), { session });
    return { imported: employees.length, skipped: rows.length - employees.length };
  });
});

async function generate(req, resetting) {
  const body = req.body || {};
  if (Object.keys(body).some(field => field !== (resetting ? "generationVersion" : "employeeIds"))) fail(400, "Invalid credential request.");
  if (resetting && (!Number.isInteger(body.generationVersion) || body.generationVersion < 1)) fail(409, "Refresh employee credentials before resetting.");
  let ids = resetting ? [id(req.params.id)] : body.employeeIds;
  if (!Array.isArray(ids) || !ids.length || ids.length > 100) fail(400, "Select between 1 and 100 different employees.");
  ids = ids.map(id);
  if (new Set(ids).size !== ids.length) fail(400, "Select different employees only once.");
  return transaction(async session => {
    const employees = await Employee.find({ _id: { $in: ids } }).session(session);
    const credentials = await EmployeeCredential.find({ employeeId: { $in: ids } }).session(session);
    const people = new Map(employees.map(employee => [String(employee._id), employee]));
    const accounts = new Map(credentials.map(credential => [String(credential.employeeId), credential]));
    const handover = [], used = new Set(), updates = [], identities = [], audits = []; let skipped = 0;
    for (const employeeId of ids) {
      const employee = people.get(employeeId);
      if (!employee) fail(404, "Employee not found. Refresh the list.");
      const credential = accounts.get(employeeId);
      if (!credential) fail(409, "Employee credential state is unavailable. Contact the administrator.");
      if (credential.generatedAt && !resetting) { skipped++; continue; }
      if (resetting && credential.generationVersion !== body.generationVersion) fail(409, "Credentials changed. Refresh before resetting again.");
      let temporaryPassword;
      do { temporaryPassword = crypto.randomBytes(18).toString("base64url"); } while (used.has(temporaryPassword));
      used.add(temporaryPassword);
      const salt = crypto.randomBytes(16).toString("hex");
      const hash = (await scrypt(temporaryPassword, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 })).toString("hex");
      updates.push({ updateOne: { filter: { _id: credential._id, generationVersion: credential.generationVersion }, update: { $set: {
        passwordHash: "scrypt$32768$8$3$" + salt + "$" + hash, generatedAt: new Date(), mustChangePassword: true,
      }, $inc: { generationVersion: 1 } } } });
      // Coordinate with profile edits so handover never uses a concurrently changed code.
      identities.push({ updateOne: { filter: { _id: employee._id, __v: employee.__v }, update: { $inc: { __v: 1 } } } });
      audits.push({ employeeId: employee._id, actor: req.user.username, action: resetting ? "PasswordReset" : "CredentialsGenerated", fields: [] });
      handover.push({ employeeId: String(employee._id), employeeCode: employee.employeeCode, employeeName: employee.employeeName, username: employee.employeeCode, temporaryPassword });
    }
    if (updates.length) {
      const locked = await Employee.bulkWrite(identities, { session, timestamps: false });
      if (locked.matchedCount !== identities.length) fail(409, "Employee details changed. Refresh before generating credentials.");
      const updated = await EmployeeCredential.bulkWrite(updates, { session });
      if (updated.matchedCount !== updates.length) fail(409, "Credentials changed. Refresh before generating again.");
      await EmployeeAudit.insertMany(audits, { session });
    }
    return { handover, skipped, employeeSignInEnabled: false };
  });
}
exports.generateCredentials = wrap(req => generate(req, false));
exports.resetPassword = wrap(req => generate(req, true));
exports.accountStatus = wrap(async req => {
  if (!req.body || !Object.keys(req.body).every(key => key === "accountStatus") || !["Active", "Inactive"].includes(req.body.accountStatus)) fail(400, "Choose Active or Inactive.");
  return transaction(async session => {
    const employee = await Employee.findById(id(req.params.id)).session(session);
    if (!employee) fail(404, "Employee not found.");
    const credential = await EmployeeCredential.findOne({ employeeId: employee._id }).session(session);
    if (!credential) fail(409, "Employee credential state is unavailable.");
    if (req.body.accountStatus === "Active" && !credential.generatedAt) fail(409, "Generate credentials before activating this account.");
    if (credential.accountStatus !== req.body.accountStatus) {
      credential.accountStatus = req.body.accountStatus; await credential.save({ session });
      await audit(req, employee._id, credential.accountStatus === "Active" ? "Activated" : "Deactivated", [], session);
    }
    return { employee: publicEmployee(employee, credential), employeeSignInEnabled: false };
  });
});
