import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToString } from "react-dom/server";
import { createServer } from "vite";

test("combined issue report preserves format, filters, API permissions and CSV restrictions", async () => {
  const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: "custom" });
  const saved = { window: globalThis.window, localStorage: globalThis.localStorage, sessionStorage: globalThis.sessionStorage };
  try {
    globalThis.window = { innerWidth: 1200, location: { origin: "http://fixture.test" } };
    globalThis.localStorage = globalThis.sessionStorage = { getItem() { return null; }, removeItem() {} };
    const report = await server.ssrLoadModule("/src/intercarting/issueReport.js");
    const { VehicleDailyReport } = await server.ssrLoadModule("/src/intercarting/Vehicledetails.jsx");
    const access = await server.ssrLoadModule("/src/administration/administrationAccess.js");
    const identity = permissions => ({ roleStatus: "Active", mustChangePassword: false, effectivePermissions: permissions });
    const maintenanceOnly = identity(["intercarting.maintenanceReports.view", "intercarting.maintenanceReports.export"]);
    const absentOnly = identity(["intercarting.absentReports.view", "intercarting.absentReports.export"]);
    const both = identity([...maintenanceOnly.effectivePermissions, ...absentOnly.effectivePermissions]);
    const rows = [
      { vehicleId: 1, key: "m1", type: "Maintenance", date: "2026-12-10", site: "North", vehicleNumber: "M1", transporter: "Carrier", observation: 'Repair, "engine"', status: "Open" },
      { vehicleId: 2, key: "a1", type: "Absent", date: "2026-12-14", site: "South", vehicleNumber: "A1", transporter: "Other", observation: "Driver absent", status: "Closed", closingDate: "2026-12-15", remarks: "Returned" },
      { vehicleId: 3, key: "m2", type: "Maintenance", date: "2026-12-12", site: "South", vehicleNumber: "M2", transporter: "Carrier", observation: "Tyre", status: "Closed", closingDate: "2026-12-13", remarks: "=formula" },
    ];
    for (const [employee, expected] of [[null, ["maintenance", "absent"]], [both, ["maintenance", "absent"]], [maintenanceOnly, ["maintenance"]], [absentOnly, ["absent"]], [identity([]), []]]) {
      const calls = [];
      const result = await report.loadIssueReports(employee, async item => {
        calls.push([item.report, item.module]);
        // Even a wrongly mixed API response must not expose the other issue type.
        return { data: { issues: rows } };
      });
      assert.deepEqual(calls.map(call => call[0]), expected);
      calls.forEach(([kind, module]) => assert.equal(module, `intercarting.${kind === "absent" ? "absentReports" : "maintenanceReports"}`));
      assert.deepEqual(result.map(row => row.date), result.map(row => row.date).sort().reverse());
      assert.ok(result.every(row => expected.includes(row.type.toLowerCase())));
    }
    await assert.rejects(report.loadIssueReports(both, async () => { throw new Error("Permission rejected"); }), /Permission rejected/);
    const combined = await report.loadIssueReports(both, async () => ({ data: { issues: rows } }));
    assert.deepEqual(combined.map(row => row.vehicleNumber), ["A1", "M2", "M1"]);
    for (const [filters, vehicles] of [
      [{}, ["A1", "M2", "M1"]], [{ type: "Absent" }, ["A1"]], [{ type: "Maintenance" }, ["M2", "M1"]],
      [{ from: "2026-12-12", to: "2026-12-14" }, ["A1", "M2"]], [{ site: "South", status: "Closed", query: "carrier" }, ["M2"]],
      [{ query: "returned" }, ["A1"]], [{ status: "Open" }, ["M1"]], [{ to: "2026-12-09" }, []],
    ]) assert.deepEqual(report.filterIssueRows(combined, filters).map(row => row.vehicleNumber), vehicles);
    const restrictedExport = identity(["intercarting.maintenanceReports.view", "intercarting.absentReports.view", "intercarting.absentReports.export"]);
    assert.deepEqual(report.exportableIssueRows(combined, restrictedExport).map(row => row.vehicleNumber), ["A1"]);
    assert.deepEqual(report.exportableIssueRows(combined, identity(["intercarting.absentReports.export"])), []);
    const csv = report.issueReportCsv(combined, both);
    assert.equal(csv.charCodeAt(0), 0xfeff);
    assert.equal(csv.split("\r\n").length, 4);
    assert.equal(csv.split("\r\n")[0].slice(1), '"Sl No","Open Date","Site","Veh No","Transporter","Issue Type","Open Remarks","Status","Close Date","Close Remarks"');
    assert.match(csv, /"14-12-2026"/);
    assert.match(csv, /"Repair, ""engine"""/);
    assert.ok(csv.includes('"\'=formula"'));
    const partialCsv = report.issueReportCsv(report.filterIssueRows(combined, { site: "South" }), restrictedExport);
    assert.ok(partialCsv.includes('"A1"'));
    assert.ok(!partialCsv.includes('"M2"'));
    for (const employee of [null, both, maintenanceOnly, absentOnly, identity([])]) {
      const html = renderToString(React.createElement(access.EmployeeAccessContext.Provider, { value: employee }, React.createElement(VehicleDailyReport, { onBack() {} })));
      assert.match(html, /<h1>Maintenance &amp; Absent Report<\/h1>/);
      assert.equal((html.match(/<table>/g) || []).length, 1);
      assert.match(html, /Intercarting Vehicle Breakdown &amp; Absent Reports/);
      assert.ok(!html.includes("daily-report-select"));
      assert.equal((html.match(/<select/g) || []).length, 3); // Site, Issue, Status; no header selector.
      assert.match(html, /<option value="" selected="">All types<\/option>/);
      const expected = report.allowedIssueTypes(employee).map(item => item.type);
      for (const type of ["Maintenance", "Absent"]) assert.equal(html.includes(`<option>${type}</option>`), expected.includes(type));
      assert.equal(html.includes("Download CSV"), report.allowedIssueTypes(employee, "export").length > 0);
      assert.match(html, /Showing <!-- -->0<!-- --> of <!-- -->0<!-- --> records/);
    }
  } finally { Object.assign(globalThis, saved); await server.close(); }
});
