"use strict";
const mongoose = require("mongoose");
const schema = new mongoose.Schema({
  entryId: { type: mongoose.Schema.Types.ObjectId, required: true },
  month: { type: String, required: true },
  sourceVehicleId: { type: mongoose.Schema.Types.ObjectId, required: true },
  vehicleNumber: String,
  documentType: { type: String, required: true },
  originalName: { type: String, required: true },
  fileReference: { type: String, required: true, select: false },
  mimeType: { type: String, required: true },
  size: { type: Number, required: true },
  checksum: { type: String, required: true, select: false },
  uploadId: { type: String, required: true },
  uploadedBy: { type: String, required: true },
  removedAt: { type: Date, default: null },
  removedBy: String,
}, { collection: "icaccountdocuments", timestamps: true, autoCreate: false, autoIndex: false });
schema.index({ entryId: 1, uploadId: 1 }, { unique: true });
module.exports = mongoose.models.ICAccountDocument || mongoose.model("ICAccountDocument", schema);
