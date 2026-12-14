import test from "node:test";
import assert from "node:assert/strict";
import { getSavedOpeningKm } from "./openingKm.js";

const calendar = { billingFrom: "2026-12-01", billingTo: "2026-12-31" };
const cycle = { billingFrom: "2026-11-16", billingTo: "2026-12-15" };

test("calendar history, zero and manual corrections survive without mutation", () => {
  for (const value of [40251, 0, 12345]) {
    for (const logs of [{ "2026-12": value }, new Map([["2026-12", value]])]) {
      const vehicle = { monthlyOpenKmLogs: logs, monthOpenKm: 999 };
      const before = structuredClone(vehicle);
      assert.equal(getSavedOpeningKm(vehicle, calendar), value);
      assert.equal(getSavedOpeningKm(vehicle, cycle), "");
      assert.deepEqual(vehicle, before);
    }
  }
});

test("exact period corrections take priority, including zero", () => {
  const vehicle = { monthlyOpenKmLogs: { "2026-12": 40251 },
    billingPeriodOpenKmLogs: { "2026-11-16_2026-12-15": 0,
      "2026-12-01_2026-12-31": 500 } };
  assert.equal(getSavedOpeningKm(vehicle, cycle), 0);
  assert.equal(getSavedOpeningKm(vehicle, calendar), 500);
});

test("scalar legacy opening requires matching saved month and no keyed history", () => {
  const vehicle = { dailyLogDate: "2026-12-11", monthOpenKm: 0 };
  assert.equal(getSavedOpeningKm(vehicle, calendar), 0);
  assert.equal(getSavedOpeningKm(vehicle, cycle), "");
  assert.equal(getSavedOpeningKm({ ...vehicle, dailyLogDate: "2026-11-30" }, calendar), "");
  assert.equal(getSavedOpeningKm({ ...vehicle, monthlyOpenKmLogs: { "2026-11": 10 } }, calendar), "");
});

test("missing values, rollover and leap February remain distinct", () => {
  for (const value of [undefined, null, "", "bad"]) {
    assert.equal(getSavedOpeningKm({ monthlyOpenKmLogs: { "2026-12": value } }, calendar), "");
  }
  assert.equal(getSavedOpeningKm({ monthlyOpenKmLogs: { "2026-12": 100 } },
    { billingFrom: "2027-01-01", billingTo: "2027-01-31" }), "");
  assert.equal(getSavedOpeningKm({ monthlyOpenKmLogs: { "2028-02": 10 } },
    { billingFrom: "2028-02-01", billingTo: "2028-02-29" }), 10);
});
