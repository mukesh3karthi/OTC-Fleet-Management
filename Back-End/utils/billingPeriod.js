"use strict";

const STARTING_MONTH = "Starting Month";
const ENDING_MONTH = "Ending Month";
const BASIS_VALUES = [STARTING_MONTH, ENDING_MONTH];
const SUZLON_LOG_CYCLE_EFFECTIVE_DATE = "2026-12-16";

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

const calculateIntercartingLogPeriod = (customerName, date, billingConfig) => {
  const dateKey = String(date || "").slice(0, 10);
  const month = dateKey.slice(0, 7);
  if (String(customerName || "").trim().toLowerCase() !== "suzlon") {
    return calculateBillingPeriod(month, billingConfig);
  }

  if (dateKey < SUZLON_LOG_CYCLE_EFFECTIVE_DATE) {
    return calculateBillingPeriod(month, {
      startDay: 1,
      endDay: 0,
      billingMonthBasis: STARTING_MONTH,
    });
  }

  const [year, monthNumber, day] = dateKey.split("-").map(Number);
  const endingMonth =
    day >= 16
      ? `${monthNumber === 12 ? year + 1 : year}-${String(
          monthNumber === 12 ? 1 : monthNumber + 1,
        ).padStart(2, "0")}`
      : `${year}-${String(monthNumber).padStart(2, "0")}`;

  return calculateBillingPeriod(endingMonth, {
    startDay: 16,
    endDay: 15,
    billingMonthBasis: ENDING_MONTH,
  });
};

const billingPeriodKey = (period) =>
  `${period.billingFrom}_${period.billingTo}`;

const isDateInBillingPeriod = (date, period) =>
  date >= period.billingFrom && date <= period.billingTo;

module.exports = {
  STARTING_MONTH,
  ENDING_MONTH,
  BASIS_VALUES,
  SUZLON_LOG_CYCLE_EFFECTIVE_DATE,
  calculateBillingPeriod,
  calculateIntercartingLogPeriod,
  defaultBillingMonthBasis,
  billingPeriodKey,
  isDateInBillingPeriod,
};
