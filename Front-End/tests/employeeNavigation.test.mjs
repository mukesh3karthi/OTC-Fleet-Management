import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToString } from "react-dom/server";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { createServer } from "vite";

test("shared administrator hierarchy and employee route isolation", async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: "custom" });
  const saved = { fetch: globalThis.fetch, window: globalThis.window, localStorage: globalThis.localStorage, sessionStorage: globalThis.sessionStorage };
  try {
    globalThis.window = { innerWidth: 1200, location: { origin: "http://fixture.test" } };
    globalThis.localStorage = globalThis.sessionStorage = { getItem() { return null; }, removeItem() {} };
    const access = await server.ssrLoadModule("/src/administration/administrationAccess.js");
    const { default: Sidebar } = await server.ssrLoadModule("/src/component/Sidebar.jsx");
    const { default: Layout } = await server.ssrLoadModule("/src/administration/EmployeeSession.jsx");
    const { default: Toast } = await server.ssrLoadModule("/src/icaccounts/ICAccountsToast.jsx");
    const employee = { id: "fixture", roleStatus: "Active", mustChangePassword: false, effectivePermissions: [
      "dashboard.view", "intercarting.dashboard.view", "intercarting.movementEntry.view",
      "intercarting.vehicleDetails.view", "intercarting.dailyLogs.view", "intercarting.monthlyLogs.view",
      "intercarting.maintenanceReports.view", "intercarting.absentReports.view",
      "icAccounts.view", "icAccounts.monthlyEntry.view", "orderManagement.dashboard.view", "orderManagement.orders.view",
      "trafficManagement.view", "managementApproval.view", "tracking.dashboard.view", "tracking.updates.view",
      "tracking.vehicleAllocation.view", "tracking.vehicleDetails.view", "tracking.tripDetails.view",
      "tracking.projectMovement.view", "tracking.lineMovement.view", "tracking.craneMovement.view",
      "tracking.intercartingMovement.view", "ownVehicle.dashboard.view", "ownVehicle.vehicleRegistration.view",
      "ownVehicle.fleetAssets.view", "vehicleDocuments.view", "vehicleMaintenance.view", "driverManagement.view", "inboundOutbound.view", "warehouse.view",
      "humanResources.view", "humanResources.dashboard.view", "humanResources.employeeManagement.view",
      "accessManagement.view", "accessManagement.employees.view",
    ] };
    const render = (node, identity, path) => renderToString(React.createElement(MemoryRouter, { initialEntries: [path] },
      React.createElement(access.AdministrationContext.Provider, { value: { permissions: { humanResources: true, accessManagement: true } } },
        React.createElement(access.EmployeeAccessContext.Provider, { value: identity }, node))));
    const sidebar = (identity, path = "/intercartingdash", collapsed = false) => render(React.createElement(Sidebar, { employee: identity, collapsed, setCollapsed() {} }), identity, path);
    for (const identity of [employee, null]) {
      const html = sidebar(identity);
      const labels = ["Operations", "Dashboard", "Intercarting", "Movement Entry", "IC Accounts", "Order Management", "Traffic Management", "Management Approval", "Live", "Tracking", "Own Vehicle", "Vehicle Documents", "Administration", "Human Resources", "Access Management"];
      let position = -1;
      for (const label of labels) { const next = html.indexOf(">" + label + "<", position + 1); assert.ok(next > position, label); position = next; }
      assert.ok(!html.includes("Daily / Monthly Logs"));
      assert.ok(!html.includes("Maintenance &amp; Absent Reports"));
      const intercartingMenu = html.slice(html.indexOf(">Intercarting<"), html.indexOf(">Order Management<"));
      assert.deepEqual([...intercartingMenu.matchAll(/class="sidebar-submenu-text">([^<]+)</g)].map(match => match[1]), ["Movement Entry", "IC Accounts"]);
      if (identity) assert.ok(!html.includes(">Employee Welcome<"));
      const nested = sidebar(identity, "/trip-dashboard/key-account");
      assert.match(nested, /sidebar-submenu-link active/);
      assert.match(nested, /Key-Account/);
      const collapsed = sidebar(identity, "/intercartingdash", true);
      assert.ok(!collapsed.includes(">Movement Entry<"));
      for (const path of ["/vehicle-maintenance", "/driver-management", "/inbound-outbound", "/warehouse"]) {
        for (const markup of [html, collapsed, sidebar(identity, path)]) {
          assert.ok(!markup.includes(`href="${path}"`), `hidden sidebar module: ${path}`);
          for (const label of ["Vehicle Maintenance", "Driver Management", "Inbound &amp; Outbound", "Warehouse"])
            assert.ok(!markup.includes(`>${label}<`), label);
        }
      }
      assert.ok(sidebar(identity, "/tracking").includes(">Tracking Updates<"));
    }
    const empty = { ...employee, effectivePermissions: [] };
    const emptyHtml = sidebar(empty);
    for (const heading of ["Operations", "Live", "Administration"]) assert.ok(!emptyHtml.includes(">" + heading + "<"));
    const parent = { ...employee, effectivePermissions: ["intercarting.dashboard.view", "icAccounts.view", "accessManagement.view", "humanResources.view"] };
    for (const path of ["/intercartingdash/intercarting/daily-logs", "/intercartingdash/reports/issues", "/intercartingdash/ic-accounts/payments", "/access-management/employee-login", "/human-resources/daily-attendance"])
      assert.equal(access.canEmployeeAccessPath(parent, path), false, path);
    const accountsOnly = { ...employee, effectivePermissions: ["icAccounts.view"] };
    assert.match(sidebar(accountsOnly, "/intercartingdash/ic-accounts"), /href="\/intercartingdash\/ic-accounts"/);
    assert.ok(!sidebar(accountsOnly).includes(">Movement Entry<"));
    const movementOnly = { ...employee, effectivePermissions: ["intercarting.movementEntry.view"] };
    assert.ok(sidebar(movementOnly).includes(">Movement Entry<"));
    assert.ok(!sidebar(movementOnly).includes(">IC Accounts<"));
    for (const [module, path] of [
      ["maintenanceReports", "/intercartingdash/reports/issues"],
      ["absentReports", "/intercartingdash/reports/absent"],
      ["inOutReports", "/intercartingdash/reports/inout"],
      ["vehicleDetails", "/intercartingdash/intercarting/vehicle-details"],
      ["dailyLogs", "/intercartingdash/intercarting/daily-logs"],
      ["monthlyLogs", "/intercartingdash/intercarting/monthly-logs"],
      ["orders", "/intercartingdash/intercarting/intercarting-orders"],
    ]) {
      const identity = { ...employee, effectivePermissions: [`intercarting.${module}.view`] };
      const html = sidebar(identity, "/employee/profile");
      assert.ok(html.includes(`href="${path}"`), `child-only navigation: ${module}`);
      assert.ok(!html.includes(">Movement Entry<"));
      assert.ok(!html.includes(">IC Accounts<"));
      assert.equal(access.canEmployeeAccessPath(identity, path), true);
      assert.equal(access.canEmployeeAccessPath(identity, "/intercartingdash"), false);
    }
    assert.equal(access.canEmployeeAccessPath(accountsOnly, "/intercartingdash"), false);
    const route = path => React.createElement(Routes, null, React.createElement(Route, { path, element: React.createElement(Layout) }, React.createElement(Route, { index: true, element: React.createElement("p", null, "AUTHORIZED_PAGE") })));
    for (const path of ["/dashboard", "/intercartingdash", "/trip-dashboard/key-account", "/tracking", "/ownvehicledetaildash", "/vehicle-documents", "/vehicle-maintenance", "/driver-management", "/human-resources/dashboard", "/access-management/employee-login"]) {
      const session = identity => render(React.createElement(access.EmployeeSessionContext.Provider, { value: { employee: identity, refresh() {}, logout() {}, clear() {} } }, route(path)), identity, path);
      assert.ok(session(employee).includes("AUTHORIZED_PAGE"), path);
      assert.ok(!session(empty).includes("AUTHORIZED_PAGE"), path);
    }
    const { default: MonthlyEntry } = await server.ssrLoadModule("/src/icaccounts/MonthlyEntry.jsx");
    const monthly = render(React.createElement(Toast, null, React.createElement(MonthlyEntry, { month: "2026-12", current: { entries: [], payments: [], locked: false }, all: [], setMonth() {}, reload() {} })), employee, "/intercartingdash/ic-accounts/monthly-entry");
    assert.match(monthly, /<button disabled=""><svg[^]*?New month<\/button>/);
    assert.match(monthly, /<button disabled=""[^]*?Import vehicles<\/button>/);
    const { default: EmployeeLogin } = await server.ssrLoadModule("/src/administration/EmployeeLogin.jsx");
    const employees = render(React.createElement(EmployeeLogin), employee, "/access-management/employee-login");
    assert.ok(!employees.includes("Add Employee"));
    const sessionApi = await server.ssrLoadModule("/src/administration/employeeSessionApi.js");
    const accountApi = await server.ssrLoadModule("/src/icaccounts/icAccountsApi.js");
    let requests = 0;
    accountApi.icAccountsApi.defaults.adapter = async config => {
      requests++;
      return { data: { owner: sessionApi.getVerifiedEmployee().id }, status: 200, headers: {}, config };
    };
    sessionApi.setVerifiedEmployee(employee);
    assert.equal((await accountApi.getAccountsData("/months")).data.owner, employee.id);
    const nextEmployee = { ...employee, id: "second" };
    sessionApi.setVerifiedEmployee(nextEmployee);
    assert.equal((await accountApi.getAccountsData("/months")).data.owner, "second");
    assert.equal(requests, 2);
    sessionApi.clearEmployeeRequests();
    for (const [permission, path, sibling] of [
      ["intercarting.dailyLogs.view", "/intercartingdash/intercarting/daily-logs", "/intercartingdash/intercarting/monthly-logs"],
      ["intercarting.monthlyLogs.view", "/intercartingdash/intercarting/monthly-logs", "/intercartingdash/intercarting/daily-logs"],
      ["intercarting.absentReports.view", "/intercartingdash/reports/absent", "/intercartingdash/reports/issues"],
      ["intercarting.maintenanceReports.view", "/intercartingdash/reports/issues", "/intercartingdash/reports/absent"],
      ["tracking.updates.view", "/tracking-updates", "/tracking"],
      ["tracking.vehicleAllocation.view", "/tracking-input", "/tracking-updates"],
      ["humanResources.dailyAttendance.view", "/human-resources/daily-attendance", "/human-resources/monthly-attendance"],
    ]) {
      const identity = { ...employee, effectivePermissions: [permission] };
      assert.equal(access.canEmployeeAccessPath(identity, path), true, path);
      assert.equal(access.canEmployeeAccessPath(identity, sibling), false, sibling);
      const html = sidebar(identity, path);
      assert.ok(!html.includes(`href="${sibling}"`), sibling);
    }
    const modules = [];
    sessionApi.setVerifiedEmployee(employee);
    globalThis.fetch = async (_url, options) => {
      const module = new Headers(options.headers).get("X-Employee-Module");
      modules.push(module);
      return new Response(JSON.stringify({ module }), { status: 200 });
    };
    const [dailyResponse, monthlyResponse] = await Promise.all([
      sessionApi.employeeModuleFetch("intercarting.dailyLogs", "http://fixture.test/vehicles"),
      sessionApi.employeeModuleFetch("intercarting.monthlyLogs", "http://fixture.test/vehicles"),
    ]);
    assert.equal((await dailyResponse.json()).module, "intercarting.dailyLogs");
    assert.equal((await monthlyResponse.json()).module, "intercarting.monthlyLogs");
    assert.deepEqual(modules, ["intercarting.dailyLogs", "intercarting.monthlyLogs"]);
    // Rendering these entry components catches missing hooks and out-of-scope permissions.
    globalThis.window.location.pathname = "/tracking-updates";
    const { default: Tripdetails } = await server.ssrLoadModule("/src/Tracking/Tripdetails.jsx");
    assert.doesNotThrow(() => render(React.createElement(Tripdetails), employee, "/tracking-updates"));
    globalThis.window.location.pathname = "/crane-vehicles/trip/movement/allocation";
    const { CraneJourneyPopup } = await server.ssrLoadModule("/src/Tracking/CraneVehicles.jsx");
    assert.doesNotThrow(() => render(React.createElement(CraneJourneyPopup), employee, "/crane-vehicles/trip/movement/allocation"));
  } finally { Object.assign(globalThis, saved); await server.close(); }
});
