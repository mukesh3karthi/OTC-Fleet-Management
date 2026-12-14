const asObject = (value) =>
  value instanceof Map ? Object.fromEntries(value) : value || {};

const validOpening = (value) =>
  value !== "" && value != null && Number.isFinite(Number(value)) && Number(value) >= 0;

// Read only: a YYYY-MM opening belongs to that complete calendar month.
export const getSavedOpeningKm = (vehicle, period) => {
  if (!period?.billingFrom || !period?.billingTo) return "";
  const periodLogs = asObject(vehicle.billingPeriodOpenKmLogs);
  const key = `${period.billingFrom}_${period.billingTo}`;
  if (validOpening(periodLogs[key])) return Number(periodLogs[key]);

  const month = period.billingFrom.slice(0, 7);
  const [year, monthNumber] = month.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  if (period.billingFrom !== `${month}-01` ||
      period.billingTo !== `${month}-${lastDay}`) return "";

  const legacyLogs = asObject(vehicle.monthlyOpenKmLogs);
  if (validOpening(legacyLogs[month])) return Number(legacyLogs[month]);

  // The scalar has no period key. Use it only for an otherwise unkeyed
  // legacy record whose saved date identifies the same calendar month.
  if (Object.keys(legacyLogs).length === 0 &&
      Object.keys(periodLogs).length === 0 &&
      String(vehicle.dailyLogDate || "").slice(0, 7) === month &&
      validOpening(vehicle.monthOpenKm)) return Number(vehicle.monthOpenKm);
  return "";
};
