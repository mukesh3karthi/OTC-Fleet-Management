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
const expected = [
  ["2026-12-02", 237437, 237437, 0, 0],
  ["2026-12-03", 237437, 237460, 23, 23],
  ["2026-12-04", 237460, 237568, 108, 131],
  ["2026-12-05", 237568, 237591, 23, 154],
  ["2026-12-09", 237591, 237632, 41, 195],
  ["2026-12-10", 237632, 237666, 34, 229],
  ["2026-12-13", 237666, 237666, 0, 229],
  ["2026-12-14", 237666, 237666, 0, 229],
];
const fixture = () => ({
  id: 32, vehicleNumber: "TN88J9178", siteName: "Karur", customerName: "Derrik Lifter",
  status: "Released", activeStatus: false, vehicleStatus: "Released", closedIssues: [],
  vehicleInDate: "2026-12-01", dailyLogDate: "2026-12-13",
  monthOpenKm: 237437, monthlyOpenKmLogs: { "2026-12": 237437 },
  startingKm: 999999, closingKm: 999999, todayKm: 999,
  dailyStartingKmLogs: Object.fromEntries(expected.slice(0, -1).map(([date, start]) => [date, start])),
  dailyClosingKmLogs: Object.fromEntries(expected.slice(0, -1).map(([date, , close]) => [date, close])),
  dailyKmLogs: Object.fromEntries(expected.slice(0, -1).map(([date, , , today]) => [date, today])),
  dailyVehicleStatusLogs: Object.fromEntries(expected.slice(0, -1).map(([date]) => [date, "Active"])),
  dailyLoadIdleLogs: { "2026-12-04": "Loc-700 to Loc-101" },
  billingPeriod: { billingFrom: "2026-12-01", billingTo: "2026-12-31" },
});
async function frontContext() {
  const { getSavedOpeningKm } = await import(pathToFileURL(path.join(path.dirname(sourcePath), "openingKm.js")).href);
  const context = vm.createContext({ Map, getSavedOpeningKm, console, useMemo: fn => fn() });
  vm.runInContext(source.slice(source.indexOf("const normalizeText"), source.indexOf("const BulkEditRow")) +
    "\nthis.selected = getVehicleForSelectedDate; this.display = displayKm;", context);
  vm.runInContext(source.slice(source.indexOf("  const buildBulkRows ="), source.indexOf("  const [issuesReady,")) +
    "\nthis.editRows = buildBulkRows;", context);
  return context;
}
const readings = vehicle => [vehicle.startingKm, vehicle.closingKm, vehicle.todayKm, vehicle.monthlyKm];

test("real GET JSON, frontend and bulk popup preserve all supplied historical readings", async () => {
  const original = { find: Vehicle.find, one: Vehicle.findOne, update: Vehicle.findOneAndUpdate, billing: Billing.find };
  const record = fixture(), before = structuredClone(record);
  Vehicle.find = () => ({ sort: async () => [new Vehicle(record)] });
  Vehicle.findOne = async () => new Vehicle(record);
  Vehicle.findOneAndUpdate = () => { throw new Error("Historical reads must never write"); };
  Billing.find = () => ({ lean: async () => [] });
  const app = express(); app.get("/", controller.getVehicles); app.get("/:id", controller.getVehicleById);
  const server = app.listen(0, "127.0.0.1");
  await new Promise(resolve => server.once("listening", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const front = await frontContext();
  try {
    for (const [date, ...values] of expected) {
      const response = await fetch(base + "/?date=" + date);
      assert.equal(response.status, 200);
      const vehicle = (await response.json()).vehicles[0];
      assert.deepEqual(readings(vehicle), values, "GET " + date);
      assert.equal(vehicle.dailyStartingKmLogs["2026-12-04"], 237460);
      assert.equal(vehicle.dailyClosingKmLogs["2026-12-04"], 237568);
      assert.equal(vehicle.dailyKmLogs["2026-12-04"], 108);
      assert.equal(vehicle.dailyVehicleStatusLogs["2026-12-04"], "Active");
      assert.equal(vehicle.monthlyOpenKmLogs["2026-12"], 237437);
      const selected = front.selected(vehicle, date);
      assert.deepEqual(readings(selected), values, "table " + date);
      Object.assign(front, { selectedDate: date, selectedSiteVehicles: [selected] });
      assert.deepEqual(readings(front.editRows([])[0]), values, "edit " + date);
      if (date === "2026-12-04") {
        assert.equal(selected.loadIdle, "Loc-700 to Loc-101");
        front.filteredVehicles = [selected];
        vm.runInContext("{ " + source.slice(source.indexOf("  const activeVehicles ="), source.indexOf("  const maintenanceRows =")) + " this.active = activeVehicles; }", front);
        assert.equal(front.active, 1);
      }
      const single = await (await fetch(base + "/32?date=" + date)).json();
      assert.deepEqual(readings(single.vehicle), values, "single GET " + date);
    }
    assert.equal(front.display(0), 0);
    assert.deepEqual(record, before);
  } finally {
    Vehicle.find = original.find; Vehicle.findOne = original.one;
    Vehicle.findOneAndUpdate = original.update; Billing.find = original.billing;
    server.closeAllConnections(); await new Promise(resolve => server.close(resolve));
  }
});

test("saved zero wins; missing dates use only earlier closes, including across periods", async () => {
  const front = await frontContext();
  const record = fixture();
  record.dailyStartingKmLogs["2026-12-04"] = 0;
  record.dailyClosingKmLogs["2026-12-04"] = 0;
  record.dailyKmLogs["2026-12-04"] = 0;
  assert.deepEqual(readings(front.selected(record, "2026-12-04")).slice(0, 3), [0, 0, 0]);
  const zeroCarry = { ...record, dailyClosingKmLogs: { "2026-12-04": 0, "2026-12-20": 999999 }, dailyStartingKmLogs: {}, dailyKmLogs: {} };
  assert.deepEqual(readings(front.selected(zeroCarry, "2026-12-05")).slice(0, 3), [0, 0, 0]);
  for (const billingPeriod of [
    { billingFrom: "2026-12-16", billingTo: "2027-01-15" },
    { billingFrom: "2026-12-10", billingTo: "2027-01-09" },
  ]) {
    const carry = { ...record, billingPeriod, dailyStartingKmLogs: {}, dailyKmLogs: {},
      dailyClosingKmLogs: { "2026-12-09": 100, "2026-12-20": 900 }, dailyLogDate: "2026-12-20",
      billingPeriodOpenKmLogs: { [`${billingPeriod.billingFrom}_${billingPeriod.billingTo}`]: 100 } };
    assert.deepEqual(readings(front.selected(carry, billingPeriod.billingFrom)), [100, 100, 0, 0]);
  }
  const manual = fixture();
  manual.dailyStartingKmLogs["2026-12-04"] = 237461;
  manual.dailyClosingKmLogs["2026-12-04"] = 237570;
  // Saved closing/today are independently authoritative even after a manual correction.
  assert.deepEqual(readings(front.selected(manual, "2026-12-04")), [237461, 237570, 108, 133]);
});

test("older date responses and loading updates cannot replace the current selection", async () => {
  let cleanup;
  const pending = [], writes = [], errors = [], loading = [];
  const context = vm.createContext({ AbortController, console, API_URL: "fixture", API_OPTIONS: {},
    useEffect: callback => { cleanup = callback(); }, selectedDate: "2026-12-03",
    setLoading: value => loading.push(value), setError: value => errors.push(value), setVehicles: value => writes.push(value),
    axios: { isCancel: () => false, get(url, options) { return new Promise(resolve => pending.push({ resolve, options })); } },
  });
  const marker = source.indexOf("    let cancelled = false;");
  const start = source.lastIndexOf("  useEffect(", marker);
  const end = source.indexOf("  }, [selectedDate]);", start) + "  }, [selectedDate]);".length;
  const effect = source.slice(start, end);
  vm.runInContext(effect, context);
  cleanup();
  assert.equal(pending[0].options.signal.aborted, true);
  context.selectedDate = "2026-12-04";
  vm.runInContext(effect, context);
  pending[1].resolve({ data: { vehicles: [{ id: 32, date: "2026-12-04" }] } });
  await new Promise(resolve => setImmediate(resolve));
  pending[0].resolve({ data: { vehicles: [{ id: 32, date: "2026-12-03" }] } });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(writes.length, 1);
  assert.equal(writes[0][0].date, "2026-12-04");
  assert.deepEqual(loading, [true, true, false]);
  assert.ok(errors.every(error => error === ""));
  cleanup();
});

test("historical KM and zero results reach Excel and PDF without recalculating saved Today KM", async () => {
  const front = await frontContext();
  const ExcelJS = require(path.resolve(__dirname, "../../Front-End/node_modules/exceljs"));
  let workbook, pdf;
  Object.assign(front, {
    ExcelJS: { Workbook: class extends ExcelJS.Workbook {
      constructor() { super(); workbook = this; }
      addWorksheet(...args) {
        const sheet = super.addWorksheet(...args), addRows = sheet.addRows.bind(sheet);
        sheet.addRows = rows => addRows(Array.from(rows, row => Array.from(row)));
        return sheet;
      }
    } },
    Blob, URL: { createObjectURL: () => "fixture", revokeObjectURL() {} },
    document: { createElement: () => ({ click() {}, remove() {} }), body: { appendChild() {} } },
    setTimeout: callback => callback(), showToast(message, type) { assert.notEqual(type, "error", message); },
    createFileName: extension => "fixture." + extension, formatSelectedDate: value => value,
    jsPDF: class { setFontSize() {} text() {} save() {} },
    autoTable(document, options) { pdf = options; },
    selectedSite: "Karur", searchTerm: "",
  });
  vm.runInContext(source.slice(source.indexOf("  const downloadStyledStatusExcel ="), source.indexOf("  const confirmDownload =")) +
    "\nthis.excel = downloadStyledStatusExcel; this.pdf = downloadPdf;", front);
  const exportSource = source.slice(source.indexOf("  const exportRows = useMemo("), source.indexOf("  const createFileName ="));
  for (const [date, start, closing, today, monthly] of expected) {
    const record = fixture();
    Object.assign(front, { selectedDate: date, vehicles: [record], filteredVehicles: [front.selected(record, date)] });
    vm.runInContext("{ " + exportSource + " this.exportRows = exportRows; }", front);
    front.pdf();
    assert.deepEqual(Array.from(pdf.body[0]).slice(7, 11), [start, closing, today, monthly]);
    for (const type of ["daily", "monthly"]) {
      await front.excel(type);
      const row = workbook.worksheets[0].getRow(3);
      const value = column => { const raw = row.getCell(column).value; return raw && typeof raw === "object" && "formula" in raw ? raw.result ?? 0 : raw; };
      assert.deepEqual([7, 8, 9, 10].map(value), [start, closing, today, monthly]);
    }
  }
  const corrected = fixture();
  corrected.dailyClosingKmLogs["2026-12-04"] = 237570;
  Object.assign(front, { selectedDate: "2026-12-04", vehicles: [corrected], filteredVehicles: [front.selected(corrected, "2026-12-04")] });
  await front.excel("daily");
  assert.equal(workbook.worksheets[0].getRow(3).getCell(9).value, 108);
});
