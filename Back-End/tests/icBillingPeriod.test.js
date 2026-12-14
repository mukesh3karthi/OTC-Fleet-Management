"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const {
  calculateBillingPeriod,
  defaultBillingMonthBasis,
  isDateInBillingPeriod,
} = require("../utils/billingPeriod");

test("Starting Month uses the selected month as the period start", () => {
  assert.deepEqual(
    calculateBillingPeriod("2026-06", {
      startDay: 16,
      endDay: 15,
      billingMonthBasis: "Starting Month",
    }),
    {
      billingMonthBasis: "Starting Month",
      billingStartDay: 16,
      billingEndDay: 15,
      billingFrom: "2026-06-16",
      billingTo: "2026-07-15",
    },
  );

  assert.equal(
    calculateBillingPeriod("2026-06", {
      startDay: 1,
      endDay: 0,
      billingMonthBasis: "Starting Month",
    }).billingTo,
    "2026-06-30",
  );
});

test("Ending Month uses the selected month as the period end", () => {
  const cases = [
    ["2026-07", "2026-06-16", "2026-07-15"],
    ["2026-12", "2026-11-16", "2026-12-15"],
    ["2027-01", "2026-12-16", "2027-01-15"],
  ];

  for (const [month, from, to] of cases) {
    const period = calculateBillingPeriod(month, {
      startDay: 16,
      endDay: 15,
      billingMonthBasis: "Ending Month",
    });
    assert.equal(period.billingFrom, from);
    assert.equal(period.billingTo, to);
  }
});

test("Starting Month carries a year transition into the next year", () => {
  const period = calculateBillingPeriod("2026-12", {
    startDay: 16,
    endDay: 15,
    billingMonthBasis: "Starting Month",
  });

  assert.equal(period.billingFrom, "2026-12-16");
  assert.equal(period.billingTo, "2027-01-15");
});

test("Billing periods clamp to month ends and handle leap years", () => {
  assert.deepEqual(
    calculateBillingPeriod("2024-02", {
      startDay: 29,
      endDay: 0,
      billingMonthBasis: "Starting Month",
    }),
    {
      billingMonthBasis: "Starting Month",
      billingStartDay: 29,
      billingEndDay: 0,
      billingFrom: "2024-02-29",
      billingTo: "2024-02-29",
    },
  );

  assert.deepEqual(
    calculateBillingPeriod("2023-03", {
      startDay: 31,
      endDay: 15,
      billingMonthBasis: "Ending Month",
    }),
    {
      billingMonthBasis: "Ending Month",
      billingStartDay: 31,
      billingEndDay: 15,
      billingFrom: "2023-02-28",
      billingTo: "2023-03-15",
    },
  );
});

test("SUZLON defaults to Ending Month and other customers to Starting Month", () => {
  assert.equal(defaultBillingMonthBasis("SUZLON"), "Ending Month");
  assert.equal(defaultBillingMonthBasis("  Suzlon  "), "Ending Month");
  assert.equal(defaultBillingMonthBasis("Other Customer"), "Starting Month");
});

test("Monthly KM includes only dates inside the configured billing period", () => {
  const period = calculateBillingPeriod("2026-07", {
    startDay: 16,
    endDay: 15,
    billingMonthBasis: "Ending Month",
  });

  assert.equal(isDateInBillingPeriod("2026-06-15", period), false);
  assert.equal(isDateInBillingPeriod("2026-06-16", period), true);
  assert.equal(isDateInBillingPeriod("2026-07-15", period), true);
  assert.equal(isDateInBillingPeriod("2026-07-16", period), false);
});
