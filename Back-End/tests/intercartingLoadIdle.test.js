"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { pathToFileURL } = require("node:url");
const express = require("express");
const Vehicle = require("../models/Intercarting");
const Billing = require("../models/icaccounts/ICCustomerBilling");
const controller = require("../controllers/intercarting");
const sourcePath = path.resolve(__dirname, "../../Front-End/src/intercarting/Dailylog.jsx");
const source = fs.readFileSync(sourcePath, "utf8");
const descriptions = {
  "2026-12-12": "Parking to On the way Loc-009",
  "2026-12-13": "On the way Loc-009 to Nearby Loc-009",
};
const fixture = (id = 1, siteName = "KUDLIGI") => ({
  id, vehicleNumber: "FIXTURE1", siteName, customerName: "JSW", status: "Active",
  vehicleStatus: "Active", attendance: "Present", closedIssues: [],
  vehicleInDate: "2026-12-01", dailyLogDate: "2026-12-13",
  loadIdle: "LATEST MASTER DESCRIPTION MUST NOT LEAK",
  dailyLoadIdleLogs: { ...descriptions },
  dailyKmLogs: { "2026-12-12": 42, "2026-12-13": 3 },
  dailyClosingKmLogs: { "2026-12-11": 40251, "2026-12-12": 40293, "2026-12-13": 40296 },
  monthOpenKm: 40251, monthlyOpenKmLogs: { "2026-12": 40251 },
  billingPeriodOpenKmLogs: { "2026-12-01_2026-12-31": 40251 },
  startingKm: 40293, closingKm: 40296, todayKm: 3, monthlyKm: 45,
  billingPeriod: { billingFrom: "2026-12-01", billingTo: "2026-12-31" },
});
async function frontContext() {
  const { getSavedOpeningKm } = await import(pathToFileURL(path.join(path.dirname(sourcePath), "openingKm.js")).href);
  const context = vm.createContext({ Map, getSavedOpeningKm, console, useMemo: fn => fn() });
  vm.runInContext(source.slice(source.indexOf("const normalizeText"), source.indexOf("const BulkEditRow")) +
    "\nthis.selected = getVehicleForSelectedDate;", context);
  return context;
}
const filterSource = source.slice(source.indexOf("  const filteredVehicles = useMemo("), source.indexOf("  const totalPages ="));
function select(context, records, date, site = "") {
  Object.assign(context, { vehicles: records, selectedDate: date, selectedSite: site, searchTerm: "",
    vehiclesForSelectedDate: records.map(record => context.selected(record, date)) });
  vm.runInContext("{ " + filterSource + " this.filteredVehicles = filteredVehicles; }", context);
  return context.filteredVehicles;
}

test("selected operational date, allocation and site isolate Load / Idle, including missing values", async () => {
  const front = await frontContext();
  const records = [fixture(), fixture(2, "OTHER SITE")];
  vm.runInContext(source.slice(source.indexOf("  const buildBulkRows ="), source.indexOf("  const [issuesReady,")) +
    "\nthis.editRows = buildBulkRows;", front);
  records[1].dailyLoadIdleLogs = { "2026-12-12": "Other allocation" };
  const before = structuredClone(records);
  for (const [date, expected] of [...Object.entries(descriptions), ["2026-12-14", ""]]) {
    const allSites = select(front, records, date);
    assert.equal(allSites.length, 2);
    const ownSite = select(front, records, date, "KUDLIGI");
    assert.equal(ownSite.length, 1);
    assert.equal(ownSite[0].id, 1);
    assert.equal(ownSite[0].loadIdle, expected);
    front.selectedSiteVehicles = ownSite;
    assert.equal(front.editRows([])[0].loadIdle, expected);
    assert.equal(front.selected(records[0], date).loadIdle, expected); // refresh/reselection
  }
  const legacy = { ...fixture(), dailyLoadIdleLogs: undefined };
  assert.equal(front.selected(legacy, legacy.dailyLogDate).loadIdle, "");
  const blank = { ...fixture(), dailyLoadIdleLogs: new Map([["2026-12-12", ""], ["2026-12-13", "Same"], ["2026-12-14", "Same"]]) };
  assert.equal(front.selected(blank, "2026-12-12").loadIdle, "");
  assert.equal(front.selected(blank, "2026-12-13").loadIdle, "Same");
  assert.equal(front.selected(blank, "2026-12-14").loadIdle, "Same");
  assert.deepEqual(records, before);
});

test("actual JSON API and save controller preserve descriptions on other dates and allocations", async () => {
  let records = [fixture(), fixture(2, "OTHER SITE")];
  const originals = { find: Vehicle.find, one: Vehicle.findOne, update: Vehicle.findOneAndUpdate, billing: Billing.find };
  Vehicle.find = () => ({ sort: async () => records.map(row => new Vehicle(row)) });
  Vehicle.findOne = async ({ id }) => new Vehicle(records.find(row => row.id === id));
  Billing.find = () => ({ lean: async () => [] });
  Vehicle.findOneAndUpdate = async ({ id }, update) => {
    records = records.map(row => row.id === id ? { ...row, ...structuredClone(update.$set) } : row);
    return new Vehicle(records.find(row => row.id === id));
  };
  const app = express();
  app.use(express.json());
  app.get("/vehicles", controller.getVehicles);
  app.put("/daily-log", controller.bulkUpdateDailyLog);
  const server = app.listen(0, "127.0.0.1");
  await new Promise(resolve => server.once("listening", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    for (const [date, expected] of [...Object.entries(descriptions), ["2026-12-14", ""]]) {
      const payload = await (await fetch(base + "/vehicles?date=" + date)).json();
      assert.equal(payload.vehicles[0].loadIdle, expected);
      assert.equal(payload.vehicles[0].dailyLoadIdleLogs["2026-12-12"], descriptions["2026-12-12"]);
    }
    const other = structuredClone(records[1]);
    const save = async (date, todayKm, loadIdle, include = true) => {
      const response = await fetch(base + "/daily-log", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ selectedDate: date, vehicles: [{ id: 1, todayKm, monthOpenKm: 40251, vehicleStatus: "Active", attendance: "Present", ...(include ? { loadIdle } : {}) }] }) });
      assert.equal(response.status, 200, JSON.stringify(await response.json()));
    };
    await save("2026-12-12", 42, "Corrected December 12");
    assert.equal(records[0].dailyLoadIdleLogs["2026-12-12"], "Corrected December 12");
    assert.equal(records[0].dailyLoadIdleLogs["2026-12-13"], descriptions["2026-12-13"]);
    assert.equal(records[0].loadIdle, "LATEST MASTER DESCRIPTION MUST NOT LEAK");
    assert.equal(records[0].dailyLogDate, "2026-12-13");
    await save("2026-12-13", 3, "");
    assert.equal(records[0].dailyLoadIdleLogs["2026-12-13"], ""); // clearing must not carry previous text
    await save("2026-12-12", 42, undefined, false);
    assert.equal(records[0].dailyLoadIdleLogs["2026-12-12"], "Corrected December 12");
    assert.equal(records[0].dailyLoadIdleLogs["2026-12-14"], undefined);
    assert.deepEqual(records[1], other);
    const refreshed = await (await fetch(base + "/vehicles?date=2026-12-12")).json();
    const front = await frontContext();
    assert.equal(front.selected(refreshed.vehicles[0], "2026-12-12").loadIdle, "Corrected December 12");
    assert.equal(records[0].monthlyKm, 45);
    assert.equal(records[0].startingKm, 40293);
    assert.equal(records[0].closingKm, 40296);
  } finally {
    Vehicle.find = originals.find; Vehicle.findOne = originals.one;
    Vehicle.findOneAndUpdate = originals.update; Billing.find = originals.billing;
    server.closeAllConnections(); await new Promise(resolve => server.close(resolve));
  }
});

test("Excel and PDF consume the same date-specific descriptions as view and edit rows", async () => {
  const front = await frontContext();
  const ExcelJS = require(path.resolve(__dirname, "../../Front-End/node_modules/exceljs"));
  let workbook, pdf;
  Object.assign(front, {
    ExcelJS: { Workbook: class extends ExcelJS.Workbook {
      constructor() { super(); workbook = this; }
      addWorksheet(...args) {
        const sheet = super.addWorksheet(...args);
        const addRows = sheet.addRows.bind(sheet);
        // ExcelJS uses instanceof Array; bridge the isolated VM's array realm.
        sheet.addRows = rows => addRows(Array.from(rows, row => Array.from(row)));
        return sheet;
      }
    } },
    Blob, URL: { createObjectURL: () => "fixture-report", revokeObjectURL() {} },
    document: { createElement: () => ({ click() {}, remove() {} }), body: { appendChild() {} } },
    setTimeout: callback => callback(), showToast(message, type) { assert.notEqual(type, "error", message); },
    createFileName: extension => "fixture." + extension,
    formatSelectedDate: value => value,
    jsPDF: class { setFontSize() {} text() {} save() {} },
    autoTable(document, options) { pdf = options; },
  });
  vm.runInContext(source.slice(source.indexOf("  const downloadStyledStatusExcel ="), source.indexOf("  const confirmDownload =")) +
    "\nthis.excel = downloadStyledStatusExcel; this.pdf = downloadPdf;", front);
  const exportSource = source.slice(source.indexOf("  const exportRows = useMemo("), source.indexOf("  const createFileName ="));
  for (const [date, expected] of [...Object.entries(descriptions), ["2026-12-14", ""]]) {
    select(front, [fixture()], date);
    vm.runInContext("{ " + exportSource + " this.exportRows = exportRows; }", front);
    front.pdf();
    assert.equal(pdf.body[0][11], expected || "-");
    for (const type of ["daily", "monthly"]) {
      await front.excel(type);
      assert.equal(workbook.worksheets[0].getRow(3).getCell(11).value, expected);
    }
  }
});
