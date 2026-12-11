const mongoose = require("mongoose");
const fields = [
  "vendorName",
  "vendorType",
  "contactPerson",
  "mobile",
  "email",
  "address",
  "city",
  "state",
  "pinCode",
  "gstNumber",
  "panNumber",
  "accountHolder",
  "bankName",
  "accountNumber",
  "ifsc",
  "branch",
  "onboardingDate",
  "remarks",
];
const schema = new mongoose.Schema(
  {
    ...Object.fromEntries(
      fields.map((k) => [
        k,
        {
          type: String,
          trim: true,
          maxlength: k === "remarks" || k === "address" ? 2000 : 200,
          default: "",
        },
      ]),
    ),
    nameKey: { type: String, required: true, unique: true },
    status: { type: String, enum: ["Active", "Inactive"], default: "Active" },
    tdsApplicable: { type: Boolean, default: false },
    documents: {
      type: Map,
      of: new mongoose.Schema(
        { name: String, mime: String, data: Buffer },
        { _id: false },
      ),
      select: false,
    },
  },
  { timestamps: true },
);
schema.path("vendorName").required(true);
module.exports = mongoose.model("Vendor", schema);
