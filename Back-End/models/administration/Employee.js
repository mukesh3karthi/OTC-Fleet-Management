"use strict";
const mongoose = require("mongoose");

const optionalText = (maxLength = 200) => ({ type: String, trim: true, maxlength: maxLength, default: null });
const optionalDate = { type: String, default: null, validate: value => value == null || (/^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value) };
const employeeSchema = new mongoose.Schema({
  employeeCode: { type: String, required: true, trim: true, uppercase: true, maxlength: 40, match: /^(OTL-RSV|OTC-RS)[A-Z0-9-]+$/ },
  employeeName: { type: String, required: true, trim: true, maxlength: 160 },
  designation: optionalText(120),
  department: optionalText(),
  officialEmail: { ...optionalText(254), lowercase: true, validate: value => value == null || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) },
  dateOfJoining: optionalDate, confirmationDate: optionalDate,
  ...Object.fromEntries(["branchOffice", "siteLocation", "employmentType", "reportingManager", "employmentStatus", "workLocation", "highestQualification", "previousCompany", "previousDesignation"].map(field => [field, optionalText()])),
  totalExperience: { type: Number, min: 0, max: 80, default: null },
  remarks: optionalText(2000),
  // Identity is shared with future HR screens; no operational access is assigned here.
  assignedRole: { type: String, default: null },
}, { collection: "employees", timestamps: true, optimisticConcurrency: true });
employeeSchema.index({ employeeCode: 1 }, { unique: true, collation: { locale: "en", strength: 2 } });

const credentialSchema = new mongoose.Schema({
  employeeId: { type: mongoose.Schema.Types.ObjectId, ref: "Employee", required: true },
  passwordHash: { type: String, select: false, default: null },
  generatedAt: { type: Date, default: null },
  mustChangePassword: { type: Boolean, default: true },
  accountStatus: { type: String, enum: ["Active", "Inactive"], default: "Inactive" },
  generationVersion: { type: Number, default: 0 },
}, { collection: "employeecredentials", timestamps: true });
credentialSchema.index({ employeeId: 1 }, { unique: true });

const auditSchema = new mongoose.Schema({
  employeeId: { type: mongoose.Schema.Types.ObjectId, ref: "Employee", required: true },
  actor: { type: String, required: true },
  action: { type: String, enum: ["Created", "Imported", "Updated", "DocumentUploaded", "CredentialsGenerated", "PasswordReset", "Activated", "Deactivated"], required: true },
  fields: { type: [String], default: [] },
}, { collection: "employeeaudits", timestamps: { createdAt: true, updatedAt: false } });
auditSchema.index({ employeeId: 1, createdAt: -1 });

const Employee = mongoose.models.Employee || mongoose.model("Employee", employeeSchema);
const EmployeeCredential = mongoose.models.EmployeeCredential || mongoose.model("EmployeeCredential", credentialSchema);
const EmployeeAudit = mongoose.models.EmployeeAudit || mongoose.model("EmployeeAudit", auditSchema);
const employeeHrProfileSchema = new mongoose.Schema({
  employeeId: { type: mongoose.Schema.Types.ObjectId, ref: "Employee", required: true },
  iv: { type: String, required: true },
  authTag: { type: String, required: true },
  ciphertext: { type: String, required: true },
  updatedBy: { type: String, required: true },
}, { collection: "employeehrprofiles", timestamps: true, autoCreate: false, autoIndex: false });
employeeHrProfileSchema.index({ employeeId: 1 }, { unique: true });

const employeeDocumentSchema = new mongoose.Schema({
  employeeId: { type: mongoose.Schema.Types.ObjectId, ref: "Employee", required: true },
  metadataIv: { type: String, required: true },
  metadataTag: { type: String, required: true },
  encryptedMetadata: { type: String, required: true },
  iv: { type: String, required: true },
  authTag: { type: String, required: true },
  fileData: { type: Buffer, required: true, select: false },
  uploadedBy: { type: String, required: true },
}, { collection: "employeedocuments", timestamps: { createdAt: true, updatedAt: false }, autoCreate: false, autoIndex: false });
employeeDocumentSchema.index({ employeeId: 1, createdAt: -1 });

const EmployeeHrProfile = mongoose.models.EmployeeHrProfile || mongoose.model("EmployeeHrProfile", employeeHrProfileSchema);
const EmployeeDocument = mongoose.models.EmployeeDocument || mongoose.model("EmployeeDocument", employeeDocumentSchema);
let ready;
let hrReady;
async function initializeEmployeeStorage() {
  if (!ready) ready = (async () => {
    for (const model of [Employee, EmployeeCredential, EmployeeAudit]) {
      await model.createCollection();
      await model.createIndexes();
    }
  })().catch(error => { ready = null; throw error; });
  return ready;
}
async function initializeEmployeeHrStorage() {
  if (!hrReady) hrReady = (async () => {
    for (const model of [EmployeeHrProfile, EmployeeDocument]) {
      await model.createCollection();
      await model.createIndexes();
    }
  })().catch(error => { hrReady = null; throw error; });
  return hrReady;
}
module.exports = {
  Employee,
  EmployeeCredential,
  EmployeeAudit,
  EmployeeHrProfile,
  EmployeeDocument,
  initializeEmployeeStorage,
  initializeEmployeeHrStorage,
};
