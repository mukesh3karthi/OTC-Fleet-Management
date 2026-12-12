import { createContext, useContext } from "react";
import axios from "axios";
import { FaCalendarCheck, FaCog, FaMoneyBillWave, FaUsers } from "react-icons/fa";

export const hrGroups = [
  { title: "Employee Management", icon: FaUsers, pages: [
    ["dashboard", "HR Dashboard"], ["employee-master", "Employee Master"],
    ["employee-onboarding", "Employee Onboarding"], ["employee-documents", "Employee Documents"], ["employee-exit", "Employee Exit"],
  ] },
  { title: "Attendance & Leave", icon: FaCalendarCheck, pages: [
    ["daily-attendance", "Daily Attendance"], ["monthly-attendance", "Monthly Attendance"],
    ["leave-management", "Leave Management"], ["holiday-master", "Holiday Master"], ["attendance-correction", "Attendance Correction"],
  ] },
  { title: "Payroll Management", icon: FaMoneyBillWave, pages: [
    ["salary-structure", "Salary Structure"], ["monthly-payroll", "Monthly Payroll"], ["salary-advance", "Salary Advance"],
    ["reimbursement", "Reimbursement"], ["payslips", "Payslips"], ["final-settlement", "Final Settlement"],
  ] },
  { title: "HR Settings", icon: FaCog, pages: [
    ["department-master", "Department Master"], ["designation-master", "Designation Master"],
    ["branch-site-master", "Branch & Site Master"], ["leave-policy", "Leave Policy"], ["payroll-settings", "Payroll Settings"],
  ] },
];

export const accessPages = [
  ["employee-login", "Employee Login"], ["roles-permissions", "Roles & Permissions"],
  ["site-access", "Site Access"], ["login-sessions", "Login Sessions"], ["activity-history", "Activity History"],
];

export const AdministrationContext = createContext(null);
let pendingAccess = null;

export function requestAccess(token) {
  // StrictMode effect replay shares the same in-flight server verification.
  if (pendingAccess?.token === token) return pendingAccess.promise;
  const url = (import.meta.env.VITE_API_URL || "http://localhost:5000").replace(/\/+$/, "") + "/api/auth/administration-access";
  const promise = axios.get(url, {
    headers: { Authorization: "Bearer " + token }, timeout: 15000,
  }).finally(() => {
    if (pendingAccess?.promise === promise) pendingAccess = null;
  });
  pendingAccess = { token, promise };
  return promise;
}

export function useAdministrationAccess() {
  const access = useContext(AdministrationContext);
  return { pending: Boolean(access?.pending), canAccess: (module) => access?.permissions?.[module] === true };
}

