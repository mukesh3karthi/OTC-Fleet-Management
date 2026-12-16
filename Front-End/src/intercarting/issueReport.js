import { canEmployeeAction } from "../administration/administrationAccess";

export const issueReportTypes = [
  { type: "Maintenance", report: "maintenance", module: "intercarting.maintenanceReports" },
  { type: "Absent", report: "absent", module: "intercarting.absentReports" },
];
export const allowedIssueTypes = (employee, action = "view") => issueReportTypes.filter(item =>
  !employee || (canEmployeeAction(employee, item.module, "view") && canEmployeeAction(employee, item.module, action)));

export async function loadIssueReports(employee, request) {
  const results = await Promise.all(allowedIssueTypes(employee).map(async item => {
    const { data } = await request(item);
    return (data.issues || []).filter(row => row.type === item.type);
  }));
  return results.flat().sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
}

export const filterIssueRows = (rows, { type = "", status = "", site = "", from = "", to = "", query = "" } = {}) => rows.filter(r =>
  (!type || r.type === type) && (!status || r.status === status) && (!site || r.site === site) &&
  (!from || r.date >= from) && (!to || r.date <= to) &&
  [r.vehicleNumber, r.transporter, r.observation, r.remarks].some(x => String(x || "").toLowerCase().includes(query.toLowerCase())));

export const exportableIssueRows = (rows, employee) => {
  const types = allowedIssueTypes(employee, "export").map(item => item.type);
  return rows.filter(row => types.includes(row.type));
};

export const issueReportHeaders = ["Sl No", "Open Date", "Site", "Veh No", "Transporter", "Issue Type", "Open Remarks", "Status", "Close Date", "Close Remarks"];
const formatIssueDate = value => {
  if (!value || value === "-") return "-";
  const match = String(value).match(/^(\d{4})-(\d{2})-(\d{2})(?:$|T| )/);
  return match ? `${match[3]}-${match[2]}-${match[1]}` : value;
};
export const issueReportValues = (r, i) => [i + 1, formatIssueDate(r.date), r.site, r.vehicleNumber, r.transporter, r.type, r.observation, r.status, formatIssueDate(r.closingDate), r.remarks];
export function issueReportCsv(rows, employee) {
  const escapeCell = v => { let s = String(v ?? ""); if (/^[=+@-]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
  return "\uFEFF" + [issueReportHeaders, ...exportableIssueRows(rows, employee).map(issueReportValues)].map(r => r.map(escapeCell).join(",")).join("\r\n");
}
