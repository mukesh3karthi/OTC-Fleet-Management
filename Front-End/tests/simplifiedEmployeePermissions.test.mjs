import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import React from "react";
import { renderToString } from "react-dom/server";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { createServer } from "vite";
import { simplifiedPermissionSections, majorPermissions, viewPermissionKeys, majorPermissionState, planMajorPermissionChange } from "../src/administration/simplifiedEmployeePermissions.js";

const require = createRequire(import.meta.url);
const { registry, validatePermissions, expandLegacyPermissions } = require("../../Back-End/models/administration/Role.js");
const registryBefore = JSON.stringify(registry);
const item = key => majorPermissions.find(permission => permission.key === key);

test("fixed major presentation is independent of the detailed registry and only grants view keys", () => {
  assert.deepEqual(simplifiedPermissionSections.map(section => section.name), ["Dashboard", "Intercarting", "Order Management", "Traffic Management", "Management Approval", "Tracking", "Own Vehicle", "Vehicle Documents", "Human Resources", "Access Management"]);
  assert.equal(majorPermissions.length, 18);
  assert.equal(majorPermissions.filter(permission => !permission.administratorOnly).length, 17);
  const keys = majorPermissions.flatMap(permission => viewPermissionKeys(registry, permission));
  assert.equal(keys.length, new Set(keys).size);
  assert.ok(keys.every(key => key.endsWith(".view")));
  assert.ok(!keys.some(key => /^(vehicleMaintenance|driverManagement|inboundOutbound|warehouse)\./.test(key)));
  assert.deepEqual(viewPermissionKeys(registry, item("employeePermissions")), []);
  for (const permission of majorPermissions) {
    const selected = new Set();
    const change = planMajorPermissionChange(registry, selected, [permission], "select");
    assert.equal(selected.size, 0);
    assert.ok(change.added.every(key => key.endsWith(".view")));
    assert.equal(change.removed.length, 0);
    assert.deepEqual(validatePermissions([...change.next]), [...change.next].sort());
    assert.equal(majorPermissionState(registry, change.next, permission).checked, !permission.administratorOnly);
  }
  assert.equal(JSON.stringify(registry), registryBefore);
});

test("existing detailed/action/legacy grants survive display and unrelated edits; conflicts are reviewable drafts", () => {
  const existing = new Set(expandLegacyPermissions(["intercarting.view", "intercarting.edit", "icAccounts.payments.view", "icAccounts.payments.add", "tracking.dashboard.view", "tracking.dashboard.export", "warehouse.view"]));
  const before = [...existing];
  majorPermissions.forEach(permission => majorPermissionState(registry, existing, permission));
  assert.deepEqual([...existing], before);
  const accounts = majorPermissionState(registry, existing, item("icAccounts"));
  assert.equal(accounts.checked, false);
  assert.equal(accounts.partial, true);
  const unrelated = planMajorPermissionChange(registry, existing, [item("fleetAssets")], "select");
  before.forEach(key => assert.ok(unrelated.next.has(key)));
  assert.deepEqual(unrelated.added, ["ownVehicle.fleetAssets.view"]);
  const broaden = planMajorPermissionChange(registry, existing, [item("icAccounts")], "select");
  assert.equal(broaden.conflicts.length, 1);
  assert.match(broaden.conflicts[0].reason, /partial/);
  assert.equal(broaden.removed.length, 0);
  assert.ok(broaden.added.every(key => key.endsWith(".view")));
  const revoke = planMajorPermissionChange(registry, existing, [item("icAccounts")], "clear");
  assert.equal(revoke.conflicts.length, 1);
  assert.match(revoke.conflicts[0].reason, /action permissions/);
  assert.deepEqual(revoke.removed.sort(), ["icAccounts.payments.add", "icAccounts.payments.view"]);
  assert.deepEqual([...existing], before); // Keep Existing Access/cancel needs no restoration.
  assert.ok(revoke.next.has("warehouse.view"));
  assert.deepEqual(validatePermissions([...revoke.next]), [...revoke.next].sort());
});

test("module Select All/Clear All affect only the module; no sensitive permissions are added", () => {
  for (const section of simplifiedPermissionSections) {
    const original = new Set(["tracking.dashboard.view", "tracking.dashboard.export", "vehicleMaintenance.view"]);
    const selected = planMajorPermissionChange(registry, original, section.permissions, "select");
    assert.ok(selected.added.every(key => key.endsWith(".view")));
    assert.ok(selected.next.has("tracking.dashboard.export"));
    const cleared = planMajorPermissionChange(registry, selected.next, section.permissions, "clear");
    assert.ok(cleared.next.has("vehicleMaintenance.view"));
    section.permissions.filter(permission => !permission.administratorOnly).forEach(permission => assert.equal(majorPermissionState(registry, cleared.next, permission).checked, false));
    if (section.key === "tracking") assert.ok(cleared.conflicts.length > 0);
    else assert.ok(cleared.next.has("tracking.dashboard.export"));
    assert.deepEqual(validatePermissions([...cleared.next]), [...cleared.next].sort());
  }
});

test("all major permissions navigate independently; denied pages retain a session and administrator hierarchy", async () => {
  const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom" });
  const saved = { window: globalThis.window, localStorage: globalThis.localStorage, sessionStorage: globalThis.sessionStorage, fetch: globalThis.fetch };
  try {
    globalThis.window = { innerWidth: 1200, location: { origin: "http://fixture.test" } };
    const removedKeys = [];
    globalThis.localStorage = globalThis.sessionStorage = { getItem() { return null; }, removeItem(key) { removedKeys.push(key); } };
    const access = await server.ssrLoadModule("/src/administration/administrationAccess.js");
    const { PermissionMatrix } = await server.ssrLoadModule("/src/administration/EmployeePermissions.jsx");
    const { default: Sidebar } = await server.ssrLoadModule("/src/component/Sidebar.jsx");
    const { default: Session } = await server.ssrLoadModule("/src/administration/EmployeeSession.jsx");
    const { default: DashContent } = await server.ssrLoadModule("/src/pages/DashContent.jsx");
    const api = await server.ssrLoadModule("/src/administration/employeeSessionApi.js");
    const { default: AssetsGate } = await server.ssrLoadModule("/src/Protectedroute/AssetsProtectedRoute.jsx");
    const { default: TrackingGate } = await server.ssrLoadModule("/src/Protectedroute/TrackingProtectedRoute.jsx");
    const { default: KeyAccountGate } = await server.ssrLoadModule("/src/Protectedroute/KeyaccountProtectedRoute.jsx");
    const initializationRemovals = removedKeys.length;
    const identity = permissions => ({ id: "fixture", employeeName: "Test Employee", employeeCode: "TEST", roleStatus: "Active", mustChangePassword: false, effectivePermissions: permissions });
    const entries = {
      dashboard: ["/dashboard", "/employee-connect"], employeeConnect: ["/employee-connect", "/dashboard"],
      intercartingDashboard: ["/intercartingdash", "/intercartingdash/intercarting"], movementEntry: ["/intercartingdash/intercarting", "/intercartingdash"],
      icAccounts: ["/intercartingdash/ic-accounts", "/intercartingdash/intercarting"], orderDashboard: ["/trip-dashboard", "/trip-dashboard/key-account"],
      keyAccount: ["/trip-dashboard/key-account", "/trip-dashboard"], traffic: ["/trip-dashboard/traffic-management", "/trip-dashboard/approval-management"],
      approval: ["/trip-dashboard/approval-management", "/trip-dashboard/traffic-management"], trackingDashboard: ["/tracking", "/tracking-updates"],
      trackingUpdates: ["/tracking-updates", "/tracking"], ownVehicleDashboard: ["/ownvehicledetaildash", "/assets"],
      vehicleRegistration: ["/ownvehicledetaildash/ownvehicledetails", "/assets"], fleetAssets: ["/assets", "/ownvehicledetaildash/ownvehicledetails"],
      vehicleDocuments: ["/vehicle-documents", "/vehicle-maintenance"], humanResources: ["/human-resources/dashboard", "/access-management/employee-login"],
      employeeLogin: ["/access-management/employee-login", "/access-management/employee-permissions"],
    };
    const render = (node, employee, path) => renderToString(React.createElement(MemoryRouter, { initialEntries: [path] },
      React.createElement(access.AdministrationContext.Provider, { value: { permissions: { humanResources: true, accessManagement: true } } },
        React.createElement(access.EmployeeAccessContext.Provider, { value: employee },
          React.createElement(access.EmployeeSessionContext.Provider, { value: { employee, refresh() {}, logout() { throw new Error("Unexpected logout"); }, clear() { throw new Error("Unexpected session clear"); } } }, node)))));
    const page = path => React.createElement(Routes, null, React.createElement(Route, { path, element: React.createElement(Session) }, React.createElement(Route, { index: true, element: React.createElement("p", null, "AUTHORIZED_CONTENT") })));
    for (const [key, [authorized, denied]] of Object.entries(entries)) {
      const employee = identity([...planMajorPermissionChange(registry, new Set(), [item(key)], "select").next]);
      assert.equal(access.canEmployeeAccessPath(employee, authorized), true, key);
      assert.equal(access.canEmployeeAccessPath(employee, denied), false, key);
      assert.ok(render(page(authorized), employee, authorized).includes("AUTHORIZED_CONTENT"), key);
      const blocked = render(page(denied), employee, denied);
      assert.ok(!blocked.includes("AUTHORIZED_CONTENT"), key);
      assert.match(blocked, /Access restricted/);
      assert.ok(!blocked.includes('<h1>My Profile</h1>'));
      const sidebar = render(React.createElement(Sidebar, { employee, collapsed: false, setCollapsed() {} }), employee, authorized);
      for (const removed of ["Vehicle Maintenance", "Driver Management", "Inbound &amp; Outbound", "Warehouse"]) assert.ok(!sidebar.includes(`>${removed}<`));
      assert.ok(!sidebar.includes(`href="${denied}"`), key);
      for (const permission of employee.effectivePermissions) assert.ok(permission.endsWith(".view"));
    }
    const employee = identity(["intercarting.dailyLogs.view", "intercarting.dailyLogs.edit", "icAccounts.view"]);
    for (const [Gate, path, permission] of [[AssetsGate, "/assets", "ownVehicle.fleetAssets.view"], [TrackingGate, "/tracking-updates", "tracking.updates.view"], [KeyAccountGate, "/trip-dashboard/key-account", "orderManagement.orders.view"]]) {
      const node = React.createElement(Gate, null, "AUTHORIZED_GATE_CONTENT");
      assert.ok(render(node, identity([permission]), path).includes("AUTHORIZED_GATE_CONTENT"));
      const blocked = render(node, identity([]), path);
      assert.match(blocked, /Access restricted/);
      assert.ok(!blocked.includes("AUTHORIZED_GATE_CONTENT"));
    }
    const lifecycleBlocked = render(React.createElement(KeyAccountGate, null, "ORDER_LIFECYCLE"), identity(["orderManagement.orders.view"]), "/trip-dashboard/key-account/orders/000000000000000000000001");
    assert.match(lifecycleBlocked, /Access restricted/);
    assert.ok(!lifecycleBlocked.includes("ORDER_LIFECYCLE"));
    const html = renderToString(React.createElement(PermissionMatrix, { registry, selected: new Set(employee.effectivePermissions), disabled: false, onPermissionAction() {}, onSectionAction() {} }));
    assert.equal((html.match(/<article /g) || []).length, 18);
    assert.equal((html.match(/type="checkbox"/g) || []).length, 28); // 18 major controls + 10 module selectors.
    for (const hidden of ["View Only", "Select Row", "Clear Row", "Page-specific restrictions", "Daily Logs", "Monthly Logs", "Generate Credentials"]) assert.ok(!html.includes(hidden));
    assert.match(html, /Partial existing access/);
    assert.match(html, /Administrator-only/);
    const connect = identity(["dashboard.employeeConnect.view"]);
    const connectHtml = render(React.createElement(DashContent, { employeeConnectOnly: true }), connect, "/employee-connect");
    assert.match(connectHtml, /aria-label="Employee Connect"/);
    assert.ok(!connectHtml.includes("Dashboard Overview"));
    assert.ok(!connectHtml.includes("Loading dashboard"));
    const adminSidebar = render(React.createElement(Sidebar, { employee: null, collapsed: false, setCollapsed() {} }), null, "/intercartingdash");
    assert.ok(adminSidebar.includes(">Movement Entry<") && adminSidebar.includes(">IC Accounts<"));
    assert.ok(!adminSidebar.includes(">Employee Connect<"));
    // A denied API request does not discard the verified employee identity.
    api.setVerifiedEmployee(connect);
    const events = [];
    globalThis.window.dispatchEvent = event => events.push(event.type);
    globalThis.fetch = async () => new Response(JSON.stringify({ message: "Not authorized" }), { status: 403 });
    assert.equal((await api.employeeFetch("http://fixture.test/denied")).status, 403);
    assert.equal(api.getVerifiedEmployee().id, connect.id);
    assert.deepEqual(events, ["employee-permissions-denied"]);
    assert.equal(removedKeys.length, initializationRemovals);
    api.clearEmployeeRequests();
  } finally { Object.assign(globalThis, saved); await server.close(); }
});
