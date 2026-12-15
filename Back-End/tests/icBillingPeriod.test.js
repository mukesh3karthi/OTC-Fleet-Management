"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const {
  calculateBillingPeriod,
  calculateIntercartingLogPeriod,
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

test("SUZLON keeps calendar-month periods through December 15, 2026", () => {
  const config = {
    startDay: 16,
    endDay: 15,
    billingMonthBasis: "Ending Month",
  };
  for (const date of ["2026-12-14", "2026-12-15"]) {
    assert.deepEqual(
      calculateIntercartingLogPeriod("SUZLON", date, config),
      {
        billingMonthBasis: "Starting Month",
        billingStartDay: 1,
        billingEndDay: 0,
        billingFrom: "2026-12-01",
        billingTo: "2026-12-31",
      },
    );
  }
});

test("SUZLON's 16-15 log cycle begins on the fixed transition date", () => {
  const config = {
    startDay: 16,
    endDay: 15,
    billingMonthBasis: "Ending Month",
  };
  const expected = [
    ["2026-12-16", "2026-12-16", "2027-01-15"],
    ["2026-12-17", "2026-12-16", "2027-01-15"],
    ["2027-01-15", "2026-12-16", "2027-01-15"],
    ["2027-01-16", "2027-01-16", "2027-02-15"],
  ];

  for (const [date, from, to] of expected) {
    const period = calculateIntercartingLogPeriod("SUZLON", date, config);
    assert.equal(period.billingFrom, from);
    assert.equal(period.billingTo, to);
  }

  const januaryPeriod = calculateIntercartingLogPeriod(
    "SUZLON",
    "2026-12-16",
    config,
  );
  const februaryPeriod = calculateIntercartingLogPeriod(
    "SUZLON",
    "2027-01-16",
    config,
  );
  assert.equal(isDateInBillingPeriod("2026-12-15", januaryPeriod), false);
  assert.equal(isDateInBillingPeriod("2026-12-16", januaryPeriod), true);
  assert.equal(isDateInBillingPeriod("2027-01-15", januaryPeriod), true);
  assert.equal(isDateInBillingPeriod("2027-01-16", januaryPeriod), false);
  assert.equal(isDateInBillingPeriod("2027-01-16", februaryPeriod), true);
  assert.equal(isDateInBillingPeriod("2027-02-15", februaryPeriod), true);
  assert.equal(isDateInBillingPeriod("2027-02-16", februaryPeriod), false);
});

test("operational billing periods do not change other customers", () => {
  const config = {
    startDay: 16,
    endDay: 15,
    billingMonthBasis: "Ending Month",
  };
  const period = calculateIntercartingLogPeriod(
    "Other Customer",
    "2026-12-16",
    config,
  );
  assert.equal(period.billingFrom, "2026-11-16");
  assert.equal(period.billingTo, "2026-12-15");
});
