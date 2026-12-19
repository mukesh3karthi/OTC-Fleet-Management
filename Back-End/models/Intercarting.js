const mongoose = require("mongoose");
const optionalText = { type: String, trim: true, default: "" };
const optionalEmail = {
  type: String,
  trim: true,
  lowercase: true,
  default: "",
};
const STATUS_OPTIONS = ["Active", "Maintenance", "Under Induction", "Released"];
const issueSchema = new mongoose.Schema(
  {
    key: { type: String, required: true },
    date: String,
    type: { type: String, enum: ["Absent", "Maintenance"] },
    vehicleId: Number,
    vehicleNumber: String,
    site: String,
    transporter: String,
    observation: String,
    status: { type: String, enum: ["Closed"] },
    lastDate: String,
    closingDate: { type: String, required: true },
    remarks: { type: String, required: true, trim: true },
  },
  { _id: false },
);
const vehicleSchema = new mongoose.Schema(
  {
    id: { type: Number, required: true, unique: true, index: true },
    vehicleNumber: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
    },
    status: {
      type: String,
      enum: STATUS_OPTIONS,
      default: "Active",
      trim: true,
    },
    ...Object.fromEntries(
      "vehicleType vehicleModel manufacturingYear dieselScope vendorName vendorContact hireAmount period transportProvider vehicleInDate vehicleOutDate customerName siteName driverName driverNumber remarks loadIdle dailyLogDate"
        .split(" ")
        .map((k) => [k, optionalText]),
    ),
    vendorEmail: optionalEmail,
    customerEmail: optionalEmail,
    ...Object.fromEntries(
      "startingKm closingKm todayKm monthlyKm diesel dieselConsumption"
        .split(" ")
        .map((k) => [k, { type: Number, default: 0 }]),
    ),
    activeStatus: { type: Boolean, default: true },
    monthOpenKm: { type: mongoose.Schema.Types.Mixed, default: "" },
    attendance: { type: String, trim: true, default: "Present" },
    vehicleStatus: { type: String, trim: true, default: "Active" },
    ...Object.fromEntries(
      "dailyKmLogs dailyStartingKmLogs dailyClosingKmLogs dailyDieselLogs dailyDieselConsumptionLogs monthlyOpenKmLogs billingPeriodOpenKmLogs"
        .split(" ")
        .map((k) => [k, { type: Map, of: Number, default: {} }]),
    ),
    // Distinguish confirmed zero KM from unrecorded/legacy default zero KM.
    dailyKmRecordedLogs: { type: Map, of: Boolean, default: {} },
    // A separately entered or corrected baseline anchors a new segment.
    billingPeriodManualOpeningLogs: { type: Map, of: Boolean, default: {} },
    ...Object.fromEntries(
      "dailyLoadIdleLogs dailyVehicleStatusLogs dailyAttendanceLogs dailyAbsentRemarksLogs dailyMaintenanceRemarksLogs"
        .split(" ")
        .map((k) => [k, { type: Map, of: String, default: {} }]),
    ),
    closedIssues: { type: [issueSchema], default: [] },
  },
  {
    timestamps: true,
    collection: "intercartingvehicles",
    versionKey: false,
    toJSON: {
      virtuals: true,
      transform(_doc, returnedObject) {
        returnedObject._id = returnedObject._id?.toString();
        return returnedObject;
      },
    },
    toObject: { virtuals: true },
  },
);
vehicleSchema.index({ vehicleNumber: 1 }, {
  name: "vehicleNumber_open_allocation_unique",
  unique: true,
  partialFilterExpression: { status: { $in: ["Active", "Maintenance", "Under Induction"] } },
});
vehicleSchema.pre("validate", function () {
  if (this.vehicleNumber)
    this.vehicleNumber = String(this.vehicleNumber)
      .trim()
      .replace(/\s+/g, "")
      .toUpperCase();
  const normalized = String(this.status || "")
    .trim()
    .toLowerCase();
  if (["inactive", "off duty", "off-duty"].includes(normalized))
    this.status = "Released";
  if (["under maintenance", "undermaintenance"].includes(normalized))
    this.status = "Maintenance";
  if (normalized === "underinduction") this.status = "Under Induction";
  this.activeStatus = this.status === "Active";
});
module.exports =
  mongoose.models.IntercartingVehicle ||
  mongoose.model("IntercartingVehicle", vehicleSchema);
