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
  actions: supported
    .split(" ")
    .map((action) => ({
      key: action,
      name:
        key === "icAccounts.backupNotes" && action === "download"
          ? "Download Backup"
          : actions[action],
      sensitive:
        [
          "generateCredentials",
          "resetPassword",
          "lockMonth",
          "unlockMonth",
        ].includes(action) ||
        (key === "icAccounts.customerBilling" && action === "edit") ||
        (key === "icAccounts.backupNotes" && action === "download"),
      assignable: !(
        (key === "accessManagement.employees" &&
          ["add", "edit"].includes(action)) ||
        key === "accessManagement.employeePermissions" ||
        ["intercarting", "tracking", "ownVehicle"].includes(key)
      ),
    })),
});
const legacyPermissions = new Set([
  "intercarting.view",
  "intercarting.add",
  "intercarting.edit",
  "intercarting.delete",
  "intercarting.release",
  "intercarting.export",
  "intercarting.dailyLogs.view",
  "intercarting.dailyLogs.add",
  "intercarting.dailyLogs.edit",
  "intercarting.dailyLogs.export",
  "intercarting.issues.view",
  "intercarting.issues.close",
  "intercarting.issues.export",
  "ownVehicle.view",
  "ownVehicle.add",
  "ownVehicle.edit",
  "ownVehicle.delete",
  "ownVehicle.export",
  "vehicleDocuments.view",
  "vehicleDocuments.add",
  "vehicleDocuments.edit",
  "vehicleDocuments.upload",
  "vehicleDocuments.download",
  "tracking.view",
  "tracking.add",
  "tracking.edit",
  "tracking.upload",
  "tracking.download",
  "accessManagement.roles.view",
  "accessManagement.roles.add",
  "accessManagement.roles.edit",
  "accessManagement.roles.assign",
  "accessManagement.roles.deactivate",
]);
const legacyPermissionExpansions = {
  "intercarting.view": [
    "intercarting.dashboard.view",
    "intercarting.movementEntry.view",
    "intercarting.vehicleDetails.view",
  ],
  "intercarting.add": [
    "intercarting.movementEntry.add",
    "intercarting.vehicleDetails.add",
  ],
  "intercarting.edit": [
    "intercarting.movementEntry.edit",
    "intercarting.vehicleDetails.edit",
  ],
  "intercarting.delete": [
    "intercarting.movementEntry.delete",
    "intercarting.vehicleDetails.delete",
  ],
  "intercarting.release": [
    "intercarting.movementEntry.release",
    "intercarting.vehicleDetails.release",
    "intercarting.dailyLogs.release",
  ],
  "intercarting.export": [
    "intercarting.movementEntry.export",
    "intercarting.vehicleDetails.export",
  ],
  "intercarting.dailyLogs.view": [
    "intercarting.dailyLogs.view",
    "intercarting.monthlyLogs.view",
    "intercarting.inOutReports.view",
  ],
  "intercarting.dailyLogs.add": ["intercarting.dailyLogs.add"],
  "intercarting.dailyLogs.edit": ["intercarting.dailyLogs.edit"],
  "intercarting.dailyLogs.export": [
    "intercarting.dailyLogs.export",
    "intercarting.monthlyLogs.export",
  ],
  "intercarting.issues.view": [
    "intercarting.maintenanceReports.view",
    "intercarting.absentReports.view",
  ],
  "intercarting.issues.close": [
    "intercarting.maintenanceReports.close",
    "intercarting.absentReports.close",
  ],
  "intercarting.issues.export": [
    "intercarting.maintenanceReports.export",
    "intercarting.absentReports.export",
  ],
  "ownVehicle.view": [
    "ownVehicle.dashboard.view",
    "ownVehicle.vehicleRegistration.view",
    "ownVehicle.fleetAssets.view",
  ],
  "ownVehicle.add": ["ownVehicle.vehicleRegistration.add"],
  "ownVehicle.edit": [
    "ownVehicle.vehicleRegistration.edit",
    "ownVehicle.fleetAssets.edit",
  ],
  "ownVehicle.delete": ["ownVehicle.vehicleRegistration.delete"],
  "ownVehicle.export": ["ownVehicle.fleetAssets.export"],
  "vehicleDocuments.view": [
    "vehicleDocuments.view",
    "vehicleDocuments.reports.view",
  ],
  "vehicleDocuments.add": ["vehicleDocuments.add"],
  "vehicleDocuments.edit": ["vehicleDocuments.edit"],
  "vehicleDocuments.upload": ["vehicleDocuments.upload"],
  "vehicleDocuments.download": [
    "vehicleDocuments.download",
    "vehicleDocuments.reports.export",
  ],
  "tracking.view": [
    "tracking.dashboard.view",
    "tracking.updates.view",
    "tracking.vehicleDetails.view",
    "tracking.vehicleAllocation.view",
    "tracking.tripDetails.view",
    "tracking.projectMovement.view",
    "tracking.lineMovement.view",
    "tracking.craneMovement.view",
    "tracking.intercartingMovement.view",
    "tracking.reports.view",
    "tracking.documents.view",
    "tracking.overview.view",
    "tracking.loadingUnloading.view",
    "tracking.contacts.view",
    "tracking.tripInformation.view",
  ],
  "tracking.add": [
    "tracking.updates.add",
    "tracking.vehicleAllocation.add",
    "tracking.craneMovement.add",
  ],
  "tracking.edit": [
    "tracking.updates.edit",
    "tracking.vehicleDetails.edit",
    "tracking.vehicleAllocation.edit",
    "tracking.tripDetails.edit",
    "tracking.projectMovement.edit",
    "tracking.lineMovement.edit",
    "tracking.craneMovement.edit",
    "tracking.intercartingMovement.edit",
  ],
  "tracking.upload": [
    "tracking.vehicleDetails.upload",
    "tracking.tripDetails.upload",
    "tracking.projectMovement.upload",
    "tracking.lineMovement.upload",
    "tracking.craneMovement.upload",
    "tracking.intercartingMovement.upload",
    "tracking.documents.upload",
  ],
  "tracking.download": [
    "tracking.dashboard.export",
    "tracking.updates.export",
    "tracking.vehicleDetails.export",
    "tracking.vehicleAllocation.export",
    "tracking.tripDetails.export",
    "tracking.projectMovement.export",
    "tracking.lineMovement.export",
    "tracking.craneMovement.export",
    "tracking.intercartingMovement.export",
    "tracking.reports.export",
    "tracking.documents.download",
  ],
};
Object.assign(legacyPermissionExpansions, {
  "dashboard.view": ["dashboard.employeeConnect.view"],
  "orderManagement.view": ["orderManagement.dashboard.view"],
  "humanResources.employeeManagement.view": [
    "humanResources.dashboard.view",
    "humanResources.employeeOnboarding.view",
    "humanResources.employeeDocuments.view",
    "humanResources.employeeExit.view",
  ],
  "humanResources.attendanceLeave.view": [
    "humanResources.dailyAttendance.view",
    "humanResources.monthlyAttendance.view",
    "humanResources.leaveManagement.view",
    "humanResources.holidayMaster.view",
    "humanResources.attendanceCorrection.view",
  ],
  "humanResources.payroll.view": [
    "humanResources.salaryStructure.view",
    "humanResources.monthlyPayroll.view",
    "humanResources.salaryAdvance.view",
    "humanResources.reimbursement.view",
    "humanResources.payslips.view",
    "humanResources.finalSettlement.view",
  ],
  "humanResources.settings.view": [
    "humanResources.departmentMaster.view",
    "humanResources.designationMaster.view",
    "humanResources.branchSiteMaster.view",
    "humanResources.leavePolicy.view",
    "humanResources.payrollSettings.view",
  ],
});
Object.keys(legacyPermissionExpansions).forEach((key) =>
  legacyPermissions.add(key),
);
const expandLegacyPermissions = (values) => {
  const permissions = new Set(values);
  for (const [legacy, expanded] of Object.entries(legacyPermissionExpansions)) {
    if (permissions.has(legacy))
      expanded.forEach((key) => {
        if (
          key !== "intercarting.dailyLogs.release" ||
          values.includes("intercarting.dailyLogs.view")
        )
          permissions.add(key);
      });
  }
  return [...permissions];
};
const registry = [
  entry("dashboard", "Dashboard", "view"),
  entry("dashboard.employeeConnect", "Employee Connect", "view", "dashboard"),
  entry("intercarting", "Intercarting", "view add edit delete release export"),
  entry(
    "intercarting.dashboard",
    "Intercarting Dashboard",
    "view",
    "intercarting",
  ),
  entry(
    "intercarting.movementEntry",
    "Movement Entry",
    "view add edit delete release export",
    "intercarting",
  ),
  entry(
    "intercarting.vehicleDetails",
    "Vehicle Details / Vehicle Registration",
    "view add edit delete release export",
    "intercarting",
  ),
  entry(
    "intercarting.dailyLogs",
    "Daily Logs",
    "view add edit release export",
    "intercarting",
  ),
  entry(
    "intercarting.monthlyLogs",
    "Monthly Logs",
    "view export",
    "intercarting",
  ),
  entry("intercarting.orders", "Intercarting Orders", "view", "intercarting"),
  entry(
    "intercarting.inOutReports",
    "In & Out Reports",
    "view export",
    "intercarting",
  ),
  entry(
    "intercarting.maintenanceReports",
    "Maintenance Reports",
    "view close export",
    "intercarting",
  ),
  entry(
    "intercarting.absentReports",
    "Absent Reports",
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
  entry(
    "icAccounts.vendorOnboarding",
    "Vendor Onboarding",
    "view add edit upload download",
    "icAccounts",
  ),
  entry(
    "icAccounts.customerBilling",
    "Customer Billing",
    "view edit",
    "icAccounts",
  ),
  entry("icAccounts.vehicleMaster", "Vehicle Master", "view", "icAccounts"),
  entry(
    "icAccounts.backupNotes",
    "Backup & Notes",
    "view download editNotes",
    "icAccounts",
  ),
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
    "orderManagement.dashboard",
    "Order Management Dashboard",
    "view",
    "orderManagement",
  ),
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
  entry("tracking", "Tracking", "view"),
  entry("tracking.dashboard", "Tracking Dashboard", "view export", "tracking"),
  entry(
    "tracking.updates",
    "Tracking Updates",
    "view add edit export",
    "tracking",
  ),
  entry(
    "tracking.vehicleDetails",
    "Vehicle Details",
    "view add edit upload download export",
    "tracking",
  ),
  entry(
    "tracking.vehicleAllocation",
    "Vehicle Allocation",
    "view add edit export",
    "tracking",
  ),
  entry(
    "tracking.tripDetails",
    "Trip Details",
    "view add edit upload download export",
    "tracking",
  ),
  entry(
    "tracking.projectMovement",
    "Project Movement",
    "view add edit upload download export",
    "tracking",
  ),
  entry(
    "tracking.lineMovement",
    "Line Movement",
    "view add edit upload download export",
    "tracking",
  ),
  entry(
    "tracking.craneMovement",
    "Crane Movement",
    "view add edit upload download export",
    "tracking",
  ),
  entry(
    "tracking.intercartingMovement",
    "Intercarting Movement",
    "view add edit upload download export",
    "tracking",
  ),
  entry("tracking.overview", "Vehicle Overview Tab", "view", "tracking"),
  entry(
    "tracking.loadingUnloading",
    "Loading / Unloading Tab",
    "view",
    "tracking",
  ),
  entry("tracking.contacts", "Contacts Tab", "view", "tracking"),
  entry("tracking.tripInformation", "Trip Information Tab", "view", "tracking"),
  entry(
    "tracking.reports",
    "Movement History / Tracking Reports",
    "view export",
    "tracking",
  ),
  entry(
    "tracking.documents",
    "Tracking Documents",
    "view upload download delete",
    "tracking",
  ),
  entry("ownVehicle", "Own Vehicle", "view"),
  entry("ownVehicle.dashboard", "Own Vehicle Dashboard", "view", "ownVehicle"),
  entry(
    "ownVehicle.vehicleRegistration",
    "Vehicle Registration",
    "view add edit delete upload download",
    "ownVehicle",
  ),
  entry(
    "ownVehicle.fleetAssets",
    "Fleet Assets",
    "view edit export",
    "ownVehicle",
  ),
  entry(
    "ownVehicle.reports",
    "Own Vehicle Reports",
    "view export",
    "ownVehicle",
  ),
  entry(
    "vehicleDocuments",
    "Vehicle Documents",
    "view add edit upload download export",
  ),
  entry(
    "vehicleDocuments.reports",
    "Vehicle Document Reports",
    "view export",
    "vehicleDocuments",
  ),
  entry("vehicleMaintenance", "Vehicle Maintenance", "view"),
  entry("driverManagement", "Driver Management", "view"),
  entry("humanResources", "Human Resources", "view"),
  entry("humanResources.dashboard", "HR Dashboard", "view", "humanResources"),
  entry(
    "humanResources.employeeManagement",
    "Employee Management",
    "view add edit export upload download import",
    "humanResources",
  ),
  entry(
    "humanResources.employeeOnboarding",
    "Employee Onboarding",
    "view",
    "humanResources",
  ),
  entry(
    "humanResources.employeeDocuments",
    "Employee Documents",
    "view upload download",
    "humanResources",
  ),
  entry(
    "humanResources.employeeExit",
    "Employee Exit",
    "view",
    "humanResources",
  ),
  entry(
    "humanResources.dailyAttendance",
    "Daily Attendance",
    "view",
    "humanResources",
  ),
  entry(
    "humanResources.monthlyAttendance",
    "Monthly Attendance",
    "view",
    "humanResources",
  ),
  entry(
    "humanResources.leaveManagement",
    "Leave Management",
    "view",
    "humanResources",
  ),
  entry(
    "humanResources.holidayMaster",
    "Holiday Master",
    "view",
    "humanResources",
  ),
  entry(
    "humanResources.attendanceCorrection",
    "Attendance Correction",
    "view",
    "humanResources",
  ),
  entry(
    "humanResources.salaryStructure",
    "Salary Structure",
    "view",
    "humanResources",
  ),
  entry(
    "humanResources.monthlyPayroll",
    "Monthly Payroll",
    "view",
    "humanResources",
  ),
  entry(
    "humanResources.salaryAdvance",
    "Salary Advance",
    "view",
    "humanResources",
  ),
  entry(
    "humanResources.reimbursement",
    "Reimbursement",
    "view",
    "humanResources",
  ),
  entry("humanResources.payslips", "Payslips", "view", "humanResources"),
  entry(
    "humanResources.finalSettlement",
    "Final Settlement",
    "view",
    "humanResources",
  ),
  entry(
    "humanResources.departmentMaster",
    "Department Master",
    "view",
    "humanResources",
  ),
  entry(
    "humanResources.designationMaster",
    "Designation Master",
    "view",
    "humanResources",
  ),
  entry(
    "humanResources.branchSiteMaster",
    "Branch & Site Master",
    "view",
    "humanResources",
  ),
  entry("humanResources.leavePolicy", "Leave Policy", "view", "humanResources"),
  entry(
    "humanResources.payrollSettings",
    "Payroll Settings",
    "view",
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
    "accessManagement.employeePermissions",
    "Employee Permissions",
    "view edit",
    "accessManagement",
  ),
  entry("warehouse", "Warehouse", "view"),
  entry("inboundOutbound", "Inbound & Outbound", "view"),
];
const allowed = new Set(
  registry.flatMap((module) =>
    module.actions.map((action) => module.key + "." + action.key),
  ),
);
const allowedWithLegacy = new Set([...allowed, ...legacyPermissions]);
function validatePermissions(values, { legacy = false } = {}) {
  if (
    !Array.isArray(values) ||
    values.length > allowed.size ||
    values.some((key) => typeof key !== "string" || !allowedWithLegacy.has(key))
  )
    throw Object.assign(new Error("Unknown or unsupported permission key."), {
      status: 400,
    });
  const permissions = [
    ...new Set(legacy ? expandLegacyPermissions(values) : values),
  ].sort();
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
module.exports = {
  Role,
  registry,
  validatePermissions,
  expandLegacyPermissions,
  initializeRoleStorage,
};
