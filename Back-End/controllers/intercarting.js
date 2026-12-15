const Vehicle = require("../models/Intercarting");
const CustomerBilling = require("../models/icaccounts/ICCustomerBilling");
const {
  defaultBillingMonthBasis,
  billingPeriodKey,
  calculateIntercartingLogPeriod,
  SUZLON_LOG_CYCLE_EFFECTIVE_DATE,
} = require("../utils/billingPeriod");
const VALID_VEHICLE_STATUSES = [
  "Active",
  "Maintenance",
  "Under Induction",
  "Released",
];

/* =========================================
   Helpers
========================================= */

const formatVehicleNumber = (value) =>
  String(value ?? "")
    .trim()
    .replace(/\s+/g, "")
    .toUpperCase();

const toTrimmedString = (value, fallback = "") =>
  String(value ?? fallback).trim();

const toLowercaseString = (value, fallback = "") =>
  toTrimmedString(value, fallback).toLowerCase();

const normalizeVehicleStatus = (value) => {
  const status = String(value ?? "Active")
    .trim()
    .toLowerCase();
  if (status === "active") return "Active";
  if (["maintenance", "under maintenance", "undermaintenance"].includes(status))
    return "Maintenance";
  if (["under induction", "underinduction"].includes(status))
    return "Under Induction";
  if (["released", "inactive", "off duty", "off-duty"].includes(status))
    return "Released";
  return null;
};

const allocationError = async (vehicleNumber, status, vehicleInDate, vehicleOutDate, excludeId) => {
  const previous = await Vehicle.find({
    vehicleNumber, ...(excludeId === undefined ? {} : { id: { $ne: excludeId } }),
  }).select("id status siteName vehicleInDate vehicleOutDate").lean();
  const open = previous.find((vehicle) => normalizeVehicleStatus(vehicle.status) !== "Released");
  if (open && (excludeId === undefined || status !== "Released"))
    return { status: 409, message: "Vehicle " + vehicleNumber + " already has an open allocation at " +
      (open.siteName || "Unassigned Site") + " (" + open.status + "). Release it before registering again." };
  const validDate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
  if ((vehicleInDate && !validDate(vehicleInDate)) || (vehicleOutDate && !validDate(vehicleOutDate)) ||
      (vehicleInDate && vehicleOutDate && vehicleOutDate < vehicleInDate) ||
      ((previous.length || status === "Released") && !validDate(vehicleInDate)) ||
      (status === "Released" && !validDate(vehicleOutDate)))
    return { status: 400, message: "Valid, non-overlapping vehicle in/out dates are required for this allocation." };
  for (const vehicle of previous) {
    const from = toTrimmedString(vehicle.vehicleInDate), to = toTrimmedString(vehicle.vehicleOutDate);
    if (!validDate(from) || (to && !validDate(to)) ||
        (normalizeVehicleStatus(vehicle.status) === "Released" && !validDate(to)))
      return { status: 409, message: "Allocation dates for vehicle record " + vehicle.id + " must be confirmed before reallocation." };
    if (vehicleInDate <= (to || "9999-12-31") && from <= (vehicleOutDate || "9999-12-31"))
      return { status: 409, message: "Allocation dates overlap vehicle record " + vehicle.id + " at " + (vehicle.siteName || "Unassigned Site") + "." };
  }
  return null;
};

const registrationStringFields = [
  "vehicleModel",
  "vendorContact",
  "period",
  "customerName",
  "remarks",
];

const toFiniteNumber = (value, fallback = 0) => {
  if (value === "" || value === null || value === undefined) {
    return fallback;
  }

  const number = Number(value);

  return Number.isFinite(number) ? number : fallback;
};

const toBoolean = (value, fallback = true) => {
  if (typeof value === "boolean") {
    return value;
  }

  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();

    if (normalized === "true") {
      return true;
    }

    if (normalized === "false") {
      return false;
    }
  }

  return fallback;
};

const mapToObject = (value) => {
  if (!value) {
    return {};
  }

  if (value instanceof Map) {
    return Object.fromEntries(value.entries());
  }

  if (typeof value.toObject === "function") {
    const converted = value.toObject();

    if (converted && typeof converted === "object") {
      return {
        ...converted,
      };
    }
  }

  if (typeof value === "object" && !Array.isArray(value)) {
    return {
      ...value,
    };
  }

  return {};
};

const kmObject = (value) =>
  value instanceof Map ? Object.fromEntries(value) : { ...(value || {}) };
const validReading = (value) =>
  value !== "" &&
  value != null &&
  Number.isFinite(Number(value)) &&
  Number(value) > 0;
const validOpening = (value) =>
  value !== "" &&
  value != null &&
  Number.isFinite(Number(value)) &&
  Number(value) >= 0;
const getClosingKmBefore = (vehicle, cutoff, lower = "") => {
  const logs = kmObject(vehicle.dailyClosingKmLogs);
  const last = String(vehicle.dailyLogDate || "").slice(0, 10);
  if (last && !validOpening(logs[last]) && validOpening(vehicle.closingKm))
    logs[last] = vehicle.closingKm;
  const date = Object.keys(logs)
    .filter(
      (key) =>
        /^\d{4}-\d{2}-\d{2}$/.test(key) &&
        key < cutoff &&
        key >= lower &&
        validOpening(logs[key]),
    )
    .sort()
    .pop();
  return date ? Number(logs[date]) : "";
};
const normalizeCustomerName = (value) =>
  String(value || "").trim().replace(/\s+/g, " ").toLowerCase();
const calculateMonthlyKm = (closingKm, openingKm) => {
  const valid = value =>
    (typeof value === "number" || (typeof value === "string" && value.trim() !== "")) &&
    Number.isFinite(Number(value)) && Number(value) >= 0;
  if (!valid(closingKm) || !valid(openingKm)) return "";
  const distance = Number(closingKm) - Number(openingKm);
  return distance >= 0 ? distance : "";
};
const getBillingConfig = (customerName, rulesByCustomer) => {
  const rule = rulesByCustomer.get(normalizeCustomerName(customerName));
  return {
    startDay: rule?.startDay ?? 1,
    endDay: rule?.endDay ?? 0,
    billingMonthBasis:
      rule?.billingMonthBasis || defaultBillingMonthBasis(customerName),
  };
};
const getBillingPeriod = (vehicle, date, rulesByCustomer) =>
  calculateIntercartingLogPeriod(
    vehicle.customerName,
    date,
    getBillingConfig(vehicle.customerName, rulesByCustomer),
  );
const addBillingPeriod = (vehicle, rulesByCustomer, date) => {
  const billingPeriodConfig = getBillingConfig(
    vehicle.customerName,
    rulesByCustomer,
  );
  const result = vehicle.toObject();
  // toObject() leaves native Maps, which JSON would serialize as {}.
  result.dailyLoadIdleLogs = mapToObject(vehicle.dailyLoadIdleLogs);
  for (const field of ["dailyStartingKmLogs", "dailyClosingKmLogs", "dailyKmLogs",
    "dailyVehicleStatusLogs", "monthlyOpenKmLogs", "billingPeriodOpenKmLogs"])
    result[field] = mapToObject(vehicle[field]);
  if (isValidDateKey(date)) {
    const billingPeriod = calculateIntercartingLogPeriod(
      vehicle.customerName,
      date,
      billingPeriodConfig,
    );
    if (normalizeCustomerName(vehicle.customerName) === "suzlon") {
      const opening = getBillingPeriodOpening(
        vehicle,
        billingPeriod,
        mapToObject(vehicle.billingPeriodOpenKmLogs),
        date < SUZLON_LOG_CYCLE_EFFECTIVE_DATE,
      );
      result.monthOpenKm = opening;
    }
    const periodOpening = mapToObject(vehicle.billingPeriodOpenKmLogs)[billingPeriodKey(billingPeriod)];
    let monthlyOpening = validOpening(periodOpening) ? periodOpening : getBillingPeriodOpening(
      vehicle, billingPeriod, mapToObject(vehicle.billingPeriodOpenKmLogs),
      normalizeCustomerName(vehicle.customerName) === "suzlon" && date < SUZLON_LOG_CYCLE_EFFECTIVE_DATE,
    );
    // Calendar history is eligible only for its matching complete calendar month.
    const month = billingPeriod.billingFrom.slice(0, 7);
    const lastDay = new Date(Number(month.slice(0, 4)), Number(month.slice(5)), 0).getDate();
    if (!validOpening(periodOpening) &&
        billingPeriod.billingFrom === `${month}-01` && billingPeriod.billingTo === `${month}-${lastDay}`) {
      const legacy = mapToObject(vehicle.monthlyOpenKmLogs);
      if (validOpening(legacy[month])) monthlyOpening = legacy[month];
      else if (!Object.keys(legacy).length && !Object.keys(mapToObject(vehicle.billingPeriodOpenKmLogs)).length &&
          String(vehicle.dailyLogDate || "").slice(0, 7) === month && validOpening(vehicle.monthOpenKm))
        monthlyOpening = vehicle.monthOpenKm;
    }
    const closingLogs = mapToObject(vehicle.dailyClosingKmLogs);
    const starting = getStarting(vehicle, date, monthlyOpening);
    const today = validOpening(result.dailyKmLogs[date]) ? Number(result.dailyKmLogs[date]) : 0;
    const selectedClosing = validOpening(closingLogs[date]) ? closingLogs[date]
      : String(vehicle.dailyLogDate || "").slice(0, 10) === date && validOpening(vehicle.closingKm) ? vehicle.closingKm
      : starting === "" ? "" : Number(starting) + today;
    result.startingKm = starting;
    result.closingKm = selectedClosing === "" ? "" : Number(selectedClosing);
    result.todayKm = today;
    if (result.dailyVehicleStatusLogs[date]) result.vehicleStatus = result.dailyVehicleStatusLogs[date];
    result.monthlyKm = calculateMonthlyKm(selectedClosing, monthlyOpening);
    result.billingPeriod = billingPeriod;
    result.loadIdle = toTrimmedString(mapToObject(vehicle.dailyLoadIdleLogs)[date]);
  } else result.monthlyKm = calculateMonthlyKm(vehicle.closingKm, vehicle.monthOpenKm);
  return {
    ...result,
    billingPeriodConfig,
  };
};
const getBillingPeriodOpening = (
  vehicle,
  period,
  openings,
  useLegacyCalendarOpening = false,
) => {
  const key = billingPeriodKey(period);
  if (useLegacyCalendarOpening) {
    const month = period.billingFrom.slice(0, 7);
    const monthlyOpenKmLogs = mapToObject(vehicle.monthlyOpenKmLogs);
    if (validOpening(monthlyOpenKmLogs[month]))
      return Number(monthlyOpenKmLogs[month]);

    const legacyDate = String(vehicle.dailyLogDate || "").slice(0, 10);
    if (
      legacyDate.slice(0, 7) === month &&
      legacyDate < SUZLON_LOG_CYCLE_EFFECTIVE_DATE &&
      validOpening(vehicle.monthOpenKm)
    )
      return Number(vehicle.monthOpenKm);
  }
  if (validOpening(openings[key])) return Number(openings[key]);
  return getClosingKmBefore(vehicle, period.billingFrom);
};
const getStarting = (vehicle, date, opening) => {
  const saved = mapToObject(vehicle.dailyStartingKmLogs)[date];
  if (validOpening(saved)) return Number(saved);
  const previous = getClosingKmBefore(vehicle, date);
  return previous !== "" ? previous : opening;
};

const isValidNumericId = (value) => Number.isInteger(value) && value > 0;

const isValidDateKey = (value) =>
  /^\d{4}-\d{2}-\d{2}$/.test(String(value ?? ""));


/* =========================================
   GET ALL VEHICLES
========================================= */

const getVehicles = async (req, res) => {
  try {
    const vehicles = await Vehicle.find().sort({
      id: 1,
    });
    const rules = await CustomerBilling.find().lean();
    const rulesByCustomer = new Map(
      rules.map((rule) => [rule.nameKey, rule]),
    );

    return res.status(200).json({
      success: true,
      vehicles: vehicles.map((vehicle) =>
        addBillingPeriod(vehicle, rulesByCustomer, req.query.date),
      ),
    });
  } catch (error) {
    console.error("Get vehicles error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to fetch vehicles.",
    });
  }
};

/* =========================================
   GET SINGLE VEHICLE
========================================= */

const getVehicleById = async (req, res) => {
  try {
    const vehicleId = Number(req.params.id);

    if (!isValidNumericId(vehicleId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid vehicle ID.",
      });
    }

    const vehicle = await Vehicle.findOne({
      id: vehicleId,
    });

    if (!vehicle) {
      return res.status(404).json({
        success: false,
        message: "Vehicle not found.",
      });
    }

    const rules = await CustomerBilling.find().lean();
    const rulesByCustomer = new Map(
      rules.map((rule) => [rule.nameKey, rule]),
    );

    return res.status(200).json({
      success: true,
      vehicle: addBillingPeriod(
        vehicle,
        rulesByCustomer,
        req.query.date,
      ),
    });
  } catch (error) {
    console.error("Get vehicle error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to fetch vehicle.",
    });
  }
};

/* =========================================
   ADD VEHICLE
========================================= */

const addVehicle = async (req, res) => {
  try {
    const normalizedStatus = normalizeVehicleStatus(
      req.body.status ?? "Active",
    );
    if (!normalizedStatus) {
      return res.status(400).json({
        success: false,
        message: `Status must be one of: ${VALID_VEHICLE_STATUSES.join(", ")}.`,
      });
    }
    const vehicleNumber = formatVehicleNumber(req.body.vehicleNumber);

    if (!vehicleNumber) {
      return res.status(400).json({
        success: false,
        message: "Intercarting vehicle number is required.",
      });
    }

    for (let attempt = 0; attempt < 5; attempt++) {
      // Choose the candidate before validation; a unique ID collision retries both checks.
      const lastVehicle = await Vehicle.findOne().sort({ id: -1 }).select("id").lean();
      const nextId = lastVehicle ? Number(lastVehicle.id) + 1 : 1;
      const conflict = await allocationError(vehicleNumber, normalizedStatus,
        toTrimmedString(req.body.vehicleInDate), toTrimmedString(req.body.vehicleOutDate));
      if (conflict) return res.status(conflict.status).json({ success: false, message: conflict.message });
      try {
    const newVehicle = await Vehicle.create({
      id: nextId,

      vehicleNumber,

      status: normalizedStatus,

      ...Object.fromEntries(
        registrationStringFields.map((field) => [
          field,
          toTrimmedString(req.body[field]),
        ]),
      ),
      customerEmail: toLowercaseString(req.body.customerEmail),

      manufacturingYear: toTrimmedString(req.body.manufacturingYear),

      siteName: toTrimmedString(req.body.siteName),

      vehicleType: toTrimmedString(req.body.vehicleType),

      transportProvider: toTrimmedString(req.body.transportProvider),

      dieselScope: toTrimmedString(req.body.dieselScope),

      hireAmount: toTrimmedString(req.body.hireAmount),

      vehicleInDate: toTrimmedString(req.body.vehicleInDate),

      vehicleOutDate: toTrimmedString(req.body.vehicleOutDate),

      driverName: toTrimmedString(req.body.driverName),

      driverNumber: toTrimmedString(req.body.driverNumber),

      vendorName: toTrimmedString(req.body.vendorName),

      vendorEmail: toLowercaseString(req.body.vendorEmail),

      activeStatus: normalizedStatus === "Active",
    });

    return res.status(201).json({
      success: true,
      message: "Intercarting vehicle added successfully.",
      vehicle: newVehicle,
    });
      } catch (error) {
        if (error?.code === 11000 && (error.keyPattern?.id || error.keyValue?.id) && attempt < 4) continue;
        if (error?.code === 11000 && error.keyPattern?.vehicleNumber) {
          const conflict = await allocationError(vehicleNumber, normalizedStatus,
            toTrimmedString(req.body.vehicleInDate), toTrimmedString(req.body.vehicleOutDate));
          if (conflict) return res.status(conflict.status).json({ success: false, message: conflict.message });
        }
        throw error;
      }
    }
  } catch (error) {
    console.error("Add vehicle error:", error);

    if (error?.name === "ValidationError") {
      return res.status(400).json({ success: false, message: error.message });
    }

    if (error?.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "Another registration was saved concurrently. Refresh and retry; only one open allocation is allowed per vehicle.",
      });
    }

    return res.status(500).json({
      success: false,
      message: error.message || "Unable to add vehicle.",
    });
  }
};

/* =========================================
   UPDATE VEHICLE
========================================= */

// Match the issue state read from the database, including legacy missing fields.
const issueSnapshot = (vehicle) => Object.fromEntries([
  "updatedAt", "dailyLogDate", "vehicleStatus", "attendance", "status", "vehicleOutDate",
  "dailyAttendanceLogs", "dailyVehicleStatusLogs",
  "dailyAbsentRemarksLogs", "dailyMaintenanceRemarksLogs", "closedIssues",
].map((field) => [
  field, vehicle.$isDefault(field) ? { $exists: false } : vehicle[field],
]));

const updateVehicle = async (req, res) => {
  try {
    const vehicleId = Number(req.params.id);

    if (!isValidNumericId(vehicleId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid vehicle ID.",
      });
    }

    const currentVehicle = await Vehicle.findOne({
      id: vehicleId,
    });

    if (!currentVehicle) {
      return res.status(404).json({
        success: false,
        message: "Vehicle not found.",
      });
    }

    const normalizedStatus = normalizeVehicleStatus(req.body.status ?? currentVehicle.status) === "Released"
      ? "Released" : issueRows(currentVehicle).some(
      (issue) => issue.type === "Maintenance" && issue.status === "Open",
    ) ? "Maintenance" : normalizeVehicleStatus(
      req.body.status ?? currentVehicle.status,
    );
    if (!normalizedStatus) {
      return res.status(400).json({
        success: false,
        message: `Status must be one of: ${VALID_VEHICLE_STATUSES.join(", ")}.`,
      });
    }

    const vehicleNumber = formatVehicleNumber(
      req.body.vehicleNumber ?? currentVehicle.vehicleNumber,
    );

    if (!vehicleNumber) {
      return res.status(400).json({
        success: false,
        message: "Vehicle number is required.",
      });
    }

    const conflict = await allocationError(vehicleNumber, normalizedStatus,
      toTrimmedString(req.body.vehicleInDate, currentVehicle.vehicleInDate),
      toTrimmedString(req.body.vehicleOutDate, currentVehicle.vehicleOutDate), vehicleId);
    if (conflict) return res.status(conflict.status).json({ success: false, message: conflict.message });

    const updatedData = {
      vehicleNumber,

      ...Object.fromEntries(
        registrationStringFields.map((field) => [
          field,
          toTrimmedString(req.body[field], currentVehicle[field]),
        ]),
      ),
      customerEmail: toLowercaseString(
        req.body.customerEmail,
        currentVehicle.customerEmail,
      ),

      status: normalizedStatus,

      manufacturingYear: toTrimmedString(
        req.body.manufacturingYear,
        currentVehicle.manufacturingYear,
      ),

      siteName: toTrimmedString(req.body.siteName, currentVehicle.siteName),

      vehicleType: toTrimmedString(
        req.body.vehicleType,
        currentVehicle.vehicleType,
      ),

      transportProvider: toTrimmedString(
        req.body.transportProvider,
        currentVehicle.transportProvider,
      ),

      dieselScope: toTrimmedString(
        req.body.dieselScope,
        currentVehicle.dieselScope,
      ),

      hireAmount: toTrimmedString(
        req.body.hireAmount,
        currentVehicle.hireAmount,
      ),

      vehicleInDate: toTrimmedString(
        req.body.vehicleInDate,
        currentVehicle.vehicleInDate,
      ),

      vehicleOutDate: toTrimmedString(
        req.body.vehicleOutDate,
        currentVehicle.vehicleOutDate,
      ),

      driverName: toTrimmedString(
        req.body.driverName,
        currentVehicle.driverName,
      ),

      driverNumber: toTrimmedString(
        req.body.driverNumber,
        currentVehicle.driverNumber,
      ),

      vendorName: toTrimmedString(
        req.body.vendorName,
        currentVehicle.vendorName,
      ),

      vendorEmail: toLowercaseString(
        req.body.vendorEmail,
        currentVehicle.vendorEmail,
      ),

      activeStatus: normalizedStatus === "Active",
    };

    const releaseClosures = normalizedStatus === "Released"
      ? releasedIssueClosures(currentVehicle, updatedData.vehicleOutDate) : [];
    if (normalizedStatus === "Released") updatedData.vehicleStatus = "Released";
    const updatedVehicle = await Vehicle.findOneAndUpdate(
      {
        _id: currentVehicle._id, id: vehicleId,
        ...issueSnapshot(currentVehicle),
      },
      {
        $set: updatedData,
        ...(releaseClosures.length ? { $push: { closedIssues: { $each: releaseClosures } } } : {}),
      },
      {
        new: true,
        runValidators: true,
      },
    );

    if (!updatedVehicle) return res.status(409).json({
      success: false, message: "Vehicle changed during save. Refresh before retrying.",
    });
    return res.status(200).json({
      success: true,
      message: "Intercarting vehicle updated successfully.",
      vehicle: updatedVehicle,
    });
  } catch (error) {
    console.error("Update vehicle error:", error);
    if (error.releaseClosure) return res.status(409).json({ success: false, message: error.message });

    if (error?.name === "ValidationError") {
      return res.status(400).json({ success: false, message: error.message });
    }

    if (error?.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "Vehicle number already exists.",
      });
    }

    return res.status(500).json({
      success: false,
      message: error.message || "Unable to update vehicle.",
    });
  }
};

/* =========================================
   DELETE VEHICLE
========================================= */

const deleteVehicle = async (req, res) => {
  try {
    const vehicleId = Number(req.params.id);

    if (!isValidNumericId(vehicleId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid vehicle ID.",
      });
    }

    const deletedVehicle = await Vehicle.findOneAndDelete({
      id: vehicleId,
    });

    if (!deletedVehicle) {
      return res.status(404).json({
        success: false,
        message: "Vehicle not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Intercarting vehicle deleted successfully.",
      vehicle: deletedVehicle,
    });
  } catch (error) {
    console.error("Delete vehicle error:", error);

    return res.status(500).json({
      success: false,
      message: error.message || "Unable to delete vehicle.",
    });
  }
};

/* =========================================
   BULK UPDATE DAILY LOG
   PUT /api/intercarting/daily-log/bulk
========================================= */

const bulkUpdateDailyLog = async (req, res) => {
  try {
    const { selectedDate, vehicles: incomingRows } = req.body;

    if (!isValidDateKey(selectedDate)) {
      return res.status(400).json({
        success: false,
        message: "A valid date in YYYY-MM-DD format is required.",
      });
    }

    if (!Array.isArray(incomingRows) || incomingRows.length === 0) {
      return res.status(400).json({
        success: false,
        message: "No vehicle rows are available to save.",
      });
    }

    for (const row of incomingRows) {
      const status = normalizeVehicleStatus(row.vehicleStatus);
      if (
        !status
      ) {
        return res.status(400).json({
          success: false,
          message: `Valid status and maintenance remarks required for vehicle ${row.id}.`,
        });
      }
      if (
        !["Present", "Absent"].includes(row.attendance)
      ) {
        return res.status(400).json({
          success: false,
          message: `Valid attendance and absent remarks required for vehicle ${row.id}.`,
        });
      }
    }
    const closurePlans = new Map();
    for (const row of incomingRows) {
      const vehicle = await Vehicle.findOne({ id: Number(row.id) });
      if (!vehicle) continue;
      const alreadyReleased = normalizeVehicleStatus(vehicle.status) === "Released";
      if (alreadyReleased && (!isValidDateKey(vehicle.vehicleOutDate) || selectedDate > vehicle.vehicleOutDate))
        return res.status(409).json({ success: false, message: "Daily logs cannot reopen a released allocation or extend past its out date." });
      if (normalizeVehicleStatus(row.vehicleStatus) === "Released") {
        const releaseDate = toTrimmedString(row.vehicleOutDate || vehicle.vehicleOutDate || selectedDate);
        const conflict = await allocationError(vehicle.vehicleNumber, "Released", vehicle.vehicleInDate, releaseDate, vehicle.id);
        if (conflict) return res.status(conflict.status).json({ success: false, message: conflict.message });
        const records = releasedIssueClosures(vehicle, releaseDate);
        closurePlans.set(Number(row.id), { records, releaseDate, ...issueSnapshot(vehicle) });
        continue;
      }
      if (row.attendance === "Absent" && (vehicle.closedIssues || []).some(
        (i) => i.type === "Absent" && i.closingDate === selectedDate &&
          !(alreadyReleased && i.remarks === "Vehicle Released")
      )) return res.status(400).json({
        success: false, message: `Attendance must remain Present on the recorded absence closing date for ${vehicle.vehicleNumber}.`,
      });
      const lifecycle = issueRows(vehicle);
      if (lifecycle.some((issue) => issue.status === "Open" && issue.date > selectedDate &&
        (issue.type === "Absent" ? row.attendance === "Absent" :
          normalizeVehicleStatus(row.vehicleStatus) === "Maintenance")))
        return res.status(409).json({
          success: false, message: "An issue is already open with a later opening date. Refresh before retrying.",
        });
      const open = lifecycle.filter(
        (i) =>
          i.status === "Open" &&
          i.date <= selectedDate,
      );
      const closures = Array.isArray(row.issueClosures)
        ? row.issueClosures
        : [];
      for (const issue of open) {
        if (closures.some((c) => c.key === issue.key)) continue;
        if (issue.type === "Absent") {
          row.attendance = "Absent";
          row.absentRemarks = issue.observation;
        } else {
          row.vehicleStatus = "Under Maintenance";
          row.maintenanceRemarks = issue.observation;
        }
      }
      if ((normalizeVehicleStatus(row.vehicleStatus) === "Maintenance" && !toTrimmedString(row.maintenanceRemarks)) ||
          (row.attendance === "Absent" && !toTrimmedString(row.absentRemarks)))
        return res.status(400).json({
          success: false, message: "Opening remarks required for vehicle " + row.id + ".",
        });
      const records = [];
      for (const type of ["Absent", "Maintenance"]) {
        const ending =
          type === "Absent"
            ? row.attendance === "Present"
            : normalizeVehicleStatus(row.vehicleStatus) !== "Maintenance";
        const issue = open
          .filter((i) => i.type === type)
          .sort((a, b) => b.date.localeCompare(a.date))[0];
        if (!ending || !issue) continue;
        if (req.employeeAccess && !req.employeeAccess.effectivePermissions.includes(
          type === "Absent" ? "intercarting.absentReports.close" : "intercarting.maintenanceReports.close"
        )) return res.status(403).json({ success: false, message: `${type} Report Close permission required.` });
        const supplied = closures.find((c) => c.key === issue.key);
        if (type === "Maintenance" && issue.lastDate > selectedDate)
          return res.status(400).json({
            success: false, message: "Closing date cannot precede the last recorded issue date.",
          });
        const remarks =
          typeof supplied?.remarks === "string" ? supplied.remarks.trim() : "";
        if (!remarks || remarks.length > 2000)
          return res.status(400).json({
            success: false,
            message: `Closing remarks required for ${vehicle.vehicleNumber} (${type}).`,
          });
        records.push({
          ...issue,
          // Preserve later absence logs as a separate episode after closure.
          lastDate:
            type === "Absent" && issue.lastDate > selectedDate
              ? Object.keys(mapToObject(vehicle.dailyAttendanceLogs))
                  .filter((date) =>
                    date >= issue.date && date < selectedDate &&
                    toLowercaseString(mapToObject(vehicle.dailyAttendanceLogs)[date]) === "absent"
                  )
                  .sort().pop() || issue.date
              : issue.lastDate,
          status: "Closed",
          closingDate: selectedDate,
          remarks,
        });
      }
      if (closures.some((c) => !records.some((r) => r.key === c.key)))
        return res.status(409).json({
          success: false,
          message: "Issue history changed. Refresh and retry.",
        });
      closurePlans.set(Number(row.id), {
        records,
        ...issueSnapshot(vehicle),
      });
    }
    const rules = await CustomerBilling.find().lean();
    const rulesByCustomer = new Map(
      rules.map((rule) => [rule.nameKey, rule]),
    );

    const updatedVehicles = [];
    const skippedRows = [];

    for (const row of incomingRows) {
      const vehicleId = Number(row.id);

      if (!isValidNumericId(vehicleId)) {
        skippedRows.push({
          id: row.id ?? null,
          reason: "Invalid numeric vehicle ID.",
        });

        continue;
      }

      const existingVehicle = await Vehicle.findOne({
        id: vehicleId,
      });

      if (!existingVehicle) {
        skippedRows.push({
          id: vehicleId,
          reason: "Vehicle not found.",
        });

        continue;
      }

      const dailyKmLogs = mapToObject(existingVehicle.dailyKmLogs);

      const dailyStartingKmLogs = mapToObject(
        existingVehicle.dailyStartingKmLogs,
      );

      const dailyClosingKmLogs = mapToObject(
        existingVehicle.dailyClosingKmLogs,
      );

      const dailyLoadIdleLogs = mapToObject(existingVehicle.dailyLoadIdleLogs);

      const dailyVehicleStatusLogs = mapToObject(
        existingVehicle.dailyVehicleStatusLogs,
      );

      const dailyAttendanceLogs = mapToObject(
        existingVehicle.dailyAttendanceLogs,
      );

      const dailyAbsentRemarksLogs = mapToObject(
        existingVehicle.dailyAbsentRemarksLogs,
      );
      const dailyMaintenanceRemarksLogs = mapToObject(
        existingVehicle.dailyMaintenanceRemarksLogs,
      );
      const dailyDieselLogs = mapToObject(existingVehicle.dailyDieselLogs);

      const dailyDieselConsumptionLogs = mapToObject(
        existingVehicle.dailyDieselConsumptionLogs,
      );

      const monthlyOpenKmLogs = mapToObject(existingVehicle.monthlyOpenKmLogs);
      const billingPeriodOpenKmLogs = mapToObject(
        existingVehicle.billingPeriodOpenKmLogs,
      );
      const billingPeriod = getBillingPeriod(
        existingVehicle,
        selectedDate,
        rulesByCustomer,
      );
      const billingPeriodKeyValue = billingPeriodKey(billingPeriod);

      const legacyDate = String(existingVehicle.dailyLogDate || "").slice(
        0,
        10,
      );
      if (legacyDate && !dailyVehicleStatusLogs[legacyDate])
        dailyVehicleStatusLogs[legacyDate] = existingVehicle.vehicleStatus;
      const legacyMonth = legacyDate.slice(0, 7);
      if (
        legacyMonth &&
        (normalizeCustomerName(existingVehicle.customerName) !== "suzlon" ||
          legacyDate < SUZLON_LOG_CYCLE_EFFECTIVE_DATE) &&
        !validOpening(monthlyOpenKmLogs[legacyMonth]) &&
        validReading(existingVehicle.monthOpenKm)
      ) {
        monthlyOpenKmLogs[legacyMonth] = Number(existingVehicle.monthOpenKm);
      }
      if (
        validOpening(row.monthOpenKm) &&
        (row.monthOpenKmCorrection === true ||
          !validOpening(billingPeriodOpenKmLogs[billingPeriodKeyValue]))
      ) {
        billingPeriodOpenKmLogs[billingPeriodKeyValue] = Number(
          row.monthOpenKm,
        );
      }
      const opening = getBillingPeriodOpening(
        existingVehicle,
        billingPeriod,
        billingPeriodOpenKmLogs,
        normalizeCustomerName(existingVehicle.customerName) === "suzlon" &&
          selectedDate < SUZLON_LOG_CYCLE_EFFECTIVE_DATE,
      );
      if (opening !== "")
        billingPeriodOpenKmLogs[billingPeriodKeyValue] = opening;
      const todayKm = toFiniteNumber(row.todayKm, 0);
      const automaticStart = getStarting(
        existingVehicle,
        selectedDate,
        opening,
      );
      const needsOperationalOpening =
        normalizeCustomerName(existingVehicle.customerName) === "suzlon" &&
        selectedDate >= SUZLON_LOG_CYCLE_EFFECTIVE_DATE;
      if (
        todayKm < 0 ||
        (automaticStart === "" && (todayKm > 0 || needsOperationalOpening))
      ) {
        skippedRows.push({
          id: vehicleId,
          reason: "Enter a valid opening KM and non-negative Today KM.",
        });
        continue;
      }
      const startingKm = automaticStart === "" ? 0 : automaticStart;
      const closingKm = startingKm + todayKm;

      const diesel = toFiniteNumber(row.diesel, 0);

      const dieselConsumption = toFiniteNumber(row.dieselConsumption, 0);

      const loadIdle = toTrimmedString(
        Object.prototype.hasOwnProperty.call(row, "loadIdle")
          ? row.loadIdle
          : dailyLoadIdleLogs[selectedDate],
      );

      const attendance = toTrimmedString(row.attendance, "Present");

      const status = normalizeVehicleStatus(row.vehicleStatus);
      const vehicleStatus =
        status === "Maintenance" ? "Under Maintenance" : status;
      dailyMaintenanceRemarksLogs[selectedDate] =
        status === "Maintenance" ? toTrimmedString(row.maintenanceRemarks) : "";

      dailyKmLogs[selectedDate] = todayKm;

      dailyStartingKmLogs[selectedDate] = startingKm;

      dailyClosingKmLogs[selectedDate] = closingKm;

      dailyLoadIdleLogs[selectedDate] = loadIdle;

      dailyVehicleStatusLogs[selectedDate] = vehicleStatus;

      if (
        legacyDate &&
        !dailyAttendanceLogs[legacyDate] &&
        existingVehicle.attendance
      )
        dailyAttendanceLogs[legacyDate] = existingVehicle.attendance;
      dailyAttendanceLogs[selectedDate] = attendance;
      dailyAbsentRemarksLogs[selectedDate] =
        attendance === "Absent" ? toTrimmedString(row.absentRemarks) : "";

      dailyDieselLogs[selectedDate] = diesel;

      dailyDieselConsumptionLogs[selectedDate] = dieselConsumption;

      const monthlyKm = calculateMonthlyKm(closingKm, opening);

      const updateData = {
        startingKm,
        closingKm,
        todayKm,
        monthlyKm: monthlyKm === "" ? null : monthlyKm,

        monthOpenKm: billingPeriodOpenKmLogs[billingPeriodKeyValue] ?? "",

        loadIdle,
        attendance,
        vehicleStatus,
        status,
        activeStatus: status === "Active",
        diesel,
        dieselConsumption,

        dailyKmLogs,
        dailyStartingKmLogs,
        dailyClosingKmLogs,
        dailyLoadIdleLogs,
        dailyVehicleStatusLogs,
        dailyAttendanceLogs,
        dailyAbsentRemarksLogs,
        dailyMaintenanceRemarksLogs,
        dailyDieselLogs,
        dailyDieselConsumptionLogs,
        monthlyOpenKmLogs,
        billingPeriodOpenKmLogs,

        dailyLogDate: selectedDate,
      };

      if (legacyDate && selectedDate < legacyDate) {
        for (const field of [
          "startingKm",
          "closingKm",
          "todayKm",
          "monthlyKm",
          "monthOpenKm",
          "loadIdle",
          "attendance",
          "vehicleStatus",
          "status",
          "activeStatus",
          "diesel",
          "dieselConsumption",
          "dailyLogDate",
        ]) {
          delete updateData[field];
        }
      }

      const plan = closurePlans.get(vehicleId);
      if (!plan) return res.status(409).json({
        success: false, message: "Vehicle changed during save. Refresh before retrying.",
      });
      const { records: plannedRecords, releaseDate, ...snapshot } = plan;
      let records = plannedRecords;
      if (releaseDate) {
        updateData.status = "Released";
        updateData.vehicleStatus = "Released";
        updateData.activeStatus = false;
        updateData.vehicleOutDate = releaseDate;
        const projected = { ...existingVehicle.toObject(), ...updateData,
          closedIssues: [...existingVehicle.closedIssues, ...records] };
        records = [...records, ...releasedIssueClosures(projected, releaseDate)];
      } else if (normalizeVehicleStatus(existingVehicle.status) === "Released") {
        updateData.status = "Released";
        updateData.vehicleStatus = "Released";
        updateData.activeStatus = false;
        if (issueRows({ ...existingVehicle.toObject(), ...updateData }).some((issue) => issue.status === "Open"))
          return res.status(409).json({ success: false, message: "Historical edits cannot reopen issues on a released allocation." });
      }
      const updatedVehicle = await Vehicle.findOneAndUpdate(
        { _id: existingVehicle._id, id: vehicleId, ...snapshot },
        {
          $set: updateData,
          ...(records?.length
            ? { $push: { closedIssues: { $each: records } } }
            : {}),
        },
        {
          new: true,
          runValidators: true,
        },
      );

      if (updatedVehicle) {
        updatedVehicles.push(
          addBillingPeriod(updatedVehicle, rulesByCustomer, selectedDate),
        );
      } else {
        return res.status(409).json({
          success: false,
          message: "Vehicle changed during save. Refresh before retrying.",
        });
      }
    }

    if (updatedVehicles.length === 0) {
      return res.status(404).json({
        success: false,
        message: "No matching vehicle records were updated.",
        skippedRows,
      });
    }

    return res.status(200).json({
      success: true,
      message: "Vehicle daily-log records saved successfully.",
      updatedCount: updatedVehicles.length,
      skippedCount: skippedRows.length,
      vehicles: updatedVehicles,
      skippedRows,
    });
  } catch (error) {
    console.error("Bulk daily-log update error:", error);
    if (error.releaseClosure) return res.status(409).json({ success: false, message: error.message });

    if (error?.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "A duplicate vehicle number was found.",
      });
    }

    return res.status(500).json({
      success: false,
      message: error.message || "Unable to save vehicle records.",
    });
  }
};

// Reconstruct historical issue episodes from the existing daily logs.
const issueRows = (vehicle) => {
  const closed = (vehicle.closedIssues || []).map((x) => ({
    ...(typeof x.toObject === "function" ? x.toObject() : x),
    status: "Closed",
  }));
  const result = [...closed];
  for (const [type, field, remarksField] of [
    ["Absent", "dailyAttendanceLogs", "dailyAbsentRemarksLogs"],
    ["Maintenance", "dailyVehicleStatusLogs", "dailyMaintenanceRemarksLogs"],
  ]) {
    const logs = mapToObject(vehicle[field]);
    const remarks = mapToObject(vehicle[remarksField]);
    const latest = String(vehicle.dailyLogDate || "").slice(0, 10);
    if (isValidDateKey(latest) && !(latest in logs))
      logs[latest] =
        type === "Absent" ? vehicle.attendance : vehicle.vehicleStatus;
    let current = null;
    for (const date of Object.keys(logs).filter(isValidDateKey).sort()) {
      if (normalizeVehicleStatus(vehicle.status) === "Released" &&
          closed.some((issue) => issue.type === type && issue.remarks === "Vehicle Released" && date >= issue.closingDate)) { current = null; continue; }
      if (current && closed.some((x) =>
        x.type === type && current.lastDate < x.closingDate && x.closingDate <= date
      )) current = null;
      if (
        closed.some(
          (x) => x.type === type && x.date <= date &&
            (date < x.closingDate ||
              (type === "Absent" && date === x.closingDate)),
        )
      ) {
        current = null;
        continue;
      }
      const active =
        type === "Absent"
          ? toLowercaseString(logs[date]) === "absent"
          : normalizeVehicleStatus(logs[date]) === "Maintenance";
      if (!active) {
        if (closed.some((x) => x.type === type && x.closingDate === date))
          current = null;
        continue;
      }
      if (!current) {
        current = {
          key: (() => {
            const base = `${type}-${date}`;
            let key = base;
            let sequence = 2;
            while (closed.some((x) => x.key === key))
              key = `${base}-${sequence++}`;
            return key;
          })(),
          date,
          type,
          vehicleId: vehicle.id,
          vehicleNumber: vehicle.vehicleNumber,
          site: vehicle.siteName,
          transporter: vehicle.transportProvider || vehicle.vendorName,
          observation: remarks[date] || "Not recorded",
          status: "Open",
          lastDate: date,
        };
        result.push(current);
      } else current.lastDate = date;
    }
  }
  return result;
};
const releasedIssueClosures = (vehicle, closingDate) => {
  const open = issueRows(vehicle).filter((issue) => issue.status === "Open");
  if (!vehicle._id || !isValidNumericId(vehicle.id) || !isValidDateKey(closingDate) ||
      !Number.isFinite(Date.parse(closingDate)) || new Date(closingDate).toISOString().slice(0, 10) !== closingDate ||
      open.some((issue) => issue.vehicleId !== vehicle.id || issue.date > closingDate || issue.lastDate > closingDate))
    throw Object.assign(new Error("Confirm the allocation reference and an out date on or after the last open issue date before release."), { releaseClosure: true });
  return open.map((issue) => ({ ...issue, status: "Closed", closingDate, remarks: "Vehicle Released" }));
};

const getIssueReport = async (req, res) => {
  try {
    const vehicles = await Vehicle.find();
    const report = String(req.employeeReport || req.query.report || "").toLowerCase();
    return res.json({
      success: true,
      issues: vehicles
        .flatMap(issueRows)
        .filter((issue) =>
          report === "absent"
            ? issue.type === "Absent"
            : report === "maintenance"
              ? issue.type !== "Absent"
              : true,
        )
        .sort((a, b) => b.date.localeCompare(a.date)),
    });
  } catch (error) {
    return res
      .status(500)
      .json({ success: false, message: "Unable to load issue report." });
  }
};
const closeIssue = async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { key, closingDate } = req.body;
    const remarks =
      typeof req.body.remarks === "string" ? req.body.remarks.trim() : "";
    if (
      !isValidNumericId(id) ||
      !remarks ||
      remarks.length > 2000 ||
      !isValidDateKey(closingDate) ||
      !Number.isFinite(Date.parse(closingDate)) ||
      new Date(closingDate).toISOString().slice(0, 10) !== closingDate
    )
      return res
        .status(400)
        .json({ message: "Valid closing date and remarks required." });
    const vehicle = await Vehicle.findOne({ id });
    const issue =
      vehicle &&
      issueRows(vehicle).find((x) => x.key === key && x.status === "Open");
    if (!issue)
      return res
        .status(409)
        .json({ message: "Issue no longer open. Refresh the report." });
    if (req.employeeAccess) {
      const permission = issue.type === "Absent"
        ? "intercarting.absentReports.close"
        : "intercarting.maintenanceReports.close";
      if (!req.employeeAccess.effectivePermissions.includes(permission))
        return res.status(403).json({ success: false, message: `${permission} permission required.` });
    }
    if (closingDate < issue.lastDate)
      return res.status(400).json({
        message: "Closing date cannot precede the last recorded issue date.",
      });
    const updated = await Vehicle.findOneAndUpdate(
      {
        id, ...issueSnapshot(vehicle), "closedIssues.key": { $ne: key },
      },
      {
        $push: {
          closedIssues: { ...issue, closingDate, remarks, status: "Closed" },
        },
        $set: {
          [issue.type === "Absent"
            ? `dailyAttendanceLogs.${closingDate}`
            : `dailyVehicleStatusLogs.${closingDate}`]:
            issue.type === "Absent" ? "Present" : "Active",
          ...(issue.type === "Absent" ? {
            [`dailyAbsentRemarksLogs.${closingDate}`]: "",
            ...(closingDate >= String(vehicle.dailyLogDate || "").slice(0, 10)
              ? { attendance: "Present" } : {}),
          } : {
            ...(closingDate >= String(vehicle.dailyLogDate || "").slice(0, 10)
              ? { status: "Active", vehicleStatus: "Active", activeStatus: true } : {}),
          }),
        },
      },
      { new: true, runValidators: true },
    );
    if (!updated)
      return res
        .status(409)
        .json({ message: "Record changed. Refresh and retry." });
    return res.json({ success: true });
  } catch (error) {
    return res.status(500).json({ message: "Unable to close issue." });
  }
};

module.exports = {
  getIssueReport,
  closeIssue,
  getVehicles,
  getVehicleById,
  addVehicle,
  updateVehicle,
  deleteVehicle,
  bulkUpdateDailyLog,
};
