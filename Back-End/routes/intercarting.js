const express = require("express");
const employeeAuth = require("../controllers/administration/employeeAuthController");
const Vehicle = require("../models/Intercarting");
const {
  getVehicles,
  getVehicleById,
  addVehicle,
  updateVehicle,
  deleteVehicle,
  bulkUpdateDailyLog,
  getIssueReport,
  closeIssue,
} = require("../controllers/intercarting");
const router = express.Router();
const employeeCookie =
  process.env.NODE_ENV === "production"
    ? "__Secure-otc_employee"
    : "otc_employee";

const dailyLogFields = [
  "dailyKmLogs",
  "dailyStartingKmLogs",
  "dailyClosingKmLogs",
  "dailyLoadIdleLogs",
  "dailyVehicleStatusLogs",
  "dailyAttendanceLogs",
  "dailyAbsentRemarksLogs",
  "dailyMaintenanceRemarksLogs",
  "dailyDieselLogs",
  "dailyDieselConsumptionLogs",
  "monthlyOpenKmLogs",
  "billingPeriodOpenKmLogs",
  "customerName",
  "driverName",
  "driverNumber",
  "dailyLogDate",
  "startingKm",
  "closingKm",
  "todayKm",
  "monthlyKm",
  "diesel",
  "dieselConsumption",
  "monthOpenKm",
  "attendance",
  "vehicleStatus",
  "loadIdle",
  "billingPeriod",
];
const vehicleFields = [
  "_id",
  "id",
  "vehicleNumber",
  "status",
  "activeStatus",
  "vehicleType",
  "siteName",
  "transportProvider",
  "vendorName",
  "dieselScope",
  "vehicleInDate",
  "vehicleOutDate",
  "createdAt",
  "updatedAt",
  ...dailyLogFields,
  "closedIssues",
];
function sanitizeEmployeeVehicles(payload, permissions) {
  const dailyLogs = permissions.includes("intercarting.dailyLogs.view") ||
    permissions.includes("intercarting.monthlyLogs.view");
  const issues = permissions.includes("intercarting.maintenanceReports.view") ||
    permissions.includes("intercarting.absentReports.view");
  const sanitize = (vehicle) => {
    if (!vehicle || typeof vehicle !== "object") return vehicle;
    const result = {};
    for (const key of vehicleFields) {
      if ((!dailyLogs && dailyLogFields.includes(key)) || (!issues && key === "closedIssues"))
        continue;
      if (Object.prototype.hasOwnProperty.call(vehicle, key))
        result[key] = vehicle[key];
    }
    return result;
  };
  if (Array.isArray(payload?.vehicles))
    return { ...payload, vehicles: payload.vehicles.map(sanitize) };
  if (payload?.vehicle) return { ...payload, vehicle: sanitize(payload.vehicle) };
  return payload;
}

async function dailyLogPermissions(req) {
  const permissions = req.employeeAccess.effectivePermissions;
  const required = new Set();
  const date = req.body?.selectedDate;
  const rows = Array.isArray(req.body?.vehicles) ? req.body.vehicles : [];
  const ids = [...new Set(rows.map((row) => Number(row.id)).filter(Number.isFinite))];
  if (!date || !ids.length) {
    required.add("intercarting.dailyLogs.add");
    required.add("intercarting.dailyLogs.edit");
  } else {
    const vehicles = await Vehicle
      .find({ id: { $in: ids } })
      .select(
        "id dailyLogDate dailyKmLogs dailyStartingKmLogs dailyClosingKmLogs dailyVehicleStatusLogs dailyAttendanceLogs",
      )
      .lean();
    const existing = new Map(vehicles.map((vehicle) => [vehicle.id, vehicle]));
    for (const row of rows) {
      const vehicle = existing.get(Number(row.id));
      if (!vehicle) continue;
      const hasDate = (value) =>
        value?.has?.(date) ||
        Object.prototype.hasOwnProperty.call(value || {}, date);
      const alreadyExists =
        String(vehicle.dailyLogDate || "").slice(0, 10) === date ||
        [
          vehicle.dailyKmLogs,
          vehicle.dailyStartingKmLogs,
          vehicle.dailyClosingKmLogs,
          vehicle.dailyVehicleStatusLogs,
          vehicle.dailyAttendanceLogs,
        ].some(hasDate);
      required.add(
        alreadyExists || row.monthOpenKmCorrection === true
          ? "intercarting.dailyLogs.edit"
          : "intercarting.dailyLogs.add",
      );
      if (String(row.vehicleStatus || "").trim().toLowerCase() === "released")
        required.add("intercarting.dailyLogs.release");
    }
  }
  return [...required].every((permission) => permissions.includes(permission));
}

router.use((req, res, next) => {
  const hasEmployeeSession = (req.headers.cookie || "")
    .split(";")
    .some((value) => value.trim().startsWith(employeeCookie + "="));
  if (!hasEmployeeSession) return next();

  res.set("Cache-Control", "no-store, private");
  return employeeAuth.security(req, res, () =>
    employeeAuth.auth(req, res, () => {
      Promise.resolve()
        .then(async () => {
      const permissions = req.employeeAccess.effectivePermissions;
      const has = (permission) => permissions.includes(permission);
      const module = req.get("X-Employee-Module") || "intercarting.vehicleDetails";
      const modules = ["intercarting.dashboard", "intercarting.movementEntry", "intercarting.vehicleDetails", "intercarting.dailyLogs", "intercarting.monthlyLogs", "intercarting.inOutReports", "intercarting.maintenanceReports", "intercarting.absentReports"];
      if (!modules.includes(module)) return res.status(403).json({ success: false, message: "Invalid Intercarting module." });
      const issueRoute = req.path === "/issues" || req.path.startsWith("/issues/");
      const reportModule = module === "intercarting.absentReports" ? "absent" : module === "intercarting.maintenanceReports" ? "maintenance" : null;
      if (issueRoute && !reportModule) return res.status(403).json({ success: false, message: "Separate report permission required." });
      if (req.method === "GET" && issueRoute) {
        if (req.query.report && req.query.report !== reportModule) return res.status(403).json({ success: false, message: "Report permission mismatch." });
        req.employeeReport = reportModule;
      }
      if (req.method !== "GET" && !issueRoute && req.path !== "/daily-log/bulk" && !["intercarting.movementEntry", "intercarting.vehicleDetails"].includes(module))
        return res.status(403).json({ success: false, message: "Vehicle operation requires vehicle permission." });
      const modulePermission = (action) =>
        module ? `${module}.${action}` : `intercarting.${action}`;
      const deny = (permission) =>
        res.status(403).json({
          success: false,
          message: `${permission} permission required.`,
        });
      if (req.method === "GET") {
        const permission = req.path === "/issues"
          ? modulePermission("view")
          : modulePermission("view");
        if (!has(permission)) return deny(permission);
        const originalJson = res.json.bind(res);
        res.json = (payload) =>
          originalJson(sanitizeEmployeeVehicles(payload, permissions));
        return next();
      }
      if (req.method === "POST") {
        if (!has(modulePermission("add"))) return deny("Intercarting Add");
        if (
          String(req.body?.status || req.body?.vehicleStatus || "")
            .trim()
            .toLowerCase() === "released" &&
          !has(modulePermission("release"))
        )
          return deny("Intercarting Release");
        return next();
      }
      if (req.method === "DELETE") {
        if (!has(modulePermission("delete"))) return deny("Intercarting Delete");
        return next();
      }
      if (req.method === "PUT" && req.path === "/daily-log/bulk") {
        if (!(await dailyLogPermissions(req)))
          return deny("Daily / Monthly Logs Add or Edit");
        if (
          req.body?.vehicles?.some(
            (row) =>
              String(row.vehicleStatus || "").trim().toLowerCase() ===
              "released",
          ) &&
          !has("intercarting.dailyLogs.release")
        )
          return deny("Intercarting Release");
        return next();
      }
      if (req.method === "PUT" && req.path.startsWith("/issues/")) {
        if (!has(modulePermission("close")))
          return deny("Intercarting Report Close");
        return next();
      }
      if (req.method === "PUT") {
        if (!has(modulePermission("edit"))) return deny("Intercarting Edit");
        const requestedStatus =
          req.body?.status !== undefined
            ? req.body.status
            : req.body?.vehicleStatus;
        if (requestedStatus !== undefined) {
          const current = await Vehicle.findOne({
            id: Number(req.path.split("/")[1]),
          })
            .select("status vehicleStatus")
            .lean();
          const normalized = (value) => {
            const status = String(value || "")
              .trim()
              .toLowerCase();
            return ["released", "inactive", "off duty", "off-duty"].includes(
              status,
            )
              ? "released"
              : status;
          };
          if (
            current &&
            normalized(current.status || current.vehicleStatus) !==
              normalized(requestedStatus) &&
            (normalized(current.status || current.vehicleStatus) ===
              "released" ||
              normalized(requestedStatus) === "released") &&
            !has(modulePermission("release"))
          )
            return deny("Intercarting Release");
        }
        return next();
      }
      return deny("Intercarting");
        })
        .catch(next);
    }),
  );
});

router.get("/", getVehicles);
router.put("/daily-log/bulk", bulkUpdateDailyLog);
router.get("/issues", getIssueReport);
router.put("/issues/:id/close", closeIssue);
router.get("/:id", getVehicleById);
router.post("/", addVehicle);
router.put("/:id", updateVehicle);
router.delete("/:id", deleteVehicle);
module.exports = router;
