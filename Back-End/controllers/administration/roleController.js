"use strict";
const mongoose = require("mongoose");
const { Role, registry, validatePermissions, initializeRoleStorage } = require("../../models/administration/Role");
const { Employee, EmployeeCredential } = require("../../models/administration/Employee");
const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const id = value => { if (typeof value !== "string" || !/^[a-f\d]{24}$/i.test(value)) fail(400, "Invalid record ID."); return value.toLowerCase(); };
const wrap = handler => async (req, res) => {
  try { res.json({ success: true, ...await handler(req) }); }
  catch (error) {
    const status = error.code === 11000 || error.name === "VersionError" ? 409 : error.name === "ValidationError" ? 400 : error.status || 500;
    if (status === 500) console.error("Role management request failed", { name: error.name });
    res.status(status).json({ success: false, message: error.code === 11000 ? "A role with this name already exists." : error.name === "VersionError" ? "Role changed. Refresh before saving." : status === 500 ? "Unable to complete role management request. Please retry." : error.message });
  }
};
const publicRole = (role, count = 0) => ({ id: String(role._id), name: role.name, description: role.description, status: role.status,
  permissions: role.permissions, version: role.__v, assignedEmployees: count });
function fields(body, permissionsOnly = false) {
  const allowed = permissionsOnly ? ["permissions", "version"] : ["name", "description", "status", "version"];
  if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).some(key => !allowed.includes(key))) fail(400, "Unsupported role field.");
  if (permissionsOnly) return { permissions: validatePermissions(body.permissions) };
  if (typeof body.name !== "string" || !body.name.trim() || body.name.trim().length > 100 ||
      (body.description != null && (typeof body.description !== "string" || body.description.length > 1000)) || !["Active", "Inactive"].includes(body.status)) fail(400, "Enter a role name and a valid status.");
  const name = body.name.trim().replace(/\s+/g, " ");
  // The configured administrator remains independent and cannot be replaced by a custom role.
  if (["admin", "administrator", "super admin", "super administrator"].includes(name.toLowerCase())) fail(400, "Administrator identity is reserved and cannot be managed as an employee role.");
  return { name, nameKey: name.toLowerCase(), description: (body.description || "").trim(), status: body.status };
}
exports.list = wrap(async () => {
  const [roles, totalEmployees, assignedEmployees, counts] = await Promise.all([
    Role.find().sort({ nameKey: 1 }).lean(), Employee.countDocuments(),
    Employee.countDocuments({ assignedRole: { $exists: true, $nin: [null, "", "Unassigned"] } }),
    Employee.aggregate([{ $match: { assignedRole: { $exists: true, $nin: [null, "", "Unassigned"] } } }, { $group: { _id: "$assignedRole", count: { $sum: 1 } } }]),
  ]);
  const byRole = new Map(counts.map(row => [row._id, row.count]));
  return { roles: roles.map(role => publicRole(role, byRole.get(String(role._id)) || 0)), registry,
    stats: { totalRoles: roles.length, totalEmployees, assignedEmployees, unassignedEmployees: totalEmployees - assignedEmployees },
    operationalIntegrationEnabled: false };
});
exports.create = wrap(async req => {
  const data = fields(req.body);
  await initializeRoleStorage();
  const role = await Role.create({ ...data, permissions: [], createdBy: req.user.username, updatedBy: req.user.username });
  return { role: publicRole(role) };
});
const update = permissionsOnly => wrap(async req => {
  const data = fields(req.body, permissionsOnly);
  if (!Number.isInteger(req.body.version) || req.body.version < 0) fail(400, "Refresh the role before saving.");
  const role = await Role.findById(id(req.params.id));
  if (!role) fail(404, "Role not found.");
  if (role.__v !== req.body.version) fail(409, "Role changed. Refresh before saving.");
  role.set({ ...data, updatedBy: req.user.username });
  await role.save();
  return { role: publicRole(role, await Employee.countDocuments({ assignedRole: String(role._id) })) };
});
exports.update = update(false);
exports.permissions = update(true);
exports.duplicate = wrap(async req => {
  const data = fields(req.body);
  const source = await Role.findById(id(req.params.id)).lean();
  if (!source) fail(404, "Role not found.");
  await initializeRoleStorage();
  const role = await Role.create({ ...data, permissions: validatePermissions(source.permissions), createdBy: req.user.username, updatedBy: req.user.username });
  return { role: publicRole(role) };
});
exports.employees = wrap(async req => {
  const query = {};
  const search = String(req.query.search || "").trim().slice(0, 160).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  if (search) query.$or = ["employeeCode", "employeeName", "designation"].map(field => ({ [field]: { $regex: search, $options: "i" } }));
  if (req.query.role === "unassigned") {
    delete query.$or;
    query.$and = [{ $or: [{ assignedRole: null }, { assignedRole: "" }, { assignedRole: "Unassigned" }] },
      ...(search ? [{ $or: ["employeeCode", "employeeName", "designation"].map(field => ({ [field]: { $regex: search, $options: "i" } })) }] : [])];
  } else if (req.query.role) query.assignedRole = id(req.query.role);
  if (req.query.accountStatus) {
    if (!["Active", "Inactive"].includes(req.query.accountStatus)) fail(400, "Invalid account status.");
    const activeIds = await EmployeeCredential.find({ accountStatus: "Active" }).distinct("employeeId");
    query._id = req.query.accountStatus === "Active" ? { $in: activeIds } : { $nin: activeIds };
  }
  const page = Math.max(1, parseInt(req.query.page, 10) || 1), limit = 50;
  const [employees, total, roles] = await Promise.all([
    Employee.find(query).select("employeeCode employeeName designation assignedRole __v").sort({ employeeCode: 1 }).collation({ locale: "en", numericOrdering: true }).skip((page - 1) * limit).limit(limit).lean(),
    Employee.countDocuments(query), Role.find().select("name status").lean(),
  ]);
  const credentials = await EmployeeCredential.find({ employeeId: { $in: employees.map(employee => employee._id) } }).select("employeeId generatedAt accountStatus").lean();
  const byEmployee = new Map(credentials.map(row => [String(row.employeeId), row])), byRole = new Map(roles.map(row => [String(row._id), row]));
  return { employees: employees.map(employee => { const credential = byEmployee.get(String(employee._id)), role = byRole.get(employee.assignedRole); return {
    id: String(employee._id), employeeCode: employee.employeeCode, employeeName: employee.employeeName, designation: employee.designation,
    roleId: employee.assignedRole || null, roleName: role?.name || (employee.assignedRole ? "Unavailable role" : "Unassigned"), roleStatus: role?.status || null,
    version: employee.__v, credentialStatus: credential?.generatedAt ? "Created" : "Pending", accountStatus: credential?.accountStatus || "Inactive",
  }; }), total, page, limit };
});
exports.assign = wrap(async req => {
  const { employees, roleId } = req.body || {};
  if (Object.keys(req.body || {}).some(key => !["employees", "roleId"].includes(key)) || !Array.isArray(employees) || !employees.length || employees.length > 100) fail(400, "Select between 1 and 100 employees.");
  const changes = employees.map(employee => {
    if (!employee || Object.keys(employee).some(key => !["id", "version"].includes(key)) || !Number.isInteger(employee.version) || employee.version < 0) fail(400, "Refresh employee assignments before saving.");
    return { id: id(employee.id), version: employee.version };
  });
  if (new Set(changes.map(row => row.id)).size !== changes.length) fail(400, "Duplicate employee selection.");
  const target = roleId === null ? null : id(roleId);
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      if (target) {
        // Coordinate assignment with concurrent role edits/deactivation.
        const role = await Role.findOneAndUpdate({ _id: target, status: "Active" }, { $inc: { __v: 1 }, $set: { updatedBy: req.user.username } }, { session });
        if (!role) fail(409, "Choose an active role. Refresh the role list.");
      }
      const result = await Employee.bulkWrite(changes.map(employee => ({ updateOne: {
        filter: { _id: employee.id, __v: employee.version }, update: { $set: { assignedRole: target }, $inc: { __v: 1 } },
      } })), { session });
      if (result.matchedCount !== changes.length) fail(409, "An employee changed. No assignments were saved; refresh and retry.");
    });
  } finally { await session.endSession(); }
  return { assigned: changes.length };
});
