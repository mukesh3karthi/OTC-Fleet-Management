const mongoose = require("mongoose");
require("./KeyAccountUser"); // Historical creator population remains supported.

const { Schema } = mongoose;

/* =========================================================

   DIMENSIONS

\========================================================= */

const dimensionsSchema = new Schema(
  {
    length: {
      type: Number,

      default: null,
    },

    height: {
      type: Number,

      default: null,
    },

    width: {
      type: Number,

      default: null,
    },
  },

  {
    _id: false,
  },
);

/* =========================================================

   VEHICLE REQUIREMENT

   Created by Key Account

\========================================================= */

const vehicleRequirementSchema = new Schema(
  {
    requirementId: {
      type: String,

      required: true,

      trim: true,
    },

    vehicleType: {
      type: String,

      trim: true,

      default: "",
    },

    configuration: {
      type: String,

      trim: true,

      default: "",
    },

    classification: {
      type: String,

      trim: true,

      default: "",
    },

    quantity: {
      type: Number,

      min: 1,

      default: 1,
    },

    setQty: {
      type: Number,
      default: null,
      min: 1,
      validate: {
        validator: function (value) {
          return value == null || (Number.isSafeInteger(value) && value <= this.quantity);
        },
        message: "Set Qty must be a whole number between 1 and NOS.",
      },
    },

    weight: {
      type: Number,

      min: 0,

      default: 0,
    },

    // Material Type is stored per vehicle for Line Movement and Project Movement. Line Movement also stores its route and placement date.
    materialType: { type: String, trim: true, default: "" },
    origin: { type: String, trim: true, default: "" },
    destination: { type: String, trim: true, default: "" },
    placementDate: { type: Date, default: null },

    approvalAmount: { type: Number, min: 0, default: null },
    // Customer's final agreed price for this vehicle, separate from Management's quote.
    finalAmount: { type: Number, min: 0, default: null },

    dimensions: {
      type: dimensionsSchema,

      default: () => ({}),
    },
  },

  {
    _id: false,
  },
);

/* =========================================================

   ORDER FINALIZATION

   Created by Key Account before Approval Management

   Stores:

   - Quoted Rate

   - Final Rate

   - Commercial Terms & Payment SLAs

   - Delivery Commitments & Transit SLAs

   - Client Confirmation Notes

\========================================================= */

const orderFinalizationSchema = new Schema(
  {
    quotedRate: {
      type: Number,

      min: 0,

      default: null,
    },

    finalRate: {
      type: Number,

      min: 0,

      default: null,
    },

    commercialTerms: {
      type: String,

      trim: true,

      default: "",
    },

    deliveryCommitments: {
      type: String,

      trim: true,

      default: "",
    },

    clientConfirmationNotes: {
      type: String,

      trim: true,

      default: "",
    },

    updatedBy: {
      type: String,

      trim: true,

      default: "",
    },

    updatedAt: {
      type: Date,

      default: null,
    },
  },

  {
    _id: false,
  },
);

/* =========================================================

   PO DOCUMENT

\========================================================= */

const poDocumentSchema = new Schema(
  {
    poDate: { type: Date, default: null },
    poAmount: { type: Number, min: 0, default: null },
    gstPercentage: { type: Number, min: 0, max: 100, default: 0 },
    netAmount: { type: Number, min: 0, default: null },
    poType: { type: String, default: "Original PO" },
    poNumber: { type: String, trim: true, default: "" },

    poValidityPeriod: { type: Date, default: null },

    billingGstin: {
      type: String,

      trim: true,

      uppercase: true,

      default: "",
    },

    status: {
      type: String,

      enum: ["Pending", "Completed"],

      default: "Pending",
    },

    documentName: { type: String, trim: true, default: "" },

    fileName: { type: String, trim: true, default: "" },

    mimeType: { type: String, trim: true, default: "" },

    fileSize: { type: Number, min: 0, default: 0 },

    fileData: { type: Buffer, select: false, default: null },

    uploadedBy: { type: String, trim: true, default: "" },

    uploadedAt: { type: Date, default: null },
  },

  { _id: false },
);

/* =========================================================

   CRANE REQUIREMENT DOCUMENT

   Used only for Crane movement.

   Existing vehicle / PO flows remain unchanged.

\========================================================= */

const craneDocumentSchema = new Schema(
  {
    documentName: { type: String, trim: true, default: "" },

    fileName: { type: String, trim: true, default: "" },

    mimeType: { type: String, trim: true, default: "" },

    fileSize: { type: Number, min: 0, default: 0 },

    fileData: { type: Buffer, select: false, default: null },

    uploadedBy: { type: String, trim: true, default: "" },

    uploadedAt: { type: Date, default: null },
  },

  { _id: false },
);

/* =========================================================

   CRANE SUPPORTING FILES (multiple per order)

   Each file keeps its own _id for view / download / remove.

\========================================================= */

const craneFileSchema = new Schema({
  documentName: { type: String, trim: true, default: "" },
  fileName: { type: String, trim: true, default: "" },
  mimeType: { type: String, trim: true, default: "" },
  fileSize: { type: Number, min: 0, default: 0 },
  fileData: { type: Buffer, select: false, default: null },
  uploadedBy: { type: String, trim: true, default: "" },
  uploadedAt: { type: Date, default: Date.now },
});

/* =========================================================

   ORDER APPROVAL

   First Approval Management stage

   Key Account

        ↓

   Approval Management

        ↓

   Traffic

\========================================================= */

const orderApprovalSchema = new Schema(
  {
    status: {
      type: String,

      enum: ["Pending", "Approved", "Rejected"],

      default: "Pending",
    },

    /*

      Set when Key Account clicks

      Request for Approval.

    */

    requestedAt: {
      type: Date,

      default: null,
    },

    approvedBy: {
      type: String,

      trim: true,

      default: "",
    },

    approvedAt: {
      type: Date,

      default: null,
    },

    remarks: {
      type: String,

      trim: true,

      default: "",
    },

    rejectionReason: {
      type: String,

      trim: true,

      default: "",
    },
  },

  {
    _id: false,
  },
);

/* =========================================================

   TRAFFIC QUOTATION

   Created by Traffic only after order approval

\========================================================= */

const trafficQuotationSchema = new Schema(
  {
    quotationId: {
      type: String,

      required: true,

      trim: true,
    },

    requirementId: {
      type: String,

      required: true,

      trim: true,
    },

    transporter: {
      type: String,

      required: true,

      trim: true,
    },

    quantity: {
      type: Schema.Types.Mixed,
      required: true,
      default: 1,
      validate: {
        validator: function (value) {
          if (value === "Multiple") {
            return (
              String(this.ownerDocument()?.movementType || "")
                .trim()
                .toLowerCase() === "crane"
            );
          }
          return (
            typeof value === "number" && Number.isInteger(value) && value >= 1
          );
        },
        message:
          'Quantity must be a positive integer; Crane quotations may use "Multiple".',
      },
    },

    allocatedBy: {
      type: String,

      trim: true,

      default: "",
    },

    amount: {
      type: Number,

      required: true,

      min: 0,
    },

    quotedBy: {
      type: String,

      trim: true,

      default: "",
    },

    quotedAt: {
      type: Date,

      default: Date.now,
    },

    remarks: {
      type: String,

      trim: true,

      default: "",
    },
  },

  {
    _id: false,
  },
);

/* =========================================================

   VEHICLE / QUOTATION CONFIRMATION

   Second Approval Management stage

   Traffic

       ↓

   Approval Management

       ↓

   Tracking Input

\========================================================= */

/* =========================================================

   TRANSPORT REPLACEMENT REQUEST

   Traffic requests a transporter change only after a

   transporter quotation has already been approved.

   Pending  -> existing approved transporter remains current.

   Approved -> proposed transporter becomes current.

   Rejected -> existing approved transporter remains current.

\========================================================= */

const transportReplacementRequestSchema = new Schema(
  {
    currentQuantity: { type: Number, default: null },
    remainingQuantity: { type: Number, default: null },
    selectedAllocationIds: { type: [String], default: [] },
    selectedVehicleNumbers: { type: [String], default: [] },
    requestId: {
      type: String,

      required: true,

      trim: true,
    },

    requirementId: {
      type: String,

      required: true,

      trim: true,
    },

    currentConfirmationId: {
      type: String,

      required: true,

      trim: true,
    },

    currentQuotationId: {
      type: String,

      required: true,

      trim: true,
    },

    currentTransporter: {
      type: String,

      trim: true,

      default: "",
    },

    currentAmount: {
      type: Number,

      min: 0,

      default: 0,
    },

    proposedTransporter: {
      type: String,

      required: true,

      trim: true,
    },

    proposedAmount: {
      type: Number,

      required: true,

      min: 0,
    },

    quantity: {
      type: Number,

      min: 1,

      default: 1,
    },

    reason: {
      type: String,

      required: true,

      trim: true,
    },

    remarks: {
      type: String,

      trim: true,

      default: "",
    },

    requestedBy: {
      type: String,

      trim: true,

      default: "",
    },

    requestedAt: {
      type: Date,

      default: Date.now,
    },

    status: {
      type: String,

      enum: ["Pending", "Approved", "Rejected"],

      default: "Pending",
    },

    reviewedBy: {
      type: String,

      trim: true,

      default: "",
    },

    reviewedAt: {
      type: Date,

      default: null,
    },

    reviewRemarks: {
      type: String,

      trim: true,

      default: "",
    },

    replacementQuotationId: {
      type: String,

      trim: true,

      default: "",
    },

    replacementConfirmationId: {
      type: String,

      trim: true,

      default: "",
    },
  },

  {
    _id: false,
  },
);

const vehicleConfirmationSchema = new Schema(
  {
    confirmationId: {
      type: String,

      required: true,

      trim: true,
    },

    requirementId: {
      type: String,

      required: true,

      trim: true,
    },

    quotationId: {
      type: String,

      required: true,

      trim: true,
    },

    status: {
      type: String,

      enum: ["Pending", "Approved", "Rejected", "Replaced"],

      default: "Pending",
    },

    confirmedBy: {
      type: String,

      trim: true,

      default: "",
    },

    confirmedAt: {
      type: Date,

      default: null,
    },

    remarks: {
      type: String,

      trim: true,

      default: "",
    },

    rejectionReason: {
      type: String,

      trim: true,

      default: "",
    },
  },

  {
    _id: false,
  },
);

/* =========================================================

   DRIVER

\========================================================= */

const driverSchema = new Schema(
  {
    name: {
      type: String,

      trim: true,

      default: "",
    },

    contactNumber: {
      type: String,

      trim: true,

      default: "",
    },
  },

  {
    _id: false,
  },
);

/* =========================================================

   ESCORT

\========================================================= */

const escortSchema = new Schema(
  {
    vehicleNumber: {
      type: String,

      trim: true,

      uppercase: true,

      default: "",
    },

    name: {
      type: String,

      trim: true,

      default: "",
    },

    contactNumber: {
      type: String,

      trim: true,

      default: "",
    },
  },

  {
    _id: false,
  },
);

/* =========================================================

   SUPERVISOR

\========================================================= */

const supervisorSchema = new Schema(
  {
    name: {
      type: String,

      trim: true,

      default: "",
    },

    contactNumber: {
      type: String,

      trim: true,

      default: "",
    },
  },

  {
    _id: false,
  },
);

/* =========================================================

   LOADING DETAILS

\========================================================= */

const loadingSchema = new Schema(
  {
    status: {
      type: String,

      trim: true,

      default: "Pending",
    },

    pointInDate: {
      type: Date,

      default: null,
    },

    loadingDate: {
      type: Date,

      default: null,
    },

    pointOutDate: {
      type: Date,

      default: null,
    },

    haltingDays: {
      type: Number,

      min: 0,

      default: 0,
    },

    remarks: {
      type: String,

      trim: true,

      default: "",
    },
  },

  {
    _id: false,
  },
);

/* =========================================================

   UNLOADING DETAILS

\========================================================= */

const unloadingSchema = new Schema(
  {
    status: {
      type: String,

      trim: true,

      default: "Pending",
    },

    pointInDate: {
      type: Date,

      default: null,
    },

    unloadingDate: {
      type: Date,

      default: null,
    },

    pointOutDate: {
      type: Date,

      default: null,
    },

    haltingDays: {
      type: Number,

      min: 0,

      default: 0,
    },

    remarks: {
      type: String,

      trim: true,

      default: "",
    },
  },

  {
    _id: false,
  },
);

/* =========================================================

   LR / POD DOCUMENT

   Stored per allocated vehicle

\========================================================= */

const movementDocumentSchema = new Schema(
  {
    number: {
      type: String,

      trim: true,

      default: "",
    },

    date: {
      type: Date,

      default: null,
    },

    validUpto: {
      type: Date,

      default: null,
    },

    remarks: {
      type: String,

      trim: true,

      default: "",
    },

    status: {
      type: String,

      trim: true,

      default: "Pending",
    },

    documentName: {
      type: String,

      trim: true,

      default: "",
    },

    fileName: {
      type: String,

      trim: true,

      default: "",
    },

    mimeType: {
      type: String,

      trim: true,

      default: "",
    },

    fileSize: {
      type: Number,

      min: 0,

      default: 0,
    },

    fileData: { type: Buffer, select: false, default: null },

    uploadedBy: {
      type: String,

      trim: true,

      default: "",
    },

    uploadedAt: {
      type: Date,

      default: null,
    },
  },

  {
    _id: false,
  },
);

/* =========================================================

   DAILY TRACKING

\========================================================= */

const dailyTrackingSchema = new Schema(
  {
    trackingId: {
      type: String,

      required: true,

      trim: true,
    },

    date: {
      type: Date,

      default: Date.now,
    },

    day: {
      type: Number,

      min: 0,

      default: 0,
    },

    yesterdayKm: {
      type: Number,

      min: 0,

      default: 0,
    },

    todayKm: {
      type: Number,

      min: 0,

      default: 0,
    },

    runningKm: {
      type: Number,

      min: 0,

      default: 0,
    },

    yesterdayLocation: {
      type: String,

      trim: true,

      default: "",
    },

    currentLocation: {
      type: String,

      trim: true,

      default: "",
    },

    // Actual material loaded on this vehicle for this daily movement.
    // Independent of the parent order's materialType.
    loadedMaterial: {
      type: String,
      trim: true,
      default: "",
    },
    // Actual load for this day's movement, independent of vehicle capacity.
    loadedWeightTons: { type: Number, min: 0, default: null },

    latitude: {
      type: Number,

      default: null,
    },

    longitude: {
      type: Number,

      default: null,
    },

    speed: {
      type: Number,

      min: 0,

      default: 0,
    },

    status: {
      type: String,

      trim: true,

      default: "Idle",
    },

    remarks: {
      type: String,

      trim: true,

      default: "",
    },

    updatedBy: {
      type: String,

      trim: true,

      default: "",
    },

    updatedAt: {
      type: Date,

      default: Date.now,
    },
  },

  {
    _id: false,
  },
);

/* =========================================================

   ACTUAL ALLOCATED VEHICLE

   Created from Traffic after quotation approval or from Tracking Input

   IMPORTANT:

   transporter and amount are NOT duplicated here.

   They are resolved through:

   allocation

       ↓

   confirmationId

       ↓

   quotationId

       ↓

   trafficQuotations

\========================================================= */

/* =========================================================

   VEHICLE REPLACEMENT HISTORY

   Used by both Traffic and Tracking.

\========================================================= */

const vehicleReplacementSchema = new Schema(
  {
    oldAllocationId: { type: String, default: "" },
    newAllocationId: { type: String, default: "" },
    replacementId: {
      type: String,

      required: true,

      trim: true,
    },

    replacementSource: {
      type: String,

      enum: ["Traffic", "Tracking"],

      required: true,
    },

    oldVehicleNumber: {
      type: String,

      required: true,

      trim: true,

      uppercase: true,
    },

    newVehicleNumber: {
      type: String,

      required: true,

      trim: true,

      uppercase: true,
    },

    oldDriver: {
      type: driverSchema,

      default: () => ({}),
    },

    newDriver: {
      type: driverSchema,

      default: () => ({}),
    },

    reason: {
      type: String,

      trim: true,

      default: "",
    },

    remarks: {
      type: String,

      trim: true,

      default: "",
    },

    replacedBy: {
      type: String,

      trim: true,

      default: "",
    },

    replacedAt: {
      type: Date,

      default: Date.now,
    },
  },

  {
    _id: false,
  },
);

const craneJourneySchema = new Schema(
  {
    journeyId: { type: String, required: true },
    date: { type: String, required: true },
    origin: { type: String, required: true, trim: true },
    destination: { type: String, required: true, trim: true },
    currentLocation: { type: String, trim: true, default: "" },
    // Each journey can carry different goods, even on the same vehicle.
    loadedMaterial: { type: String, trim: true, default: "" },
    // Actual weight loaded on this journey; separate from vehicle capacity.
    loadedWeightTons: { type: Number, min: 0, default: null },
    // TG number belongs to this specific Crane journey, not the parent order.
    tgNo: { type: String, trim: true, default: "" },
    startKm: { type: Number, min: 0, default: null },
    endKm: { type: Number, min: 0, default: null },
    status: {
      type: String,
      enum: [
        "Planned",
        "Loading",
        "In Transit",
        "Unloading",
        "Completed",
        "Idle",
        "Moving",
        "Stopped",
        "Breakdown",
        "Reached",
      ],
      default: "Planned",
    },
    loading: { type: Schema.Types.Mixed, default: () => ({}) },
    unloading: { type: Schema.Types.Mixed, default: () => ({}) },
    lr: { type: movementDocumentSchema, default: () => ({}) },
    ewayBill: { type: movementDocumentSchema, default: () => ({}) },
    pod: { type: movementDocumentSchema, default: () => ({}) },
    remarks: { type: String, default: "" },
    updatedBy: { type: String, required: true, trim: true },
    createdAt: { type: Date, default: Date.now },
    updatedAt: { type: Date, default: Date.now },
    revision: { type: Number, default: 1 },
    history: { type: [Schema.Types.Mixed], default: [] },
  },
  { _id: false },
);

const allocatedVehicleSchema = new Schema(
  {
    allocatedAt: { type: Date, default: null },
    allocatedBy: { type: String, default: "" },
    allocatedByManual: { type: String, trim: true, default: "" },
    lastUpdatedBy: { type: String, trim: true, default: "" },
    lastUpdatedAt: { type: Date, default: null },
    previousAllocationId: { type: String, default: "" },
    rootAllocationId: { type: String, default: "" },
    replacedByAllocationId: { type: String, default: "" },
    originTransportReplacementRequestId: { type: String, default: "" },
    replacedAt: { type: Date, default: null },
    replacedBy: { type: String, default: "" },
    replacementReason: { type: String, default: "" },
    transportReplacementRequestId: { type: String, default: "" },
    transportReplacedAt: { type: Date, default: null },
    transportReplacedBy: { type: String, default: "" },
    craneTrips: { type: [craneJourneySchema], default: [] },
    // Latest loaded material for a normal allocated vehicle.
    // Crane journeys store their own loadedMaterial separately.
    loadedMaterial: { type: String, trim: true, default: "" },
    allocationId: {
      type: String,

      required: true,

      trim: true,
    },

    requirementId: {
      type: String,

      required: true,

      trim: true,
    },

    confirmationId: {
      type: String,

      required: true,

      trim: true,
    },

    quotationId: {
      type: String,

      required: true,

      trim: true,
    },

    vehicleNumber: {
      type: String,

      required: true,

      trim: true,

      uppercase: true,
    },

    vehicleType: { type: String, trim: true, default: "" },
    lsp: { type: String, trim: true, default: "" },
    cargo: { type: String, trim: true, default: "" },
    capacity: { type: Number, min: 0, default: null },
    weight: { type: Number, min: 0, default: null },
    dimensions: { type: dimensionsSchema, default: () => ({}) },

    allocatedSource: {
      type: String,

      enum: ["Traffic", "Tracking"],

      default: "Tracking",
    },

    vehicleStatus: {
      type: String,

      enum: ["Active", "Replaced"],

      default: "Active",
    },

    replacementCount: {
      type: Number,

      min: 0,

      default: 0,
    },

    replacementHistory: {
      type: [vehicleReplacementSchema],

      default: [],
    },

    driver: {
      type: driverSchema,

      default: () => ({}),
    },

    escort: {
      type: escortSchema,

      default: () => ({}),
    },

    supervisor: {
      type: supervisorSchema,

      default: () => ({}),
    },

    loading: {
      type: loadingSchema,

      default: () => ({}),
    },

    unloading: {
      type: unloadingSchema,

      default: () => ({}),
    },

    lr: {
      type: movementDocumentSchema,

      default: () => ({}),
    },

    pod: {
      type: movementDocumentSchema,

      default: () => ({}),
    },

    ewayBill: {
      type: movementDocumentSchema,

      default: () => ({}),
    },

    dailyTracking: {
      type: [dailyTrackingSchema],

      default: [],
    },
  },

  {
    _id: false,
  },
);

/* =========================================================

   MAIN TRIP ORDER SCHEMA

\========================================================= */

/* =========================================================

   ORDER PLACED

   KEY ACCOUNT -> TRACKING

\========================================================= */

const orderPlacedSchema = new Schema(
  {
    status: {
      type: String,

      enum: ["Pending", "Completed"],

      default: "Pending",
    },

    placedBy: {
      type: String,

      trim: true,

      default: "",
    },

    placedAt: {
      type: Date,

      default: null,
    },
  },

  {
    _id: false,
  },
);

const lifecycleChangeSchema = new Schema(
  {
    section: { type: String, required: true },

    field: { type: String, required: true },

    oldValue: { type: String, default: "" },

    newValue: { type: String, default: "" },

    updatedBy: { type: String, required: true, trim: true },

    updatedAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const amountChangeSchema = new Schema(
  {
    field: { type: String, required: true },

    fieldLabel: { type: String, required: true },

    oldAmount: { type: Number, required: true },

    newAmount: { type: Number, required: true },

    changedBy: { type: String, default: "Unknown" },

    source: { type: String, default: "" },

    changedAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const invoiceFileSchema = new Schema(
  {
    fileName: { type: String, default: "" },
    mimeType: { type: String, default: "" },
    fileSize: { type: Number, default: 0 },
    fileData: { type: Buffer, select: false, default: null },
  },
  { _id: false },
);
const invoicePaymentSchema = new Schema(
  {
    // Intercarting orders can have several independent invoices, each with
    // its own balance and payment history. The legacy fields below remain for
    // existing non-Intercarting orders and older records.
    invoices: {
      type: [
        new Schema({
          invoiceNumber: {
            type: String,
            trim: true,
            maxlength: 100,
            default: "",
          },
          invoiceDate: { type: String, default: "" },
          remarks: { type: String, trim: true, maxlength: 2000, default: "" },
          invoiceAmount: { type: Number, min: 0, default: null },
          gstPercentage: { type: Number, min: 0, max: 100, default: 0 },
          gstAmount: { type: Number, min: 0, default: 0 },
          totalAmount: { type: Number, min: 0, default: null },
          payments: {
            type: [
              new Schema({
                amount: { type: Number, required: true, min: 0.01 },
                paymentDate: { type: String, required: true },
                remarks: {
                  type: String,
                  trim: true,
                  maxlength: 2000,
                  default: "",
                },
                receivedBy: { type: String, default: "" },
                createdAt: { type: Date, default: Date.now },
              }),
            ],
            default: [],
          },
          totalReceived: { type: Number, min: 0, default: 0 },
          remainingBalance: { type: Number, min: 0, default: null },
          paymentStatus: {
            type: String,
            enum: ["Pending", "Partially Paid", "Fully Paid"],
            default: "Pending",
          },
          invoiceDocument: { type: invoiceFileSchema, default: () => ({}) },
          updatedBy: { type: String, default: "" },
          updatedAt: { type: Date, default: null },
        }),
      ],
      default: [],
    },
    payments: {
      type: [
        new Schema({
          amount: { type: Number, required: true, min: 0.01 },
          paymentDate: { type: String, required: true },
          remarks: { type: String, trim: true, maxlength: 2000, default: "" },
          receivedBy: { type: String, default: "" },
          createdAt: { type: Date, default: Date.now },
        }),
      ],
      default: [],
    },
    proFormaInvoiceNumber: {
      type: String,
      trim: true,
      maxlength: 100,
      default: "",
    },
    invoiceNumber: { type: String, trim: true, maxlength: 100, default: "" },
    invoiceDate: { type: String, default: "" },
    // Values entered in Invoice & Payment. Totals are calculated server-side.
    invoiceAmount: { type: Number, min: 0, default: null },
    gstPercentage: { type: Number, min: 0, max: 100, default: 0 },
    gstAmount: { type: Number, min: 0, default: 0 },
    totalAmount: { type: Number, min: 0, default: null },
    totalReceived: { type: Number, min: 0, default: 0 },
    remainingBalance: { type: Number, min: 0, default: null },
    paymentStatus: {
      type: String,
      enum: ["Pending", "Partially Paid", "Fully Paid"],
      default: "Pending",
    },
    proFormaDocument: { type: invoiceFileSchema, default: () => ({}) },
    invoiceDocument: { type: invoiceFileSchema, default: () => ({}) },
    receivedAmount: { type: Number, min: 0, default: null },
    paymentDate: { type: String, default: "" },
    paymentRemarks: { type: String, trim: true, maxlength: 2000, default: "" },
    updatedBy: { type: String, default: "" },
    updatedAt: { type: Date, default: null },
  },
  { _id: false },
);

const projectVendorQuotationSchema = new Schema(
  {
    allocatedBy: { type: String, trim: true, default: "" },
    quotationId: { type: String, required: true, trim: true },
    vendorName: { type: String, required: true, trim: true },
    vendorAmount: { type: Number, required: true, min: 0 },
    trafficRemarks: { type: String, trim: true, default: "" },
    quotedBy: { type: String, trim: true, default: "" },
    quotedAt: { type: Date, default: Date.now },
    status: {
      type: String,
      enum: ["Pending", "Approved", "Not Selected", "Rejected"],
      default: "Pending",
    },
    managementRemarks: { type: String, trim: true, default: "" },
    managementConfirmedBy: { type: String, trim: true, default: "" },
    managementConfirmedAt: { type: Date, default: null },
  },
  { _id: false },
);

const projectVehicleAllocationRequestSchema = new Schema(
  {
    setNumber: { type: Number, default: null, min: 1, validate: { validator: v => v == null || Number.isSafeInteger(v) } },
    setId: { type: String, trim: true, default: "" },
    batchId: { type: String, trim: true, default: "" },
    requestId: { type: String, required: true, trim: true },
    requirementId: { type: String, required: true, trim: true },
    quotationId: { type: String, trim: true, default: "" },
    confirmationId: { type: String, trim: true, default: "" },
    requestedQuantity: { type: Number, required: true, min: 1 },
    // Individual Project Movement vehicle placement details.
    totalKm: { type: Number, min: 0, default: null },
    origin: { type: String, trim: true, default: "" },
    destination: { type: String, trim: true, default: "" },
    placementDate: { type: String, trim: true, default: "" },
    customerRequiredDate: { type: String, required: true, trim: true },
    customerRequiredTime: {
      type: String,
      trim: true,
      default: "",
    },
    requestedBy: { type: String, default: "Key Account" },
    requestedAt: { type: Date, default: Date.now },
    status: {
      type: String,
      enum: ["Pending Traffic", "Pending Management", "Approved", "Rejected"],
      default: "Pending Traffic",
    },
    vendorQuotations: { type: [projectVendorQuotationSchema], default: [] },
    rejectedQuotationHistory: { type: [Schema.Types.Mixed], default: [] },
    selectedVendorQuotationId: { type: String, trim: true, default: "" },
    // Legacy summary fields retained for existing records and older clients.
    vendorName: { type: String, trim: true, default: "" },
    vendorAmount: { type: Number, min: 0, default: null },
    trafficRemarks: { type: String, trim: true, default: "" },
    quotedBy: { type: String, trim: true, default: "" },
    quotedAt: { type: Date, default: null },
    managementConfirmedBy: { type: String, trim: true, default: "" },
    managementConfirmedAt: { type: Date, default: null },
    managementRemarks: { type: String, trim: true, default: "" },
    rejectionReason: { type: String, trim: true, default: "" },
  },
  { _id: true },
);

// One set quantity per submitted material requirement, not per vehicle.
const projectSetRequestSchema = new Schema(
  {
    batchId: { type: String, required: true, trim: true },
    requirementId: { type: String, required: true, trim: true },
    materialType: { type: String, trim: true, default: "" },
    requestedQuantity: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
    setQty: { type: Number, required: true, min: 0, validate: Number.isSafeInteger },
    requestIds: { type: [String], default: [] },
    requestedAt: { type: Date, default: Date.now },
  },
  { _id: true },
);

const tripOrderSchema = new Schema(
  {
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: function () { return this.createdByModel || "KeyAccountUser"; },
      index: true,
      immutable: true,
    },

    // Additive discriminator for NEW orders; historical ownership is untouched.
    createdByModel: { type: String, enum: ["KeyAccountUser", "Employee"], immutable: true },
    createdByAdminUsername: { type: String, trim: true, immutable: true },
    createdByEmployeeCode: { type: String, immutable: true },
    createdByEmployeeName: { type: String, immutable: true },
    lifecycleChangeHistory: { type: [lifecycleChangeSchema], default: [] },

    amountChangeHistory: { type: [amountChangeSchema], default: [] },

    /* =====================================================

       BUSINESS ID

    ===================================================== */

    tripId: {
      type: String,

      required: true,

      unique: true,

      index: true,

      trim: true,

      uppercase: true,
    },

    /* =====================================================

       KEY ACCOUNT DETAILS

    ===================================================== */

    movementType: {
      type: String,

      trim: true,

      default: "",
    },

    customer: {
      type: String,

      required: true,

      trim: true,
    },

    contactPerson: {
      type: String,

      trim: true,

      default: "",
    },

    contactNumber: {
      type: String,

      trim: true,

      default: "",
    },

    email: {
      type: String,

      trim: true,

      lowercase: true,

      default: "",
    },

    assignedKam: {
      type: String,

      trim: true,

      default: "",
    },

    /* =====================================================

       DATES

    ===================================================== */

    enquiryDate: {
      type: Date,

      default: null,
    },

    placementDate: {
      type: Date,

      default: null,
    },

    /* =====================================================

       ROUTE

    ===================================================== */

    origin: {
      type: String,

      trim: true,

      default: "",
    },

    destination: {
      type: String,

      trim: true,

      default: "",
    },

    distance: {
      type: Number,

      min: 0,

      default: 0,
    },

    /* =====================================================

       TOTAL VEHICLES

       Manually entered during Trip Creation

    ===================================================== */

    totalVehicles: {
      type: Number,

      min: 0,

      default: 0,
    },

    routeLocations: {
      type: [String],

      default: [],
    },

    /* =====================================================

       MATERIAL

    ===================================================== */

    materialType: {
      type: String,

      trim: true,

      default: "",
    },

    // Requested Crane load weight, captured before Tracking allocates a vehicle.
    weight: {
      type: Number,

      min: 0,

      default: null,
    },

    remark: {
      type: String,

      trim: true,

      default: "",
    },

    /* =====================================================

       ADDITIONAL ORDER DETAILS

    ===================================================== */

    siteLocation: {
      type: String,

      trim: true,

      default: "",
    },

    period: {
      type: String,

      trim: true,

      default: "",
    },

    dieselScope: {
      type: String,

      trim: true,

      default: "",
    },

    /* =====================================================

       GENERAL WORKFLOW STATUS

    ===================================================== */

    status: {
      type: String,

      trim: true,

      default: "Pending",
    },

    stage: {
      type: String,

      trim: true,

      default: "Order Approval",
    },

    /* =====================================================

       VEHICLE REQUIREMENTS

       Created by Key Account

    ===================================================== */

    vehicleRequirements: {
      type: [vehicleRequirementSchema],

      default: [],
    },

    enquiryApproval: {
      status: { type: String, enum: ["Pending", "Sent"], default: "Pending" },
      totalAmount: { type: Number, default: 0, min: 0 },
      updatedBy: { type: String, trim: true, default: "" },
      updatedAt: { type: Date, default: null },
    },

    /* =====================================================

       ORDER FINALIZATION

       Created by Key Account

       Saved from Lifecyclemodal:

       - quotedRate

       - finalRate

       - commercialTerms

       - deliveryCommitments

       - clientConfirmationNotes

    ===================================================== */

    /* =====================================================

       CRANE REQUIREMENT DOCUMENT

       Stored only for Crane movement.

    ===================================================== */

    craneDocument: {
      type: craneDocumentSchema,

      default: () => ({}),
    },

    // Multiple Crane supporting files (view / download per file).
    craneDocuments: { type: [craneFileSchema], default: [] },

    originPincode: { type: String, trim: true, default: "" },

    destinationPincode: { type: String, trim: true, default: "" },

    orderFinalization: {
      type: orderFinalizationSchema,

      default: () => ({}),
    },

    invoicePayment: { type: invoicePaymentSchema, default: () => ({}) },

    additionalPoDocuments: { type: [new Schema({ ...poDocumentSchema.obj })], default: [] },
    poDocument: {
      type: poDocumentSchema,

      default: () => ({}),
    },

    /* =====================================================

       ORDER PLACED

       Final Key Account verification before Tracking

    ===================================================== */

    orderPlaced: {
      type: orderPlacedSchema,

      default: () => ({}),
    },

    /* =====================================================

       FIRST APPROVAL

       Approval Management confirms order

    ===================================================== */

    orderApproval: {
      type: orderApprovalSchema,

      default: () => ({}),
    },

    /* =====================================================

       TRAFFIC QUOTATIONS

       Available after order approval

    ===================================================== */

    trafficQuotations: {
      type: [trafficQuotationSchema],

      default: [],
    },

    projectSetRequests: { type: [projectSetRequestSchema], default: [] },

    projectVehicleAllocationRequests: {
      type: [projectVehicleAllocationRequestSchema],
      default: [],
    },

    /* =====================================================

       SECOND APPROVAL

       Approval Management confirms quotation

    ===================================================== */

    vehicleConfirmations: {
      type: [vehicleConfirmationSchema],

      default: [],
    },

    /* =====================================================

       ACTUAL VEHICLES

       Created from Traffic / Tracking Input

    ===================================================== */

    /* =====================================================

       TRANSPORT REPLACEMENT APPROVAL

    ===================================================== */

    transportReplacementRequests: {
      type: [transportReplacementRequestSchema],

      default: [],
    },

    allocatedVehicles: {
      type: [allocatedVehicleSchema],

      default: [],
    },
  },

  {
    timestamps: true,
  },
);

/* =========================================================

   INDEXES

\========================================================= */

tripOrderSchema.index({
  customer: 1,
});

tripOrderSchema.index({
  status: 1,
});

tripOrderSchema.index({
  stage: 1,
});

tripOrderSchema.index({
  placementDate: 1,
});

tripOrderSchema.index({
  "orderApproval.status": 1,
});

tripOrderSchema.index({
  "vehicleRequirements.requirementId": 1,
});

tripOrderSchema.index({
  "trafficQuotations.quotationId": 1,
});

tripOrderSchema.index({
  "trafficQuotations.requirementId": 1,
});

tripOrderSchema.index({
  "vehicleConfirmations.confirmationId": 1,
});

tripOrderSchema.index({
  "vehicleConfirmations.requirementId": 1,
});

tripOrderSchema.index({
  "allocatedVehicles.allocationId": 1,
});

tripOrderSchema.index({
  "allocatedVehicles.vehicleNumber": 1,
});

/* =========================================================

   MODEL

\========================================================= */

module.exports =
  mongoose.models.TripOrder ||
  mongoose.model(
    "TripOrder",

    tripOrderSchema,
  );
