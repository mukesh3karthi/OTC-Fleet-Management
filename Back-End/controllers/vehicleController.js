const Vehicle = require("../models/Vehicle");
const VALID_VEHICLE_STATUSES = ["Active", "Maintenance", "Under Induction", "Released"];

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
  if (last && !validReading(logs[last]) && validReading(vehicle.closingKm))
    logs[last] = vehicle.closingKm;
  const date = Object.keys(logs)
    .filter(
      (key) =>
        /^\d{4}-\d{2}-\d{2}$/.test(key) &&
        key < cutoff &&
        key >= lower &&
        validReading(logs[key]),
    )
    .sort()
    .pop();
  return date ? Number(logs[date]) : "";
};
const getOpening = (vehicle, date, openings) => {
  const month = date.slice(0, 7);
  if (validOpening(openings[month])) return Number(openings[month]);
  return getClosingKmBefore(vehicle, `${month}-01`);
};
const getStarting = (vehicle, date, opening) => {
  const previous = getClosingKmBefore(vehicle, date, `${date.slice(0, 7)}-01`);
  return previous !== "" ? previous : opening;
};

const isValidNumericId = (value) => Number.isInteger(value) && value > 0;

const isValidDateKey = (value) =>
  /^\d{4}-\d{2}-\d{2}$/.test(String(value ?? ""));

const getLatestPreviousText = (logs, selectedDate) => {
  if (!logs || typeof logs !== "object" || !selectedDate) {
    return "";
  }

  const previousDates = Object.keys(logs)
    .map((date) => String(date).slice(0, 10))
    .filter(
      (date) =>
        /^\d{4}-\d{2}-\d{2}$/.test(date) &&
        date < selectedDate &&
        String(logs[date] ?? "").trim(),
    )
    .sort((first, second) => second.localeCompare(first));

  if (previousDates.length === 0) {
    return "";
  }

  return String(logs[previousDates[0]] ?? "").trim();
};

/* =========================================
   GET ALL VEHICLES
========================================= */

const getVehicles = async (req, res) => {
  try {
    const vehicles = await Vehicle.find().sort({
      id: 1,
    });

    return res.status(200).json({
      success: true,
      vehicles,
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

    return res.status(200).json({
      success: true,
      vehicle,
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

    const duplicateVehicle = await Vehicle.findOne({
      vehicleNumber,
    });

    if (duplicateVehicle) {
      return res.status(409).json({
        success: false,
        message: "Intercarting vehicle number already exists.",
      });
    }

    const lastVehicle = await Vehicle.findOne()
      .sort({
        id: -1,
      })
      .select("id")
      .lean();

    const nextId = lastVehicle ? Number(lastVehicle.id) + 1 : 1;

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
    console.error("Add vehicle error:", error);

    if (error?.name === "ValidationError") {
      return res.status(400).json({ success: false, message: error.message });
    }

    if (error?.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "Vehicle number or vehicle ID already exists.",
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

    const normalizedStatus = normalizeVehicleStatus(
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

    const duplicateVehicle = await Vehicle.findOne({
      vehicleNumber,
      id: {
        $ne: vehicleId,
      },
    });

    if (duplicateVehicle) {
      return res.status(409).json({
        success: false,
        message: "Vehicle number already exists.",
      });
    }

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

    const updatedVehicle = await Vehicle.findOneAndUpdate(
      {
        id: vehicleId,
      },
      {
        $set: updatedData,
      },
      {
        new: true,
        runValidators: true,
      },
    );

    return res.status(200).json({
      success: true,
      message: "Intercarting vehicle updated successfully.",
      vehicle: updatedVehicle,
    });
  } catch (error) {
    console.error("Update vehicle error:", error);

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
   PUT /api/vehicles/daily-log/bulk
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
      if (!status || (status === "Maintenance" && !toTrimmedString(row.maintenanceRemarks))) {
        return res.status(400).json({ success: false, message: `Valid status and maintenance remarks required for vehicle ${row.id}.` });
      }
      if (
        !["Present", "Absent"].includes(row.attendance) ||
        (row.attendance === "Absent" && !toTrimmedString(row.absentRemarks))
      ) {
        return res
          .status(400)
          .json({
            success: false,
            message: `Valid attendance and absent remarks required for vehicle ${row.id}.`,
          });
      }
    }
    const monthKey = selectedDate.slice(0, 7);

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
      const dailyMaintenanceRemarksLogs = mapToObject(existingVehicle.dailyMaintenanceRemarksLogs);
      const dailyDieselLogs = mapToObject(existingVehicle.dailyDieselLogs);

      const dailyDieselConsumptionLogs = mapToObject(
        existingVehicle.dailyDieselConsumptionLogs,
      );

      const monthlyOpenKmLogs = mapToObject(existingVehicle.monthlyOpenKmLogs);

      const legacyDate = String(existingVehicle.dailyLogDate || "").slice(
        0,
        10,
      );
      const legacyMonth = legacyDate.slice(0, 7);
      if (
        legacyMonth &&
        !validOpening(monthlyOpenKmLogs[legacyMonth]) &&
        validReading(existingVehicle.monthOpenKm)
      ) {
        monthlyOpenKmLogs[legacyMonth] = Number(existingVehicle.monthOpenKm);
      }
      if (
        validOpening(row.monthOpenKm) &&
        (row.monthOpenKmCorrection === true ||
          !validOpening(monthlyOpenKmLogs[monthKey]))
      ) {
        monthlyOpenKmLogs[monthKey] = Number(row.monthOpenKm);
      }
      const opening = getOpening(
        existingVehicle,
        selectedDate,
        monthlyOpenKmLogs,
      );
      if (opening !== "") monthlyOpenKmLogs[monthKey] = opening;
      const todayKm = toFiniteNumber(row.todayKm, 0);
      const automaticStart = getStarting(
        existingVehicle,
        selectedDate,
        opening,
      );
      if (todayKm < 0 || (automaticStart === "" && todayKm > 0)) {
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

      const enteredLoadIdle = toTrimmedString(row.loadIdle);

      const previousLoadIdle = getLatestPreviousText(
        dailyLoadIdleLogs,
        selectedDate,
      );

      const loadIdle =
        enteredLoadIdle ||
        previousLoadIdle ||
        toTrimmedString(existingVehicle.loadIdle);

      const attendance = toTrimmedString(row.attendance, "Present");

      const status = normalizeVehicleStatus(row.vehicleStatus);
      const vehicleStatus = status === "Maintenance" ? "Under Maintenance" : status;
      dailyMaintenanceRemarksLogs[selectedDate] = status === "Maintenance" ? toTrimmedString(row.maintenanceRemarks) : "";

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

      const monthlyKm = Object.entries(dailyKmLogs).reduce(
        (total, [date, km]) => {
          if (String(date).slice(0, 7) !== monthKey) {
            return total;
          }

          return total + toFiniteNumber(km, 0);
        },
        0,
      );

      const updateData = {
        startingKm,
        closingKm,
        todayKm,
        monthlyKm,

        monthOpenKm: monthlyOpenKmLogs[monthKey] ?? "",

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

      const updatedVehicle = await Vehicle.findOneAndUpdate(
        {
          id: vehicleId,
        },
        {
          $set: updateData,
        },
        {
          new: true,
          runValidators: true,
        },
      );

      if (updatedVehicle) {
        updatedVehicles.push(updatedVehicle);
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

module.exports = {
  getVehicles,
  getVehicleById,
  addVehicle,
  updateVehicle,
  deleteVehicle,
  bulkUpdateDailyLog,
};
