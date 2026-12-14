const mongoose = require("mongoose");

const amount = {
  type: Number,
  min: 0,
  default: 0,
  validate: Number.isFinite,
};

const schema = new mongoose.Schema(
  {
    month: { type: String, required: true },

    sourceVehicleId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
    },

    vehicleNumber: String,
    vehicleType: String,

    vendorName: {
      type: String,
      required: true,
    },

    workedFrom: {
      type: String,
      default: null,
    },

    workedTo: {
      type: String,
      default: null,
    },

    customerName: String,
    siteName: String,
    period: String,
    vehicleInDate: String,
    vehicleOutDate: String,

    hireAmount: {
      ...amount,
      required: true,
    },

    billingMonthBasis: String, billingStartDay: Number, billingEndDay: Number, billingFrom: String, billingTo: String, billingDays: Number,
    dieselScope: String, diesel: amount, induction: amount,
    daysOnHire: { ...amount, validate: Number.isInteger },
    breakdownDays: Number, breakdownAmount: Number, revised: Number, gross: Number,
    gstAmount: Number, tdsAmount: Number, netPayable: Number, pending: Boolean,

    // Allow blank working days during vehicle import
    workingDays: {
      type: Number,
      min: 0,
      default: null,
      validate: {
        validator: function (value) {
          return value === null || (Number.isInteger(value) && value >= 0 && value <= this.daysOnHire);
        },
        message: "Working days must be a whole number between 0 and Days on Hire, or blank.",
      },
    },

    additional: amount,
    hamali: amount,
    debit: amount,
    recoveries: amount,
    penalties: amount,
    other: amount,

    gst: {
      ...amount,
      max: 100,
    },

    tds: {
      ...amount,
      max: 100,
    },

    additionalTaxable: {
      type: Boolean,
      default: true,
    },

    remarks: {
      type: String,
      default: "",
    },
  },
  {
    timestamps: true,
    collection: "icaccountentries",
  },
);

schema.index({ month: 1, sourceVehicleId: 1 }, { unique: true });

module.exports =
  mongoose.models.ICAccountEntry || mongoose.model("ICAccountEntry", schema);
