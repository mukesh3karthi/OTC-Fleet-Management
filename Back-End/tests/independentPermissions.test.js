"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { validatePermissions, expandLegacyPermissions, registry } = require("../models/administration/Role");

test("new leaf grants remain exact and do not require or grant parents or siblings", () => {
  for (const module of registry.filter(item => item.parent)) {
    const keys = [`${module.key}.view`];
    assert.deepEqual(validatePermissions(keys), keys);
  }
  assert.deepEqual(validatePermissions(["intercarting.dailyLogs.view"]), ["intercarting.dailyLogs.view"]);
  assert.throws(() => validatePermissions(["tracking.updates.edit"]));
});

test("legacy expansion preserves all actions regardless of input order", () => {
  const keys = ["tracking.view", "tracking.add", "tracking.edit", "tracking.upload", "tracking.download"];
  const expanded = validatePermissions(keys, { legacy: true });
  for (const key of ["tracking.updates.edit", "tracking.vehicleAllocation.add", "tracking.documents.upload", "tracking.documents.download", "tracking.dashboard.export"])
    assert.ok(expanded.includes(key), key);
  assert.deepEqual(validatePermissions([...keys].reverse(), { legacy: true }), expanded);
  assert.deepEqual([...expandLegacyPermissions(expanded)].sort(), expanded);
  assert.ok(!expanded.includes("tracking.documents.delete"));
});

test("real authenticated routes isolate reports, logs and operational module headers without database IO", async () => {
  const fixture = require("./employeeKeyAccount.test");
  const server = fixture.app.listen(0, "127.0.0.1");
  await new Promise(resolve => server.once("listening", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  let cookie = "";
  const call = async (path, module, method = "GET", body) => {
    const response = await fetch(base + path, { method, headers: { Cookie: cookie, Origin: "http://localhost:5173", "Content-Type": "application/json", ...(module ? { "X-Employee-Module": module } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    return { status: response.status, body: await response.json() };
  };
  const config = { employeeId: fixture.employee._id, permissionVersion: 2, permissions: ["intercarting.dailyLogs.view"], __v: 0 };
  fixture.directPermissions.push(config);
  try {
    const login = await fetch(base + "/api/auth/login", { method: "POST", headers: { Origin: "http://localhost:5173", "Content-Type": "application/json" }, body: JSON.stringify({ username: fixture.employee.employeeCode, password: "Fixture-password-123" }) });
    assert.equal(login.status, 200);
    cookie = login.headers.get("set-cookie").split(";")[0];
    assert.deepEqual((await login.json()).employee.effectivePermissions, config.permissions);
    assert.equal((await call("/api/intercarting", "intercarting.dailyLogs")).status, 200);
    assert.equal((await call("/api/intercarting", "intercarting.monthlyLogs")).status, 403);
    assert.equal((await call("/api/intercarting", "intercarting.movementEntry")).status, 403);
    config.permissions = ["intercarting.absentReports.view"];
    assert.equal((await call("/api/intercarting/issues?report=absent", "intercarting.absentReports")).status, 200);
    assert.equal((await call("/api/intercarting/issues?report=maintenance", "intercarting.absentReports")).status, 403);
    assert.equal((await call("/api/intercarting/issues", "intercarting.maintenanceReports")).status, 403);
    config.permissions = ["tracking.updates.view", "tracking.updates.edit"];
    assert.equal((await call("/api/triporders", "tracking.updates")).status, 200);
    assert.equal((await call("/api/triporders", "tracking.dashboard")).status, 403);
    assert.equal((await call("/api/triporders/id/allocated-vehicles/id/lr", "tracking.updates", "PUT", {})).status, 403);
    config.permissions = ["tracking.documents.view", "tracking.documents.download"];
    assert.equal((await call("/api/triporders/id/allocated-vehicles/id/lr/file", "tracking.documents")).status, 200);
    config.permissions = ["tracking.craneMovement.view", "tracking.craneMovement.edit"];
    assert.equal((await call("/api/triporders/id/allocated-vehicles/id/crane-trips/journey", "tracking.craneMovement", "PUT", {})).status, 200);
    assert.equal((await call("/api/triporders/id/allocated-vehicles/id/crane-trips", "tracking.craneMovement", "POST", {})).status, 403);
    config.permissions = ["icAccounts.monthlyEntry.view", "icAccounts.monthlyEntry.add"];
    assert.equal((await call("/api/intercarting", "icAccounts.monthlyEntry", "POST", {})).status, 403);
    assert.equal((await call("/api/ownvehicles", "icAccounts.monthlyEntry", "POST", {})).status, 403);
    config.permissions = [];
    assert.equal((await call("/api/triporders", "tracking.updates")).status, 403);
  } finally {
    fixture.directPermissions.length = 0;
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
});
