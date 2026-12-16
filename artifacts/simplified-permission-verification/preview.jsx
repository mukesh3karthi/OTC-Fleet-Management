import React from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Routes, Route, useLocation } from "react-router-dom";
import axios from "axios";
import registry from "./registry.json";
import { majorPermissions, planMajorPermissionChange } from "/src/administration/simplifiedEmployeePermissions.js";
import { AdministrationContext } from "/src/administration/administrationAccess.js";
import "/src/css/sidebar.css";
import "/src/administration/employee.css";

const initial = ["intercarting.dailyLogs.view", "intercarting.dailyLogs.edit", "icAccounts.payments.view", "icAccounts.payments.add", "tracking.updates.view"];
const entryPaths = ["/dashboard", "/employee-connect", "/intercartingdash", "/intercartingdash/intercarting", "/intercartingdash/ic-accounts", "/trip-dashboard", "/trip-dashboard/key-account", "/trip-dashboard/traffic-management", "/trip-dashboard/approval-management", "/tracking", "/tracking-updates", "/ownvehicledetaildash", "/ownvehicledetaildash/ownvehicledetails", "/assets", "/vehicle-documents", "/human-resources/dashboard", "/access-management/employee-login"];
const query = new URLSearchParams(location.search);
if (query.has("major")) sessionStorage.setItem("fixture-major", query.get("major"));
const key = sessionStorage.getItem("fixture-major") || "movementEntry";
const employee = { id: "fixture", employeeCode: "TEST001", employeeName: "Permission Test Employee", designation: "Coordinator", department: "Test", roleStatus: "Active", accountStatus: "Active", mustChangePassword: false, permissionSource: "individual", effectivePermissions: [...planMajorPermissionChange(registry, new Set(), [majorPermissions.find(item => item.key === key)], "select").next] };
const record = { ...employee, permissions: initial, effectivePermissions: initial, accessStatus: "Configured", credentialStatus: "Created", loginStatus: "Active", employmentStatus: "Active", version: 1 };
const session = () => ({ success: true, employee, expiresAt: new Date(Date.now() + 3600000).toISOString(), idleExpiresAt: new Date(Date.now() + 1800000).toISOString() });
const requests = [];
window.fixtureRequests = requests;
window.fetch = async (url, options) => {
  requests.push({ transport: "fetch", url: String(url), method: options?.method || "GET" });
  if (String(url).endsWith("/session") || String(url).endsWith("/activity")) return new Response(JSON.stringify(session()), { status: 200 });
  if (String(url).endsWith("/logout")) return new Response(JSON.stringify({ success: true }), { status: 200 });
  throw new Error("No live API calls allowed in verification fixture: " + url);
};
axios.defaults.adapter = async config => {
  requests.push({ transport: "axios", url: config.url, method: config.method });
  let data;
  if (config.method === "put") {
    window.fixtureSaved = JSON.parse(config.data);
    data = { success: true, unchanged: false };
  } else if (config.url?.endsWith("/history")) data = { history: [] };
  else if (config.url === "/fixture") data = { employee: record, configured: true, directPermissions: initial, registry };
  else data = { employees: [record], registry, total: 1, page: 1, limit: 50, stats: { totalEmployees: 1, accessConfigured: 1, legacyRoleAccess: 0, accessPending: 0, inactiveEmployees: 0 }, departments: ["Test"], designations: ["Coordinator"], employeeStatuses: ["Active"] };
  return { data, status: 200, statusText: "OK", headers: {}, config };
};
const { default: EmployeePermissions } = await import("/src/administration/EmployeePermissions.jsx");
const { default: EmployeeSession, EmployeeProvider } = await import("/src/administration/EmployeeSession.jsx");
const { default: Toast } = await import("/src/icaccounts/ICAccountsToast.jsx");
function Content() { const { pathname } = useLocation(); return <section className="content"><h1>Authorized: {pathname}</h1><p>Verified employee: {employee.employeeName}</p></section>; }
function Fixture() {
  if (location.pathname === "/__permission-editor") return <AdministrationContext.Provider value={{ permissions: { accessManagement: true } }}><Toast><div className="administration-page employee-page" style={{ padding: 24 }}><EmployeePermissions /></div></Toast></AdministrationContext.Provider>;
  return <><div style={{ position: "fixed", bottom: 0, right: 0, zIndex: 10000, background: "white", padding: 8, maxWidth: "70vw" }}><label>Test major permission <select aria-label="Test major permission" value={key} onChange={event => { const index = majorPermissions.findIndex(item => item.key === event.target.value); location.href = entryPaths[index] + "?major=" + event.target.value; }}>{majorPermissions.filter(item => !item.administratorOnly).map(item => <option key={item.key} value={item.key}>{item.name}</option>)}</select></label><a href="/__permission-editor">Permission editor</a></div><EmployeeProvider><Routes><Route path="*" element={<EmployeeSession />}><Route path="*" element={<Content />} /></Route></Routes></EmployeeProvider></>;
}
createRoot(document.getElementById("root")).render(<BrowserRouter><Fixture /></BrowserRouter>);
