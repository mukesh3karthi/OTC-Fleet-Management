// The backend returns canonical period openings and confirmed daily distances.
// Do not infer a saved zero from absent date keys or from legacy scalar defaults.
export const validKm = (value) =>
  (typeof value === "number" ||
    (typeof value === "string" && value.trim() !== "")) &&
  Number.isFinite(Number(value)) &&
  Number(value) >= 0;
export const kmObject = (value) =>
  value instanceof Map
    ? Object.fromEntries(value)
    : value && typeof value === "object" && !Array.isArray(value)
      ? { ...value }
      : {};
export const confirmedKmLogs = (vehicle) =>
  Object.fromEntries(
    Object.entries(kmObject(vehicle?.dailyKmLogs))
      .filter(([day, km]) => /^\d{4}-\d{2}-\d{2}$/.test(day) && validKm(km))
      .map(([day, km]) => [day, Number(km)]),
  );
const periodKey = (period) =>
  period && period.billingFrom + "_" + period.billingTo;
const contains = (period, day) =>
  period?.billingFrom &&
  period?.billingTo &&
  day >= period.billingFrom &&
  day <= period.billingTo;
function getPeriodForDate(vehicle, date) {
  // The supplied period is authoritative for the queried date. Other
  // period keys handle historical release cutoffs in the existing exports.
  if (contains(vehicle.billingPeriod, date)) return vehicle.billingPeriod;
  const matching = Object.keys(kmObject(vehicle.billingPeriodOpenKmLogs))
    .map((key) => {
      const [billingFrom, billingTo] = key.split("_");
      return { billingFrom, billingTo };
    })
    .filter((period) => contains(period, date))
    .sort((a, b) => b.billingFrom.localeCompare(a.billingFrom));
  return matching[0] || null;
}
export function periodOpening(vehicle, period = vehicle.billingPeriod) {
  const value = kmObject(vehicle.billingPeriodOpenKmLogs)[periodKey(period)];
  if (validKm(value)) return Number(value);
  return "";
}
const inAllocation = (vehicle, day) =>
  !(
    vehicle.vehicleInDate && day < String(vehicle.vehicleInDate).slice(0, 10)
  ) &&
  !(
    vehicle.vehicleOutDate && day > String(vehicle.vehicleOutDate).slice(0, 10)
  );
const priorHistory = (vehicle, date, period, logs) =>
  Object.entries(logs).reduce(
    (history, [d, km]) => {
      if (d < date && contains(period, d) && inAllocation(vehicle, d)) {
        history.distance += km;
        history.hasEntry = true;
      }
      return history;
    },
    { distance: 0, hasEntry: false },
  );
export function dateKm(vehicle, date, openingOverride) {
  const period = getPeriodForDate(vehicle, date);
  const logs = confirmedKmLogs(vehicle);
  const opening =
    openingOverride !== undefined
      ? validKm(openingOverride)
        ? Number(openingOverride)
        : ""
      : periodOpening(vehicle, period);
  const present = Object.prototype.hasOwnProperty.call(logs, date);
  if (!inAllocation(vehicle, date))
    return {
      monthOpenKm: "",
      startingKm: "",
      closingKm: "",
      todayKm: "",
      monthlyKm: "",
    };
  if (opening === "") {
    const start = kmObject(vehicle.dailyStartingKmLogs)[date];
    const close = kmObject(vehicle.dailyClosingKmLogs)[date];
    return {
      monthOpenKm: "",
      startingKm: present && validKm(start) ? Number(start) : "",
      closingKm: present && validKm(close) ? Number(close) : "",
      todayKm: present ? logs[date] : "",
      monthlyKm: "",
    };
  }
  const prior = priorHistory(vehicle, date, period, logs);
  const startingKm = opening + prior.distance;
  const todayKm = present ? logs[date] : "";
  const closingKm = startingKm + (present ? todayKm : 0);
  const hasPeriodKm = present || prior.hasEntry;
  return {
    monthOpenKm: opening,
    startingKm,
    closingKm,
    todayKm,
    monthlyKm: hasPeriodKm ? closingKm - opening : "",
  };
}
// Preview only. Backend always recalculates and persists from its own history.
export function previewKm(vehicle, date, opening, value) {
  const period = getPeriodForDate(vehicle, date);
  if (!validKm(opening))
    return { startingKm: "", closingKm: "", monthlyKm: "" };
  const prior = priorHistory(vehicle, date, period, confirmedKmLogs(vehicle));
  const startingKm = Number(opening) + prior.distance;
  const recorded = validKm(value);
  const closingKm = startingKm + (recorded ? Number(value) : 0);
  return {
    startingKm,
    closingKm,
    monthlyKm: recorded || prior.hasEntry ? closingKm - Number(opening) : "",
  };
}
