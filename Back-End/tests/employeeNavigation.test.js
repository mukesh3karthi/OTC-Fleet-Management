"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
// Exercise real employee authentication and adapter routing, with controller IO
// replaced before route loading. No database connection or production writes.
const accounts = require("../controllers/icaccounts/icAccountsController");
const employees = require("../controllers/administration/employeeController");
const roles = require("../controllers/administration/roleController");
for (const [module, controller, names] of [
  ["accounts", accounts, ["months", "entries", "payments", "vehicles", "customerBilling", "createMonth", "addEntry", "importEntries", "updateEntry", "addPayment"]],
  ["employees", employees, ["list", "get", "create", "previewImport", "confirmImport", "update", "generateCredentials", "resetPassword", "accountStatus"]],
  ["roles", roles, ["list", "employees", "create", "duplicate", "update", "permissions", "assign"]],
]) for (const name of names) controller[name] = (req, res) => res.json({ success: true, handler: module + "." + name, actor: req.user?.role });
const fixture = require("./employeeKeyAccount.test");

test("centralized Accounts and Access Management enforce each action", async () => {
  const server = fixture.app.listen(0, "127.0.0.1");
  await new Promise(resolve => server.once("listening", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  let cookie = "";
  const call = async (path, method = "GET", body, extra = {}) => {
    const response = await fetch(base + path, { method, headers: { Cookie: cookie, Origin: "http://localhost:5173", "Content-Type": "application/json", ...extra }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    return { response, body: await response.json() };
  };
  try {
    const login = await call("/api/auth/login", "POST", { username: fixture.employee.employeeCode, password: "Fixture-password-123" });
    assert.equal(login.response.status, 200);
    cookie = login.response.headers.get("set-cookie").split(";")[0];
    fixture.role.permissions = ["intercarting.view", "intercarting.orders.view"];
    const orders = await call(
      "/api/triporders",
      "GET",
      undefined,
      { "X-Employee-Module": "intercarting.orders" },
    );
    assert.equal(orders.response.status, 200);
    assert.equal(
      orders.body.movementFilter,
      "/^inter[\\s_-]*carting$/i",
    );
    assert.deepEqual(orders.body.data[0], {
      _id: "fixture-order",
      tripId: "2026-1",
      movementType: "Intercarting",
      customer: "Fixture customer",
      contactPerson: "Fixture contact",
      siteLocation: "Fixture site",
      totalVehicles: 2,
      placementDate: "2026-12-01",
      stage: "Tracking",
      status: "Active",
      assignedKam: "Fixture employee",
      vehicleRequirements: [{ quantity: 2 }],
      orderApproval: { status: "Approved" },
      orderPlaced: { status: "Completed" },
    });
    for (const [method, path] of [
      ["POST", "/api/triporders"],
      ["GET", "/api/triporders/2026-1"],
    ])
      assert.equal(
        (await call(path, method, method === "GET" ? undefined : {}, {
          "X-Employee-Module": "intercarting.orders",
        })).response.status,
        403,
      );
    fixture.role.permissions = ["intercarting.view"];
    assert.equal(
      (
        await call("/api/triporders", "GET", undefined, {
          "X-Employee-Module": "intercarting.orders",
        })
      ).response.status,
      403,
    );
    fixture.role.permissions = [...fixture.permissions];
    const ac = "/api/auth/employee/ic-accounts";
    fixture.role.permissions = ["icAccounts.view"];
    assert.equal((await call(ac + "/months")).response.status, 200);
    for (const path of ["/months/2026-12/entries", "/months/2026-12/payments", "/vehicles"])
      assert.equal((await call(ac + path)).response.status, 403);
    for (const [module, path, method, action] of [
      ["monthlyEntry", "/months/2026-12/entries", "POST", "add"],
      ["monthlyEntry", "/months/2026-12/entries/id", "PATCH", "edit"],
      ["payments", "/months/2026-12/payments", "POST", "add"],
    ]) {
      fixture.role.permissions = ["icAccounts.view", `icAccounts.${module}.view`];
      assert.equal((await call(ac + path, method, {})).response.status, 403);
      fixture.role.permissions.push(`icAccounts.${module}.${action}`);
      assert.equal((await call(ac + path, method, {})).response.status, 200);
      fixture.role.permissions.pop();
      assert.equal((await call(ac + path, method, {})).response.status, 403);
    }
    fixture.role.permissions = ["icAccounts.view", "icAccounts.monthlyEntry.view", "icAccounts.monthlyEntry.edit"];
    for (const [method, path] of [["PUT", "/customer-billing"], ["PATCH", "/months/2026-12/lock"], ["POST", "/vendors"]])
      assert.equal((await call(ac + path, method, {})).response.status, 403);
    const admin = "/api/auth/employee/access-management";
    for (const [module, method, path, action] of [
      ["employees", "POST", "/employees/records", "add"],
      ["employees", "PUT", "/employees/id", "edit"],
      ["employees", "POST", "/employees/id/reset-password", "edit"],
      ["employees", "PATCH", "/employees/id/account-status", "deactivate"],
    ]) {
      fixture.role.permissions = ["accessManagement.view", `accessManagement.${module}.view`];
      assert.equal((await call(admin + path, method, {})).response.status, 403);
      fixture.role.permissions.push(`accessManagement.${module}.${action}`);
      const result = await call(admin + path, method, {});
      assert.equal(result.response.status, 200);
      assert.equal(result.body.actor, "employee");
    }
    fixture.role.permissions = ["accessManagement.view", "accessManagement.roles.view", "accessManagement.roles.edit", "accessManagement.roles.deactivate"];
    for (const [method, path] of [
      ["GET", "/roles"],
      ["POST", "/roles/records"],
      ["PUT", "/roles/id/permissions"],
      ["POST", "/roles/assignments"],
    ])
      assert.equal((await call(admin + path, method, method === "GET" ? undefined : {})).response.status, 403);
    fixture.directPermissions.push({
      employeeId: fixture.employee._id,
      permissions: ["tracking.view"],
      __v: 0,
    });
    const directLogin = await call("/api/auth/login", "POST", {
      username: fixture.employee.employeeCode,
      password: "Fixture-password-123",
    });
    assert.equal(directLogin.body.employee.permissionSource, "individual");
    assert.deepEqual(directLogin.body.employee.effectivePermissions, ["tracking.view"]);
    cookie = directLogin.response.headers.get("set-cookie").split(";")[0];
    assert.equal(
      (await call(
        "/api/administration/employee-permissions",
        "GET",
        undefined,
        { "X-Employee-Module": "tracking" },
      )).response.status,
      403,
    );
    fixture.directPermissions[0].permissions = ["icAccounts.view"];
    assert.equal((await call(ac + "/months")).response.status, 200);
    fixture.directPermissions[0].permissions = [];
    assert.equal((await call(ac + "/months")).response.status, 403);
    assert.equal((await call(admin + "/roles")).response.status, 403);
    cookie = "otc_employee=" + "0".repeat(64);
    assert.equal((await call(ac + "/months")).response.status, 401);
  } finally { fixture.role.status = "Active"; server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
});
