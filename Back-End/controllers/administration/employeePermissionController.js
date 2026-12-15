"use strict";
const mongoose = require("mongoose");
const { Employee, EmployeeCredential } = require("../../models/administration/Employee");
const { Role, registry, validatePermissions } = require("../../models/administration/Role");
const {
  EmployeePermission,
  EmployeePermissionHistory,
} = require("../../models/administration/EmployeePermission");
const { resolveEmployeeAccess } = require("./employeeAuthController");

const fail = (status, message) => {
  throw Object.assign(new Error(message), { status });
};
const id = (value) => {
  if (typeof value !== "string" || !/^[a-f\d]{24}$/i.test(value))
    fail(400, "Invalid employee ID.");
  return value.toLowerCase();
};
const wrap = (handler) => async (req, res) => {
  try {
    res.set("Cache-Control", "no-store, private");
    res.json({ success: true, ...(await handler(req)) });
  } catch (error) {
    const status =
      error.code === 11000 || error.name === "VersionError"
        ? 409
        : error.name === "ValidationError"
          ? 400
          : error.status || 500;
    if (status === 500)
      console.error("Employee permissions request failed", {
        name: error.name,
        code: error.code,
      });
    res.status(status).json({
      success: false,
      message:
        status === 500
          ? "Unable to complete the employee permissions request. Please retry."
          : error.code === 11000
            ? "Employee permissions changed. Refresh and retry."
            : error.name === "VersionError"
              ? "Employee permissions changed. Refresh before saving."
              : error.message,
    });
  }
};
const cleanPermissions = (values) => {
  try {
    return validatePermissions(values);
  } catch (error) {
    fail(error.status || 400, error.message);
  }
};
const allowedBody = (body, keys) => {
  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body) ||
    Object.keys(body).some((key) => !keys.includes(key))
  )
    fail(400, "Unsupported employee permissions field.");
};
const employeeById = async (employeeId, session) => {
  let query = Employee.findById(employeeId);
  if (session) query = query.session(session);
  const employee = await query.lean();
  if (!employee) fail(404, "Employee not found.");
  return employee;
};
const configByEmployee = async (employeeId, session) => {
  let query = EmployeePermission.findOne({ employeeId });
  if (session) query = query.session(session);
  return query.lean();
};
const credentialByEmployee = async (employeeId, session) => {
  let query = EmployeeCredential.findOne({ employeeId });
  if (session) query = query.session(session);
  return query.lean();
};
async function snapshot(employee, session) {
  const [credential, config] = await Promise.all([
    credentialByEmployee(employee._id, session),
    configByEmployee(employee._id, session),
  ]);
  if (!credential) fail(409, "Employee login state is unavailable.");
  const access = await resolveEmployeeAccess(
    employee,
    credential,
    config,
    session,
  );
  return { employee, credential, config, access };
}
const publicSnapshot = ({ employee, credential, config, access }) => ({
  id: String(employee._id),
  employeeCode: employee.employeeCode,
  employeeName: employee.employeeName,
  department: employee.department || "",
  designation: employee.designation,
  employmentStatus: employee.employmentStatus || "",
  credentialStatus: credential.generatedAt ? "Created" : "Pending",
  loginStatus: credential.accountStatus || "Inactive",
  accountStatus: credential.accountStatus || "Inactive",
  permissionSource: access.permissionSource,
  accessStatus: config
    ? "Configured"
    : access.role?.status === "Active"
      ? "Legacy Role"
      : "Pending",
  permissions: access.permissions,
  effectivePermissions: access.effectivePermissions,
  roleName: access.role?.name || "Unassigned",
  roleStatus: access.role?.status || "Unavailable",
  version: config ? config.__v : null,
  legacyVersion: access.role ? access.role.__v : null,
  updatedAt: config?.updatedAt || access.role?.updatedAt || null,
  updatedBy: config?.updatedBy || access.role?.updatedBy || "",
});
const findPermissionState = async (employeeId, session) => {
  const employee = await employeeById(employeeId, session);
  const state = await snapshot(employee, session);
  return { ...state, publicEmployee: publicSnapshot(state) };
};
const permissionDelta = (previous, updated) => ({
  addedPermissions: updated.filter((permission) => !previous.includes(permission)),
  removedPermissions: previous.filter((permission) => !updated.includes(permission)),
});
const runTransaction = async (handler) => {
  const session = await mongoose.startSession();
  try {
    return await session.withTransaction(() => handler(session));
  } finally {
    await session.endSession();
  }
};
const stats = async (configuredIds) => {
  const activeRoleIds = await Role.distinct("_id", { status: "Active" });
  const [totalEmployees, activeAccounts, legacyRoleAccess] = await Promise.all([
    Employee.countDocuments(),
    EmployeeCredential.countDocuments({ accountStatus: "Active" }),
    Employee.countDocuments({
      _id: { $nin: configuredIds },
      assignedRole: { $in: activeRoleIds },
    }),
  ]);
  const configured = configuredIds.length;
  return {
    totalEmployees,
    accessConfigured: configured,
    legacyRoleAccess,
    accessPending: Math.max(0, totalEmployees - configured - legacyRoleAccess),
    inactiveEmployees: Math.max(0, totalEmployees - activeAccounts),
  };
};

exports.list = wrap(async (req) => {
  const query = {};
  const search = String(req.query.search || "").trim().slice(0, 160);
  if (search) {
    const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    query.$or = ["employeeCode", "employeeName", "department", "designation"].map(
      (field) => ({ [field]: { $regex: escaped, $options: "i" } }),
    );
  }
  if (req.query.department)
    query.department = String(req.query.department).slice(0, 200);
  if (req.query.designation)
    query.designation = String(req.query.designation).slice(0, 120);
  if (req.query.employeeStatus)
    query.employmentStatus = String(req.query.employeeStatus).slice(0, 200);

  const configuredIds = await EmployeePermission.find()
    .select("employeeId")
    .lean();
  const directIds = configuredIds.map((item) => item.employeeId);
  const activeRoleIds =
    req.query.permissionStatus === "Legacy Role" ||
    req.query.permissionStatus === "Pending"
      ? await Role.distinct("_id", { status: "Active" })
      : [];
  if (req.query.permissionStatus === "Configured")
    query._id = { $in: directIds };
  else if (req.query.permissionStatus === "Legacy Role") {
    query._id = { $nin: directIds };
    query.assignedRole = { $in: activeRoleIds };
  } else if (req.query.permissionStatus === "Pending") {
    query._id = { $nin: directIds };
    query.assignedRole = { $nin: activeRoleIds };
  } else if (req.query.permissionStatus)
    fail(400, "Invalid permission configuration filter.");

  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = 50;
  const [employees, total, summary, departments, designations, employeeStatuses] =
    await Promise.all([
      Employee.find(query)
        .select("employeeCode employeeName designation department employmentStatus assignedRole updatedAt")
        .sort({ employeeCode: 1 })
        .collation({ locale: "en", numericOrdering: true })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Employee.countDocuments(query),
      stats(directIds),
      Employee.distinct("department"),
      Employee.distinct("designation"),
      Employee.distinct("employmentStatus"),
    ]);
  const [credentials, configs] = await Promise.all([
    EmployeeCredential.find({ employeeId: { $in: employees.map((item) => item._id) } }).lean(),
    EmployeePermission.find({ employeeId: { $in: employees.map((item) => item._id) } }).lean(),
  ]);
  const byCredential = new Map(
    credentials.map((item) => [String(item.employeeId), item]),
  );
  const byConfig = new Map(
    configs.map((item) => [String(item.employeeId), item]),
  );
  const rows = await Promise.all(
    employees.map(async (employee) => {
      const credential = byCredential.get(String(employee._id));
      if (!credential) return null;
      const access = await resolveEmployeeAccess(
        employee,
        credential,
        byConfig.get(String(employee._id)) || null,
      );
      return publicSnapshot({
        employee,
        credential,
        config: byConfig.get(String(employee._id)) || null,
        access,
      });
    }),
  );
  return {
    employees: rows.filter(Boolean),
    total,
    page,
    limit,
    stats: summary,
    departments: departments.filter(Boolean).sort(),
    designations: designations.filter(Boolean).sort(),
    employeeStatuses: employeeStatuses.filter(Boolean).sort(),
    registry,
  };
});

exports.get = wrap(async (req) => {
  const state = await findPermissionState(id(req.params.id));
  return {
    employee: state.publicEmployee,
    directPermissions: state.config ? state.access.permissions : [],
    legacyPermissions: state.access.permissionSource === "role"
      ? state.access.permissions
      : [],
    effectivePermissions: state.access.effectivePermissions,
    configured: Boolean(state.config),
    registry,
  };
});

async function saveConfiguration(
  employeeId,
  permissions,
  expectedVersion,
  expectedLegacyVersion,
  actor,
  session,
) {
  const state = await findPermissionState(employeeId, session);
  const current = state.config;
  if (current) {
    if (!Number.isInteger(expectedVersion) || current.__v !== expectedVersion)
      fail(409, "Employee permissions changed. Refresh before saving.");
  } else {
    if (expectedVersion !== null)
      fail(409, "Employee permission configuration changed. Refresh before saving.");
    if (
      (state.access.role?.__v ?? null) !==
      (expectedLegacyVersion ?? null)
    )
      fail(409, "The employee's legacy access changed. Refresh before saving.");
  }

  const previous = state.access.permissions;
  const unchanged =
    current && current.permissionVersion === 2 &&
    JSON.stringify([...current.permissions].sort()) ===
      JSON.stringify([...permissions].sort());
  if (unchanged) return { state, config: current, unchanged: true };

  const config = current
    ? await EmployeePermission.findById(current._id).session(session)
    : new EmployeePermission({
      employeeId: state.employee._id,
      employeeCode: state.employee.employeeCode,
      createdBy: actor,
    });
  if (!config) fail(409, "Employee permissions changed. Refresh before saving.");
  config.employeeCode = state.employee.employeeCode;
  config.permissions = permissions;
  config.permissionVersion = 2;
  config.updatedBy = actor;
  await config.save({ session });

  const delta = permissionDelta(previous, permissions);
  await EmployeePermissionHistory.create(
    [
      {
        employeeId: state.employee._id,
        employeeCode: state.employee.employeeCode,
        employeeName: state.employee.employeeName,
        previousPermissions: previous,
        updatedPermissions: permissions,
        ...delta,
        changedBy: actor,
      },
    ],
    { session },
  );
  return { state, config, unchanged: false };
}

exports.save = wrap(async (req) => {
  allowedBody(req.body, ["permissions", "version", "legacyVersion"]);
  const permissions = cleanPermissions(req.body.permissions);
  const employeeId = id(req.params.id);
  return runTransaction(async (session) => {
    const saved = await saveConfiguration(
      employeeId,
      permissions,
      req.body.version,
      req.body.legacyVersion,
      req.user.username,
      session,
    );
    const state = await findPermissionState(employeeId, session);
    return {
      employee: state.publicEmployee,
      permissions: state.config?.permissions || [],
      version: state.config?.__v ?? null,
      unchanged: saved.unchanged,
    };
  });
});

const copyBody = (body) => {
  allowedBody(body, [
    "sourceEmployeeId",
    "destinationEmployeeId",
    "sourceVersion",
    "sourceLegacyVersion",
    "destinationVersion",
    "destinationLegacyVersion",
    "confirmed",
  ]);
  const sourceEmployeeId = id(body.sourceEmployeeId);
  const destinationEmployeeId = id(body.destinationEmployeeId);
  if (sourceEmployeeId === destinationEmployeeId)
    fail(400, "Choose two different employees.");
  return { sourceEmployeeId, destinationEmployeeId };
};
exports.previewCopy = wrap(async (req) => {
  const { sourceEmployeeId, destinationEmployeeId } = copyBody(req.body);
  const [source, destination] = await Promise.all([
    findPermissionState(sourceEmployeeId),
    findPermissionState(destinationEmployeeId),
  ]);
  const sourcePermissions = source.access.permissions;
  const destinationPermissions = destination.access.permissions;
  return {
    source: source.publicEmployee,
    destination: destination.publicEmployee,
    permissions: sourcePermissions,
    ...permissionDelta(destinationPermissions, sourcePermissions),
  };
});
exports.copy = wrap(async (req) => {
  const { sourceEmployeeId, destinationEmployeeId } = copyBody(req.body);
  if (req.body.confirmed !== true)
    fail(400, "Confirm the proposed access replacement before saving.");
  return runTransaction(async (session) => {
    const source = await findPermissionState(sourceEmployeeId, session);
    if (
      (source.config?.__v ?? null) !== (req.body.sourceVersion ?? null) ||
      (!source.config &&
        (source.access.role?.__v ?? null) !==
          (req.body.sourceLegacyVersion ?? null))
    )
      fail(409, "Source employee permissions changed. Preview the copy again.");
    const saved = await saveConfiguration(
      destinationEmployeeId,
      source.access.permissions,
      req.body.destinationVersion,
      req.body.destinationLegacyVersion,
      req.user.username,
      session,
    );
    const destination = await findPermissionState(
      destinationEmployeeId,
      session,
    );
    return {
      employee: destination.publicEmployee,
      permissions: destination.config?.permissions || [],
      version: destination.config?.__v ?? null,
      unchanged: saved.unchanged,
    };
  });
});

exports.history = wrap(async (req) => {
  const employeeId = id(req.params.id);
  const employee = await employeeById(employeeId);
  const history = await EmployeePermissionHistory.find({ employeeId })
    .sort({ createdAt: -1 })
    .limit(100)
    .lean();
  return {
    employee: {
      id: String(employee._id),
      employeeCode: employee.employeeCode,
      employeeName: employee.employeeName,
    },
    history: history.map((entry) => ({
      id: String(entry._id),
      employeeCode: entry.employeeCode,
      employeeName: entry.employeeName,
      previousPermissions: entry.previousPermissions,
      updatedPermissions: entry.updatedPermissions,
      addedPermissions: entry.addedPermissions,
      removedPermissions: entry.removedPermissions,
      changedBy: entry.changedBy,
      changedAt: entry.createdAt,
    })),
  };
});
