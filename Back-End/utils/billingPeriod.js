"use strict";

const STARTING_MONTH = "Starting Month";
const ENDING_MONTH = "Ending Month";
const BASIS_VALUES = [STARTING_MONTH, ENDING_MONTH];

const monthParts = (month) => {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month || "")) {
    throw Object.assign(new Error("Use YYYY-MM"), { status: 400 });
  }

  return month.split("-").map(Number);
};

const monthLastDay = (year, monthNumber) =>
  new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();

const isoDate = (year, monthNumber, day) =>
  new Date(Date.UTC(year, monthNumber - 1, day)).toISOString().slice(0, 10);

const defaultBillingMonthBasis = (customerName) =>
  String(customerName || "").trim().toLowerCase() === "suzlon"
    ? ENDING_MONTH
    : STARTING_MONTH;

const calculateBillingPeriod = (
  month,
  { startDay, endDay, billingMonthBasis = STARTING_MONTH },
) => {
  const [year, monthNumber] = monthParts(month);
  if (
    !Number.isInteger(startDay) ||
    startDay < 1 ||
    startDay > 31 ||
    !Number.isInteger(endDay) ||
    endDay < 0 ||
    endDay > 31 ||
    !BASIS_VALUES.includes(billingMonthBasis)
  ) {
    throw Object.assign(new Error("Invalid customer billing period"), {
      status: 400,
    });
  }

  let fromYear = year;
  let fromMonth = monthNumber;
  let toYear = year;
  let toMonth = monthNumber;

  if (billingMonthBasis === ENDING_MONTH) {
    fromMonth -= 1;
    if (fromMonth === 0) {
      fromMonth = 12;
      fromYear -= 1;
    }
  } else if (endDay !== 0 && endDay < startDay) {
    toMonth += 1;
    if (toMonth === 13) {
      toMonth = 1;
      toYear += 1;
    }
  }

  const fromLastDay = monthLastDay(fromYear, fromMonth);
  const toLastDay = monthLastDay(toYear, toMonth);
  const billingFrom = isoDate(
    fromYear,
    fromMonth,
    Math.min(startDay, fromLastDay),
  );
  const billingTo = isoDate(
    toYear,
    toMonth,
    endDay === 0 ? toLastDay : Math.min(endDay, toLastDay),
  );

  return {
    billingMonthBasis,
    billingStartDay: startDay,
    billingEndDay: endDay,
    billingFrom,
    billingTo,
  };
};

const billingPeriodKey = (period) =>
  `${period.billingFrom}_${period.billingTo}`;

const isDateInBillingPeriod = (date, period) =>
  date >= period.billingFrom && date <= period.billingTo;

module.exports = {
  STARTING_MONTH,
  ENDING_MONTH,
  BASIS_VALUES,
  calculateBillingPeriod,
  defaultBillingMonthBasis,
  billingPeriodKey,
  isDateInBillingPeriod,
};
