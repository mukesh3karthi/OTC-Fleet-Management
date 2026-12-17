import { createContext, useContext } from "react";
import axios from "axios";
import { hasActiveMainSession } from "../Protectedroute/MainloginProtectedRoute";
export const EmployeeAccessContext = createContext(null);
export const EmployeeSessionContext = createContext(null);
export const canEmployee = (employee, key) => {
  if (
    employee?.mustChangePassword !== false ||
    (employee?.permissionSource === "individual"
      ? employee?.accountStatus !== "Active"
      : employee?.roleStatus !== "Active")
  )
    return false;
  return (employee.effectivePermissions || []).includes(key);
};
export const canViewEmployeeModule = (employee, module) =>
  canEmployee(employee, module + ".view");
export const canEmployeeAction = (employee, module, action) =>
  canEmployee(employee, module + "." + action);
export function useEmployeeAction(module) {
  const employee = useContext(EmployeeAccessContext);
  return (action) => !employee || canEmployeeAction(employee, module, action);
}
export const canViewEmployeeOrders = (employee) =>
  canEmployee(employee, "orderManagement.orders.view");
export const canViewEmployeeDashboard = (employee) =>
  canEmployee(employee, "dashboard.view");
export const canViewEmployeeOrderDashboard = (employee) =>
  canEmployee(employee, "orderManagement.dashboard.view");
export const canViewEmployeeIntercarting = (employee) =>
  canViewEmployeeModule(employee, "intercarting");
export function employeeModuleForPath(pathname) {
  const hrPage = pathname.replace(/\/+$/, "").split("/")[2];
  const hrGroup = hrGroups.find((group) =>
    group.pages.some(([page]) => page === hrPage),
  );
  const hrPermissions = {
    dashboard: "dashboard",
    "employee-master": "employeeManagement",
    "employee-onboarding": "employeeOnboarding",
    "employee-documents": "employeeDocuments",
    "employee-exit": "employeeExit",
    "daily-attendance": "dailyAttendance",
    "monthly-attendance": "monthlyAttendance",
    "leave-management": "leaveManagement",
    "holiday-master": "holidayMaster",
    "attendance-correction": "attendanceCorrection",
    "salary-structure": "salaryStructure",
    "monthly-payroll": "monthlyPayroll",
    "salary-advance": "salaryAdvance",
    reimbursement: "reimbursement",
    payslips: "payslips",
    "final-settlement": "finalSettlement",
    "department-master": "departmentMaster",
    "designation-master": "designationMaster",
    "branch-site-master": "branchSiteMaster",
    "leave-policy": "leavePolicy",
    "payroll-settings": "payrollSettings",
  };
  if (/^\/human-resources\/?$/.test(pathname)) return ["humanResources.view"];
  if (/^\/human-resources\/[^/]+\/?$/.test(pathname) && hrGroup)
    return [`humanResources.${hrPermissions[hrPage]}.view`];
  const routes = [
    [
      /^\/access-management\/employee-login\/?$/,
      ["accessManagement.employees.view"],
    ],
    [/^\/intercartingdash\/ic-accounts\/?$/, ["icAccounts.view"]],
    [
      /^\/intercartingdash\/ic-accounts\/monthly-entry\/?$/,
      ["icAccounts.monthlyEntry.view"],
    ],
    [
      /^\/intercartingdash\/ic-accounts\/payments\/?$/,
      ["icAccounts.payments.view"],
    ],
    [
      /^\/intercartingdash\/ic-accounts\/vendor-onboarding\/?$/,
      [["icAccounts.vendorOnboarding.view", "icAccounts.customerBilling.view"]],
    ],
    [
      /^\/intercartingdash\/ic-accounts\/vehicle-master\/?$/,
      ["icAccounts.vehicleMaster.view"],
    ],
    [
      /^\/intercartingdash\/ic-accounts\/backup-notes\/?$/,
      ["icAccounts.backupNotes.view"],
    ],
    [
      /^\/intercartingdash\/ic-accounts\/vendor-ledger\/?$/,
      ["icAccounts.vendorLedger.view"],
    ],
    [
      /^\/intercartingdash\/ic-accounts\/history\/?$/,
      ["icAccounts.history.view"],
    ],
    [/^\/dashboard\/?$/, ["dashboard.view"]],
    [/^\/employee-connect\/?$/, ["dashboard.employeeConnect.view"]],
    [
      /^\/intercartingdash\/intercarting\/intercarting-orders\/?$/,
      ["intercarting.orders.view"],
    ],
    [/^\/trip-dashboard\/?$/, ["orderManagement.dashboard.view"]],
    [/^\/trip-dashboard\/key-account(?:\/|$)/, ["orderManagement.orders.view"]],
    [
      /^\/trip-dashboard\/traffic-management(?:\/|$)/,
      ["trafficManagement.view"],
    ],
    [
      /^\/trip-dashboard\/approval-management(?:\/|$)/,
      ["managementApproval.view"],
    ],
    [/^\/intercartingdash\/?$/, ["intercarting.dashboard.view"]],
    [
      /^\/intercartingdash\/intercarting\/?$/,
      ["intercarting.movementEntry.view"],
    ],
    [
      /^\/intercartingdash\/intercarting\/vehicle-details\/?$/,
      ["intercarting.vehicleDetails.view"],
    ],
    [
      /^\/intercartingdash\/intercarting\/daily-logs\/?$/,
      ["intercarting.dailyLogs.view"],
    ],
    [
      /^\/intercartingdash\/intercarting\/monthly-logs\/?$/,
      ["intercarting.monthlyLogs.view"],
    ],
    [
      /^\/intercartingdash\/reports\/inout\/?$/,
      ["intercarting.inOutReports.view"],
    ],
    [
      /^\/intercartingdash\/reports\/issues\/?$/,
      ["intercarting.maintenanceReports.view"],
    ],
    [
      /^\/intercartingdash\/reports\/absent\/?$/,
      ["intercarting.absentReports.view"],
    ],
    [/^\/tracking\/?$/, ["tracking.dashboard.view"]],
    [/^\/tracking-updates\/?$/, ["tracking.updates.view"]],
    [/^\/tracking-input\/?$/, ["tracking.vehicleAllocation.view"]],
    [/^\/trip-details(?:\/|$)/, ["tracking.tripDetails.view"]],
    [/^\/vehicle-details(?:\/|$)/, [["tracking.vehicleDetails.view", "tracking.dashboard.view"]]],
    [/^\/project-movement(?:\/|$)/, [["tracking.projectMovement.view", "tracking.dashboard.view"]]],
    [/^\/line-movement(?:\/|$)/, [["tracking.lineMovement.view", "tracking.dashboard.view"]]],
    [/^\/crane-(?:vehicles|tracking)(?:\/|$)/, [["tracking.craneMovement.view", "tracking.dashboard.view"]]],
    [
      /^\/intercarting-movement(?:\/|$)/,
      [["tracking.intercartingMovement.view", "tracking.dashboard.view"]],
    ],
    [/^\/ownvehicledetaildash\/?$/, ["ownVehicle.dashboard.view"]],
    [
      /^\/ownvehicledetaildash\/ownvehicledetails\/?$/,
      ["ownVehicle.vehicleRegistration.view"],
    ],
    [/^\/assets\/?$/, ["ownVehicle.fleetAssets.view"]],
    [/^\/vehicle-documents(?:\/|$)/, ["vehicleDocuments.view"]],
    [/^\/vehicle-maintenance(?:\/|$)/, ["vehicleMaintenance.view"]],
    [/^\/driver-management(?:\/|$)/, ["driverManagement.view"]],
    [/^\/inbound-outbound\/?$/, ["inboundOutbound.view"]],
    [/^\/warehouse\/?$/, ["warehouse.view"]],
  ];
  return routes.find(([pattern]) => pattern.test(pathname))?.[1] || null;
}
export const canEmployeeAccessPath = (employee, pathname) => {
  const required = employeeModuleForPath(pathname);
  return Boolean(
    required?.every((permission) =>
      Array.isArray(permission)
        ? permission.some((key) => canEmployee(employee, key))
        : canEmployee(employee, permission),
    ),
  );
};
export const canEmployeeNavigatePath = (employee, pathname) => {
  if (!employee) return true;
  if (pathname === "/dashboard")
    return (
      canEmployee(employee, "dashboard.view") ||
      canEmployee(employee, "dashboard.employeeConnect.view")
    );
  if (pathname === "/access-management")
    return canEmployee(employee, "accessManagement.employees.view");
  if (pathname === "/human-resources")
    return (
      hrGroups.some((group) =>
        group.pages.some(([path]) =>
          canEmployeeAccessPath(employee, "/human-resources/" + path),
        ),
      ) || canEmployee(employee, "humanResources.view")
    );
  if (pathname === "/trip-dashboard")
    return (
      canEmployee(employee, "orderManagement.dashboard.view") ||
      canEmployee(employee, "orderManagement.orders.view")
    );
  if (pathname === "/intercartingdash")
    return [
      "intercarting.dashboard.view",
      "intercarting.movementEntry.view",
      "intercarting.vehicleDetails.view",
      "intercarting.dailyLogs.view",
      "intercarting.monthlyLogs.view",
      "intercarting.orders.view",
      "intercarting.inOutReports.view",
      "intercarting.maintenanceReports.view",
      "intercarting.absentReports.view",
    ].some((key) => canEmployee(employee, key));
  if (pathname === "/intercartingdash/ic-accounts")
    return [
      "icAccounts.view",
      "icAccounts.monthlyEntry.view",
      "icAccounts.payments.view",
      "icAccounts.vendorOnboarding.view",
      "icAccounts.customerBilling.view",
      "icAccounts.vendorLedger.view",
      "icAccounts.vehicleMaster.view",
      "icAccounts.history.view",
      "icAccounts.backupNotes.view",
    ].some((key) => canEmployee(employee, key));
  if (pathname === "/ownvehicledetaildash")
    return [
      "ownVehicle.dashboard.view",
      "ownVehicle.vehicleRegistration.view",
      "ownVehicle.fleetAssets.view",
      "ownVehicle.reports.view",
    ].some((key) => canEmployee(employee, key));
  if (pathname === "/tracking")
    return [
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
    ].some((key) => canEmployee(employee, key));
  return canEmployeeAccessPath(employee, pathname);
};
export const trackingModuleForPath = (pathname) => {
  if (/^\/tracking-updates\/?$/.test(pathname)) return "tracking.updates";
  if (/^\/tracking-input\/?$/.test(pathname))
    return "tracking.vehicleAllocation";
  if (/^\/trip-details(?:\/|$)/.test(pathname)) return "tracking.tripDetails";
  if (/^\/vehicle-details(?:\/|$)/.test(pathname))
    return "tracking.vehicleDetails";
  if (/^\/project-movement(?:\/|$)/.test(pathname))
    return "tracking.projectMovement";
  if (/^\/line-movement(?:\/|$)/.test(pathname)) return "tracking.lineMovement";
  if (/^\/crane-(?:vehicles|tracking)(?:\/|$)/.test(pathname))
    return "tracking.craneMovement";
  if (/^\/intercarting-movement(?:\/|$)/.test(pathname))
    return "tracking.intercartingMovement";
  return "tracking.dashboard";
};
export function KeyAccountPermission({ permission, children, any = false }) {
  const employee = useContext(EmployeeAccessContext);
  const keys = Array.isArray(permission) ? permission : [permission];
  const allowed = (key) =>
    employee
      ? canEmployee(employee, "orderManagement." + key)
      : hasActiveMainSession();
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
