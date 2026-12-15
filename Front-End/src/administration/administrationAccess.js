import { createContext, useContext } from "react";
import axios from "axios";
import { hasActiveMainSession } from "../Protectedroute/MainloginProtectedRoute";
export const EmployeeAccessContext = createContext(null);
export const EmployeeSessionContext = createContext(null);
export const canEmployee = (employee, key) =>
  employee?.mustChangePassword === false &&
  (employee?.permissionSource === "individual"
    ? employee?.accountStatus === "Active"
    : employee?.roleStatus === "Active") &&
  employee.effectivePermissions?.includes(key) === true;
export const canViewEmployeeModule = (employee, module) => canEmployee(employee, module + ".view");
export const canEmployeeAction = (employee, module, action) => canEmployee(employee, module + "." + action);
export function useEmployeeAction(module) {
  const employee = useContext(EmployeeAccessContext);
  return action => !employee || canEmployeeAction(employee, module, action);
}
export const canViewEmployeeOrders = employee => canEmployee(employee, "orderManagement.view") && canEmployee(employee, "orderManagement.orders.view");
export const canViewEmployeeDashboard = employee => canEmployee(employee, "dashboard.view");
export const canViewEmployeeOrderDashboard = employee => canEmployee(employee, "orderManagement.view");
export const canViewEmployeeIntercarting = employee => canViewEmployeeModule(employee, "intercarting");
export function employeeModuleForPath(pathname) {
  const hrPage = pathname.replace(/\/+$/, "").split("/")[2];
  const hrGroup = hrGroups.find(group => group.pages.some(([page]) => page === hrPage));
  const hrPermissions = ["employeeManagement", "attendanceLeave", "payroll", "settings"];
  if (/^\/human-resources\/?$/.test(pathname)) return ["humanResources.view"];
  if (/^\/human-resources\/[^/]+\/?$/.test(pathname) && hrGroup)
    return ["humanResources.view", `humanResources.${hrPermissions[hrGroups.indexOf(hrGroup)]}.view`];
  const routes = [
    [/^\/access-management\/employee-login\/?$/, ["accessManagement.view", "accessManagement.employees.view"]],
    [/^\/intercartingdash\/ic-accounts\/?$/, ["icAccounts.view"]],
    [/^\/intercartingdash\/ic-accounts\/monthly-entry\/?$/, ["icAccounts.view", "icAccounts.monthlyEntry.view"]],
    [/^\/intercartingdash\/ic-accounts\/payments\/?$/, ["icAccounts.view", "icAccounts.payments.view"]],
    [/^\/intercartingdash\/ic-accounts\/vendor-onboarding\/?$/, ["icAccounts.view", ["icAccounts.vendorOnboarding.view", "icAccounts.customerBilling.view"]]],
    [/^\/intercartingdash\/ic-accounts\/vehicle-master\/?$/, ["icAccounts.view", "icAccounts.vehicleMaster.view"]],
    [/^\/intercartingdash\/ic-accounts\/backup-notes\/?$/, ["icAccounts.view", "icAccounts.backupNotes.view"]],
    [/^\/intercartingdash\/ic-accounts\/vendor-ledger\/?$/, ["icAccounts.view", "icAccounts.vendorLedger.view"]],
    [/^\/intercartingdash\/ic-accounts\/history\/?$/, ["icAccounts.view", "icAccounts.history.view"]],
    [/^\/dashboard\/?$/, ["dashboard.view"]],
    [/^\/intercartingdash\/intercarting\/intercarting-orders\/?$/, ["intercarting.view", "intercarting.orders.view"]],
    [/^\/trip-dashboard\/?$/, ["orderManagement.view"]],
    [/^\/trip-dashboard\/key-account(?:\/|$)/, ["orderManagement.view", "orderManagement.orders.view"]],
    [/^\/trip-dashboard\/traffic-management(?:\/|$)/, ["trafficManagement.view"]],
    [/^\/trip-dashboard\/approval-management(?:\/|$)/, ["managementApproval.view"]],
    [/^\/intercartingdash\/?$/, ["intercarting.view"]],
    [/^\/intercartingdash\/intercarting(?:\/vehicle-details)?\/?$/, ["intercarting.view"]],
    [/^\/intercartingdash\/intercarting\/(?:daily-logs|monthly-logs)\/?$/, ["intercarting.dailyLogs.view"]],
    [/^\/intercartingdash\/reports\/inout\/?$/, ["intercarting.dailyLogs.view"]],
    [/^\/intercartingdash\/reports\/issues\/?$/, ["intercarting.issues.view"]],
    [/^\/tracking-input\/?$/, ["tracking.view", "tracking.add"]],
    [/^\/(?:tracking|trip-details|vehicle-details|crane-vehicles|crane-tracking|project-movement)(?:\/|$)/, ["tracking.view"]],
    [/^\/ownvehicledetaildash(?:\/|$)/, ["ownVehicle.view"]],
    [/^\/assets\/?$/, ["ownVehicle.view"]],
    [/^\/vehicle-documents(?:\/|$)/, ["vehicleDocuments.view"]],
    [/^\/vehicle-maintenance(?:\/|$)/, ["vehicleMaintenance.view"]],
    [/^\/driver-management(?:\/|$)/, ["driverManagement.view"]],
  ];
  return routes.find(([pattern]) => pattern.test(pathname))?.[1] || null;
}
export const canEmployeeAccessPath = (employee, pathname) => {
  const required = employeeModuleForPath(pathname);
  return Boolean(required?.every(permission => Array.isArray(permission)
    ? permission.some(key => canEmployee(employee, key)) : canEmployee(employee, permission)));
};
export function KeyAccountPermission({ permission, children, any = false }) {
  const employee = useContext(EmployeeAccessContext);
  const keys = Array.isArray(permission) ? permission : [permission];
  const allowed = key => employee ? canEmployee(employee, "orderManagement." + key) : hasActiveMainSession() && key !== "orders.add";
  return (any ? keys.some(allowed) : keys.every(allowed)) ? children : null;
}
import {
  FaCalendarCheck,
  FaCog,
  FaMoneyBillWave,
  FaUsers,
} from "react-icons/fa";

export const hrGroups = [
  {
    title: "Employee Management",
    icon: FaUsers,
    pages: [
      ["dashboard", "HR Dashboard"],
      ["employee-master", "Employee Master"],
      ["employee-onboarding", "Employee Onboarding"],
      ["employee-documents", "Employee Documents"],
      ["employee-exit", "Employee Exit"],
    ],
  },
  {
    title: "Attendance & Leave",
    icon: FaCalendarCheck,
    pages: [
      ["daily-attendance", "Daily Attendance"],
      ["monthly-attendance", "Monthly Attendance"],
      ["leave-management", "Leave Management"],
      ["holiday-master", "Holiday Master"],
      ["attendance-correction", "Attendance Correction"],
    ],
  },
  {
    title: "Payroll Management",
    icon: FaMoneyBillWave,
    pages: [
      ["salary-structure", "Salary Structure"],
      ["monthly-payroll", "Monthly Payroll"],
      ["salary-advance", "Salary Advance"],
      ["reimbursement", "Reimbursement"],
      ["payslips", "Payslips"],
      ["final-settlement", "Final Settlement"],
    ],
  },
  {
    title: "HR Settings",
    icon: FaCog,
    pages: [
      ["department-master", "Department Master"],
      ["designation-master", "Designation Master"],
      ["branch-site-master", "Branch & Site Master"],
      ["leave-policy", "Leave Policy"],
      ["payroll-settings", "Payroll Settings"],
    ],
  },
];

export const accessPages = [
  ["employee-login", "Employee Login"],
  ["employee-permissions", "Employee Permissions"],
];

export const AdministrationContext = createContext(null);
let pendingAccess = null;

export function requestAccess(token) {
  // StrictMode effect replay shares the same in-flight server verification.
  if (pendingAccess?.token === token) return pendingAccess.promise;
  const url =
    (import.meta.env.VITE_API_URL || "http://localhost:5000").replace(
      /\/+$/,
      "",
    ) + "/api/auth/administration-access";
  const promise = axios
    .get(url, {
      headers: { Authorization: "Bearer " + token },
      timeout: 15000,
    })
    .finally(() => {
      if (pendingAccess?.promise === promise) pendingAccess = null;
    });
  pendingAccess = { token, promise };
  return promise;
}

export function useAdministrationAccess() {
  const access = useContext(AdministrationContext);
  return {
    pending: Boolean(access?.pending),
    canAccess: (module) => access?.permissions?.[module] === true,
  };
}
