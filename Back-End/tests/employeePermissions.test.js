"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const { Employee, EmployeeCredential } = require("../models/administration/Employee");
const { Role } = require("../models/administration/Role");
const {
  EmployeePermission,
  EmployeePermissionHistory,
} = require("../models/administration/EmployeePermission");
const controller = require("../controllers/administration/employeePermissionController");

const employeeId = new mongoose.Types.ObjectId();
const destinationId = new mongoose.Types.ObjectId();
const roleId = new mongoose.Types.ObjectId().toString();
const destinationRoleId = new mongoose.Types.ObjectId().toString();
const employees = [
  {
    _id: employeeId,
    employeeCode: "OTL-RSV201",
    employeeName: "Permission Source",
    designation: "Coordinator",
    department: "Operations",
    assignedRole: roleId,
  },
  {
    _id: destinationId,
    employeeCode: "OTL-RSV202",
    employeeName: "Permission Destination",
    designation: "Manager",
    department: "Operations",
    assignedRole: destinationRoleId,
  },
];
const credentials = employees.map((employee) => ({
  employeeId: employee._id,
  accountStatus: "Active",
  generatedAt: new Date(),
  mustChangePassword: false,
}));
const roles = new Map([
  [
    roleId,
    {
      _id: roleId,
      name: "Source Legacy Role",
      status: "Active",
      permissions: ["dashboard.view", "icAccounts.view"],
      __v: 4,
    },
  ],
  [
    destinationRoleId,
    {
      _id: destinationRoleId,
      name: "Destination Legacy Role",
      status: "Active",
      permissions: ["dashboard.view"],
      __v: 2,
    },
  ],
]);
const configurations = new Map();
const history = [];
const query = (get) => ({
  session() {
    return this;
  },
  lean: async () => (typeof get === "function" ? get() : get),
});

Employee.findById = (id) =>
  query(() => employees.find((employee) => String(employee._id) === String(id)));
EmployeeCredential.findOne = (filter) =>
  query(() =>
    credentials.find(
      (credential) => String(credential.employeeId) === String(filter.employeeId),
    ),
  );
EmployeePermission.findOne = (filter) =>
  query(() => configurations.get(String(filter.employeeId)) || null);
EmployeePermission.findById = (id) => ({
  session() {
    return this;
  },
  then(resolve, reject) {
    const config = [...configurations.values()].find(
      (item) => String(item._id) === String(id),
    );
    return Promise.resolve(config ? new EmployeePermission(config) : null).then(
      resolve,
      reject,
    );
  },
});
EmployeePermission.prototype.save = async function () {
  const key = String(this.employeeId);
  const previous = configurations.get(key);
  this.__v = previous ? previous.__v + 1 : 0;
  this.createdAt = previous?.createdAt || new Date();
  this.updatedAt = new Date();
  configurations.set(key, this.toObject());
  return this;
};
EmployeePermissionHistory.create = async (records) => {
  history.push(...records.map((record) => ({ ...record, createdAt: new Date() })));
};
Role.findById = (id) => query(roles.get(String(id)) || null);
mongoose.startSession = async () => ({
  withTransaction: async (operation) => operation(),
  endSession: async () => {},
});

async function invoke(handler, req) {
  let status = 200;
  let body;
  const res = {
    set() {
      return this;
    },
    status(value) {
      status = value;
      return this;
    },
    json(value) {
      body = value;
      return this;
    },
  };
  await handler(req, res);
  return { status, body };
}

test("individual permission saves replace legacy access explicitly and preserve audit history", async () => {
  const saved = await invoke(controller.save, {
    params: { id: String(employeeId) },
    body: {
      permissions: ["dashboard.view"],
      version: null,
      legacyVersion: 4,
    },
    user: { username: "verified-admin" },
  });
  assert.equal(saved.status, 200);
  assert.equal(saved.body.success, true);
  assert.equal(saved.body.version, 0);
  assert.deepEqual(saved.body.permissions, ["dashboard.view"]);
  assert.deepEqual(history[0].previousPermissions, [
    "dashboard.employeeConnect.view",
    "dashboard.view",
    "icAccounts.view",
  ]);
  assert.deepEqual(history[0].removedPermissions, ["dashboard.employeeConnect.view", "icAccounts.view"]);

  const empty = await invoke(controller.save, {
    params: { id: String(employeeId) },
    body: {
      permissions: [],
      version: 0,
      legacyVersion: 4,
    },
    user: { username: "verified-admin" },
  });
  assert.equal(empty.status, 200);
  assert.deepEqual(empty.body.permissions, []);
  assert.equal(configurations.get(String(employeeId)).__v, 1);
  assert.equal(history.length, 2);

  const stale = await invoke(controller.save, {
    params: { id: String(employeeId) },
    body: {
      permissions: ["dashboard.view"],
      version: 0,
      legacyVersion: 4,
    },
    user: { username: "verified-admin" },
  });
  assert.equal(stale.status, 409);
  assert.deepEqual(configurations.get(String(employeeId)).permissions, []);
});

test("copy preview is read-only and confirmation replaces one employee at a time", async () => {
  const preview = await invoke(controller.previewCopy, {
    body: {
      sourceEmployeeId: String(employeeId),
      destinationEmployeeId: String(destinationId),
    },
  });
  assert.equal(preview.status, 200);
  assert.deepEqual(preview.body.permissions, []);
  assert.deepEqual(
    configurations.get(String(destinationId)),
    undefined,
  );

  const copied = await invoke(controller.copy, {
    body: {
      sourceEmployeeId: String(employeeId),
      destinationEmployeeId: String(destinationId),
      sourceVersion: 1,
      sourceLegacyVersion: 4,
      destinationVersion: null,
      destinationLegacyVersion: 2,
      confirmed: true,
    },
    user: { username: "verified-admin" },
  });
  assert.equal(copied.status, 200);
  assert.deepEqual(copied.body.permissions, []);
  assert.deepEqual(configurations.get(String(destinationId)).permissions, []);
  assert.equal(history.length, 3);
  assert.deepEqual(history[2].previousPermissions, ["dashboard.employeeConnect.view", "dashboard.view"]);
});

test("saving daily-only access never grants monthly logs and marks the explicit permission format", async () => {
  const result = await invoke(controller.save, {
    params: { id: String(employeeId) },
    body: { permissions: ["intercarting.dailyLogs.view"], version: 1, legacyVersion: 4 },
    user: { username: "verified-admin" },
  });
  assert.equal(result.status, 200);
  assert.deepEqual(result.body.permissions, ["intercarting.dailyLogs.view"]);
  assert.equal(configurations.get(String(employeeId)).permissionVersion, 2);
  const access = await require("../controllers/administration/employeeAuthController").resolveEmployeeAccess(
    employees[0], credentials[0], configurations.get(String(employeeId)),
  );
  assert.deepEqual(access.effectivePermissions, ["intercarting.dailyLogs.view"]);
});
