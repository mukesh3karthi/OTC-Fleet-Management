"use strict";
const mongoose = require("mongoose");
// Canonical registry for administration and future module enforcement. Configuration
// alone never authorizes an operational endpoint or grants administrator identity.
const actions = {
  view: "View",
  add: "Add",
  edit: "Edit",
  delete: "Delete",
  approve: "Approve",
  reject: "Reject",
  export: "Export",
  upload: "Upload",
  download: "Download",
  confirmRate: "Confirm Customer Rate",
  discussion: "Customer Discussion",
  assign: "Assign",
  close: "Close",
  release: "Release",
  deactivate: "Activate / Deactivate",
  import: "Import",
  generateCredentials: "Generate Credentials",
  resetPassword: "Reset Password",
  lockMonth: "Lock Month",
  unlockMonth: "Unlock Month",
  editNotes: "Edit Notes",
};
const entry = (key, name, supported, parent = null) => ({
  key,
  name,
  parent,
  actions: supported.split(" ").map((action) => ({ key: action,
    name: key === "icAccounts.backupNotes" && action === "download" ? "Download Backup" : actions[action],
    sensitive: ["generateCredentials", "resetPassword", "lockMonth", "unlockMonth"].includes(action) ||
      (key === "icAccounts.customerBilling" && action === "edit") || (key === "icAccounts.backupNotes" && action === "download"),
    assignable: !(key === "accessManagement.employees" && ["add", "edit"].includes(action)),
  })),
});
const registry = [
  entry("dashboard", "Dashboard", "view"),
  entry("intercarting", "Intercarting", "view add edit delete release export"),
  entry(
    "intercarting.dailyLogs",
    "Daily / Monthly Logs",
    "view add edit export",
    "intercarting",
  ),
  entry("intercarting.orders", "Intercarting Orders", "view", "intercarting"),
  entry(
    "intercarting.issues",
    "Maintenance & Absent Reports",
    "view close export",
    "intercarting",
  ),
  entry("icAccounts", "IC Accounts", "view"),
  entry(
    "icAccounts.monthlyEntry",
    "Monthly Entry",
    "view add edit export lockMonth unlockMonth",
    "icAccounts",
  ),
  entry("icAccounts.payments", "Payments", "view add export", "icAccounts"),
  entry("icAccounts.vendorOnboarding", "Vendor Onboarding", "view add edit upload download", "icAccounts"),
  entry("icAccounts.customerBilling", "Customer Billing", "view edit", "icAccounts"),
  entry("icAccounts.vehicleMaster", "Vehicle Master", "view", "icAccounts"),
  entry("icAccounts.backupNotes", "Backup & Notes", "view download editNotes", "icAccounts"),
  entry(
    "icAccounts.vendorLedger",
    "Vendor Ledger",
    "view export",
    "icAccounts",
  ),
  entry(
    "icAccounts.history",
    "Month-wise History",
    "view export",
    "icAccounts",
  ),
  entry("orderManagement", "Order Management", "view"),
  entry(
    "orderManagement.orders",
    "Key Account · Enquiries & Orders",
    "view add edit discussion confirmRate export",
    "orderManagement",
  ),
  entry(
    "orderManagement.lifecycle",
    "Order Lifecycle",
    "view edit",
    "orderManagement",
  ),
  entry(
    "orderManagement.documents",
    "Order Documents",
    "view upload download delete",
    "orderManagement",
  ),
  entry(
    "orderManagement.invoices",
    "Invoice Management",
    "view add edit upload download",
    "orderManagement",
  ),
  entry(
    "orderManagement.payments",
    "Payment Management",
    "view add edit download",
    "orderManagement",
  ),
  entry("trafficManagement", "Traffic Management", "view add edit"),
  entry("managementApproval", "Management Approval", "view approve reject"),
  entry("tracking", "Tracking", "view add edit upload download"),
  entry("ownVehicle", "Own Vehicle", "view add edit delete export"),
  entry(
    "vehicleDocuments",
    "Vehicle Documents",
    "view add edit upload download",
  ),
  entry("vehicleMaintenance", "Vehicle Maintenance", "view"),
  entry("driverManagement", "Driver Management", "view"),
  entry("humanResources", "Human Resources", "view"),
  entry(
    "humanResources.employeeManagement",
    "Employee Management",
    "view add edit export upload download import",
    "humanResources",
  ),
  entry(
    "humanResources.attendanceLeave",
    "Attendance & Leave",
    "view",
    "humanResources",
  ),
  entry(
    "humanResources.payroll",
    "Payroll Management",
    "view",
    "humanResources",
  ),
  entry("humanResources.settings", "HR Settings", "view", "humanResources"),
  entry("accessManagement", "Access Management", "view"),
  entry(
    "accessManagement.employees",
    "Employee Login",
    "view add edit deactivate generateCredentials resetPassword",
    "accessManagement",
  ),
  entry(
    "accessManagement.roles",
    "Roles & Permissions",
    "view add edit assign deactivate",
    "accessManagement",
  ),
];
const allowed = new Set(
  registry.flatMap((module) =>
    module.actions.map((action) => module.key + "." + action.key),
  ),
);
function validatePermissions(values) {
  if (
    !Array.isArray(values) ||
    values.length > allowed.size ||
    values.some((key) => typeof key !== "string" || !allowed.has(key))
  )
    throw Object.assign(new Error("Unknown or unsupported permission key."), {
      status: 400,
    });
  const permissions = [...new Set(values)].sort();
  for (const module of registry) {
    if (
      !permissions.some(
        (key) => key.startsWith(module.key + ".") && allowed.has(key),
      )
    )
      continue;
    if (
      module.actions.some((action) =>
        permissions.includes(module.key + "." + action.key),
      ) &&
      !permissions.includes(module.key + ".view")
    )
      throw Object.assign(
        new Error("View permission is required for " + module.name + "."),
        { status: 400 },
      );
    if (
      module.parent &&
      module.actions.some((action) =>
        permissions.includes(module.key + "." + action.key),
      ) &&
      !permissions.includes(module.parent + ".view")
    )
      throw Object.assign(
        new Error("Enable the parent module View permission first."),
        { status: 400 },
      );
  }
  return permissions;
}
const schema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    nameKey: { type: String, required: true },
    description: { type: String, trim: true, maxlength: 1000, default: "" },
    status: { type: String, enum: ["Active", "Inactive"], default: "Inactive" },
    permissions: {
      type: [String],
      default: [],
      validate: (value) => {
        try {
          validatePermissions(value);
          return true;
        } catch {
          return false;
        }
      },
    },
    createdBy: { type: String, required: true },
    updatedBy: { type: String, required: true },
  },
  {
    collection: "roles",
    timestamps: true,
    optimisticConcurrency: true,
    autoCreate: false,
    autoIndex: false,
  },
);
schema.index({ nameKey: 1 }, { unique: true });
const Role = mongoose.models.Role || mongoose.model("Role", schema);
let ready;
function initializeRoleStorage() {
  if (!ready)
    ready = (async () => {
      await Role.createCollection();
      await Role.createIndexes();
    })().catch((error) => {
      ready = null;
      throw error;
    });
  return ready;
}
module.exports = { Role, registry, validatePermissions, initializeRoleStorage };
