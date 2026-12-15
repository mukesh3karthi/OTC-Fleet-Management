"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { pathToFileURL } = require("node:url");
const Vehicle = require("../models/Intercarting");
const CustomerBilling = require("../models/icaccounts/ICCustomerBilling");
const controller = require("../controllers/intercarting");
const frontendPath = path.resolve(__dirname, "../../Front-End/src/intercarting/Dailylog.jsx");
const frontend = fs.readFileSync(frontendPath, "utf8");

async function frontendHelpers() {
  const { getSavedOpeningKm } = await import(pathToFileURL(path.join(path.dirname(frontendPath), "openingKm.js")).href);
  const context = vm.createContext({ Map, getSavedOpeningKm });
  vm.runInContext(frontend.slice(frontend.indexOf("const normalizeBillingPeriodOpenKmLogs"), frontend.indexOf("const isVehicleAvailableOnDate")) +
    "\nthis.calculate = calculateMonthlyKm; this.selected = getVehicleForSelectedDate;", context);
  return context;
}
const calendar = month => ({ billingFrom: month + "-01", billingTo: month + "-31" });
const document = value => new Vehicle(value);
const response = () => ({ code: 200, status(code) { this.code = code; return this; }, json(data) { this.data = data; return this; } });
const fixture = (id, opening, siteName) => ({
  id, vehicleNumber: "TEST" + id, customerName: "JSW", siteName,
  status: "Active", vehicleStatus: "Active", attendance: "Present", closedIssues: [],
  monthOpenKm: opening, monthlyOpenKmLogs: { "2026-12": opening },
  billingPeriodOpenKmLogs: { "2026-12-01_2026-12-31": opening },
  startingKm: opening + 42, closingKm: opening + 45, todayKm: 3, monthlyKm: 3,
  dailyLogDate: "2026-12-13", dailyKmLogs: { "2026-12-13": 3 },
  dailyClosingKmLogs: { "2026-12-12": opening + 42, "2026-12-13": opening + 45 },
  billingPeriod: calendar("2026-12"),
});

test("Monthly KM uses selected odometers across vehicles, sites and dates", async () => {
  const front = await frontendHelpers();
  for (const [index, opening] of [40251, 23112, 54566, 158395, 96255].entries()) {
    const vehicle = fixture(index + 1, opening, "Site " + index);
    const before = structuredClone(vehicle);
    const selected = front.selected(vehicle, "2026-12-14");
    assert.equal(selected.startingKm, opening + 45);
    assert.equal(selected.closingKm, opening + 45);
    assert.equal(selected.todayKm, 0);
    assert.equal(selected.monthlyKm, 45);
    assert.equal(front.selected(vehicle, "2026-12-13").monthlyKm, 45);
    assert.deepEqual(vehicle, before);
  }
  const history = fixture(1, 40251, "History");
  history.monthlyOpenKmLogs["2026-11"] = 40000;
  history.dailyClosingKmLogs["2026-11-29"] = 40030;
  history.billingPeriod = { billingFrom: "2026-11-01", billingTo: "2026-11-30" };
  assert.equal(front.selected(history, "2026-11-30").monthlyKm, 30);
  history.billingPeriod = { billingFrom: "2027-01-01", billingTo: "2027-01-31" };
  history.billingPeriodOpenKmLogs["2027-01-01_2027-01-31"] = 40300;
  history.dailyClosingKmLogs["2027-01-01"] = 40305;
  assert.equal(front.selected(history, "2027-01-02").monthlyKm, 5);
});

test("valid zero, numeric strings, invalid values and corrections are distinguished", async () => {
  const front = await frontendHelpers();
  assert.equal(front.calculate(0, 0), 0);
  assert.equal(front.calculate("45", "0"), 45);
  assert.equal(front.calculate(40296, 40261), 35);
  for (const invalid of ["", " ", null, undefined, NaN, Infinity, -1, "bad", {}, false]) {
    assert.equal(front.calculate(invalid, 100), "");
    assert.equal(front.calculate(100, invalid), "");
  }
  assert.equal(front.calculate(10, 20), "");
  const vehicle = fixture(1, 40251, "Editing");
  let rows = [{ ...vehicle, _dailyKmLogs: vehicle.dailyKmLogs }];
  Object.assign(front, { selectedDate: "2026-12-14", useCallback: fn => fn,
    setBulkRows: update => { rows = update(rows); }, emptyToZero: value => value === "" ? 0 : Number(value) });
  vm.runInContext(frontend.slice(frontend.indexOf("  const handleBulkChange = useCallback("), frontend.indexOf("  const saveAllChanges =")) + "\nthis.edit = handleBulkChange;", front);
  front.edit(0, "todayKm", "0");
  assert.equal(rows[0].monthlyKm, 45);
  front.edit(0, "monthOpenKm", "40261");
  assert.equal(rows[0].closingKm, 40296);
  assert.equal(rows[0].monthlyKm, 35);
  front.edit(0, "todayKm", "5");
  assert.equal(rows[0].monthlyKm, 40);
});

test("API reads and saves derive Monthly KM without trusting stale totals", async () => {
  let records = [fixture(1, 40251, "Site A"), fixture(2, 23112, "Site B")];
  const originals = { find: Vehicle.find, findOne: Vehicle.findOne, update: Vehicle.findOneAndUpdate, rules: CustomerBilling.find };
  Vehicle.find = () => ({ sort: async () => records.map(document) });
  Vehicle.findOne = async ({ id }) => document(records.find(row => row.id === id));
  CustomerBilling.find = () => ({ lean: async () => [] });
  const updates = [];
  Vehicle.findOneAndUpdate = async ({ id }, update) => {
    updates.push(structuredClone(update.$set));
    records = records.map(row => row.id === id ? { ...row, ...update.$set } : row);
    return document(records.find(row => row.id === id));
  };
  try {
    const read = response();
    await controller.getVehicles({ query: { date: "2026-12-14" } }, read);
    assert.equal(read.code, 200);
    assert.deepEqual(read.data.vehicles.map(row => row.monthlyKm), [45, 45]);
    assert.equal(updates.length, 0);
    const saved = response();
    await controller.bulkUpdateDailyLog({ body: { selectedDate: "2026-12-14", vehicles: [{ id: 1, todayKm: 0, monthOpenKm: 40251, monthlyKm: 999, vehicleStatus: "Active", attendance: "Present" }] } }, saved);
    assert.equal(saved.code, 200, JSON.stringify(saved.data));
    assert.equal(updates[0].monthlyKm, 45);
    assert.equal(updates[0].startingKm, 40296);
    assert.equal(updates[0].closingKm, 40296);
    assert.equal(updates[0].todayKm, 0);
    const refreshed = response();
    await controller.getVehicles({ query: { date: "2026-12-14" } }, refreshed);
    assert.equal(refreshed.data.vehicles[0].monthlyKm, 45);
  } finally { Vehicle.find = originals.find; Vehicle.findOne = originals.findOne; Vehicle.findOneAndUpdate = originals.update; CustomerBilling.find = originals.rules; }
});

test("API uses historical calendar and configured period openings without crossing contexts", async () => {
  const originalFind = Vehicle.find, originalRules = CustomerBilling.find;
  let record;
  Vehicle.find = () => ({ sort: async () => [document(record)] });
  CustomerBilling.find = () => ({ lean: async () => [
    { nameKey: "suzlon", startDay: 16, endDay: 15, billingMonthBasis: "Ending Month" },
    { nameKey: "custom", startDay: 10, endDay: 9, billingMonthBasis: "Starting Month" },
  ] });
  try {
    const cases = [
      ["JSW", "2026-12-14", "2026-12-13", "2026-12-01_2026-12-31", true],
      ["SUZLON", "2026-12-14", "2026-12-13", "2026-12-01_2026-12-31", true],
      ["SUZLON", "2026-12-18", "2026-12-17", "2026-12-16_2027-01-15", false],
      ["CUSTOM", "2026-12-18", "2026-12-17", "2026-12-10_2027-01-09", false],
    ];
    for (const [customer, date, previous, key, legacyOnly] of cases) {
      record = fixture(1, 1000, "Period testing");
      record.customerName = customer;
      record.dailyLogDate = previous;
      record.monthlyOpenKmLogs = { "2026-12": legacyOnly ? 1000 : 900 };
      record.billingPeriodOpenKmLogs = legacyOnly ? {} : { [key]: 1000 };
      record.dailyClosingKmLogs = { [previous]: 1045 };
      const before = structuredClone(record);
      const read = response();
      await controller.getVehicles({ query: { date } }, read);
      assert.equal(read.code, 200);
      assert.equal(read.data.vehicles[0].monthlyKm, 45, customer + " " + date);
      assert.deepEqual(record, before);
    }
    record = fixture(1, 1000, "Correction");
    record.customerName = "SUZLON";
    record.billingPeriodOpenKmLogs["2026-12-01_2026-12-31"] = 1010;
    const corrected = response();
    await controller.getVehicles({ query: { date: "2026-12-14" } }, corrected);
    assert.equal(corrected.data.vehicles[0].monthlyKm, 35);
    record = fixture(1, 1000, "Legacy scalar");
    record.dailyClosingKmLogs = {};
    const scalar = response();
    await controller.getVehicles({ query: { date: record.dailyLogDate } }, scalar);
    assert.equal(scalar.data.vehicles[0].monthlyKm, 45);
  } finally { Vehicle.find = originalFind; CustomerBilling.find = originalRules; }
});
