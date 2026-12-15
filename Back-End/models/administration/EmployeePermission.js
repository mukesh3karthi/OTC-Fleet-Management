"use strict";
const mongoose = require("mongoose");

const employeePermissionSchema = new mongoose.Schema(
  {
    employeeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Employee",
      required: true,
    },
    employeeCode: { type: String, required: true, trim: true, uppercase: true },
    permissions: { type: [String], default: [] },
    permissionVersion: { type: Number },
    createdBy: { type: String, required: true },
    updatedBy: { type: String, required: true },
  },
  {
    collection: "employeepermissions",
    timestamps: true,
    optimisticConcurrency: true,
    autoCreate: false,
    autoIndex: false,
  },
);
employeePermissionSchema.index({ employeeId: 1 }, { unique: true });

const historySchema = new mongoose.Schema(
  {
    employeeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Employee",
      required: true,
    },
    employeeCode: { type: String, required: true },
    employeeName: { type: String, required: true },
    previousPermissions: { type: [String], default: [] },
    updatedPermissions: { type: [String], default: [] },
    addedPermissions: { type: [String], default: [] },
    removedPermissions: { type: [String], default: [] },
    changedBy: { type: String, required: true },
  },
  {
    collection: "employeepermissionhistory",
    timestamps: { createdAt: true, updatedAt: false },
    autoCreate: false,
    autoIndex: false,
  },
);
historySchema.index({ employeeId: 1, createdAt: -1 });

const EmployeePermission =
  mongoose.models.EmployeePermission ||
  mongoose.model("EmployeePermission", employeePermissionSchema);
const EmployeePermissionHistory =
  mongoose.models.EmployeePermissionHistory ||
  mongoose.model("EmployeePermissionHistory", historySchema);

let ready;
function initializeEmployeePermissionStorage() {
  if (!ready)
    ready = (async () => {
      await EmployeePermission.createCollection();
      await EmployeePermission.createIndexes();
      await EmployeePermissionHistory.createCollection();
      await EmployeePermissionHistory.createIndexes();
    })().catch((error) => {
      ready = null;
      throw error;
    });
  return ready;
}

module.exports = {
  EmployeePermission,
  EmployeePermissionHistory,
  initializeEmployeePermissionStorage,
};
