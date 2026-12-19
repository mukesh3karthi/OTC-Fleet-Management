import React, { useContext, useEffect, useRef, useState } from "react";
import axios from "axios";
import { ArrowLeft } from "lucide-react";
import { EmployeeAccessContext } from "../administration/administrationAccess";
import { allowedIssueTypes, loadIssueReports, filterIssueRows, issueReportHeaders as headers, issueReportValues as values, issueReportCsv } from "./issueReport";
import { API_URL, API_OPTIONS } from "./intercartingVehicleShared";
import "./vehicledetails.css";

const MaintenanceAbsentReport = ({ onBack }) => {
  const employee = useContext(EmployeeAccessContext);
  const viewTypes = allowedIssueTypes(employee).map(item => item.type);
  const canExport = allowedIssueTypes(employee, "export").length > 0;
  const requestId = useRef(0);
  const [rows, setRows] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [type, setType] = useState("");
  const [status, setStatus] = useState("");
  const [site, setSite] = useState("");
  const [query, setQuery] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const refresh = async () => {
    const currentRequest = ++requestId.current;
    setBusy(true); setError(""); setRows([]);
    try {
      const issues = await loadIssueReports(employee, item => axios.get(`${API_URL}/issues?report=${item.report}`, {
        ...API_OPTIONS,
        headers: {
          ...API_OPTIONS.headers,
          "X-Employee-Module": item.module,
        },
      }));
      if (currentRequest === requestId.current) setRows(issues);
    }
    catch (e) { if (currentRequest === requestId.current) setError(e.response?.data?.message || "Unable to load report."); }
    finally { if (currentRequest === requestId.current) setBusy(false); }
  };
  useEffect(() => { refresh(); return () => { requestId.current++; }; }, [employee]);
  const visibleRows = rows.filter(row => viewTypes.includes(row.type));
  const filtered = filterIssueRows(visibleRows, { type, status, site, from, to, query });
  const download = () => {
    if (!canExport) return;
    const blob = new Blob([issueReportCsv(filtered, employee)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = url; a.download = "Intercarting-Issue-Report.csv"; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return <main className="vehicle-page inout-page vehicle-daily-report issue-register">
    <div className="vehicle-breadcrumb">Fleet Management / Intercarting / Maintenance &amp; Absent Reports</div>
    <header className="vehicle-header inout-page-header"><div className="vehicle-title-section"><button className="vehicle-back-button" onClick={onBack}><ArrowLeft size={20} /></button><div><h1>Maintenance &amp; Absent Report</h1><p className="vehicle-header-subtitle">Intercarting vehicle issue register</p></div></div><div className="vehicle-header-actions"><button className="inout-refresh-btn" onClick={refresh} disabled={busy}>Refresh</button>{canExport && <button className="register-btn" onClick={download}>Download CSV</button>}</div></header>
    <div className="issue-filters"><label>From<input type="date" value={from} onChange={e => setFrom(e.target.value)} /></label><label>To<input type="date" value={to} onChange={e => setTo(e.target.value)} /></label><label>Site<select value={site} onChange={e => setSite(e.target.value)}><option value="">All sites</option>{[...new Set(visibleRows.map(r => r.site).filter(Boolean))].sort().map(s => <option key={s}>{s}</option>)}</select></label><label>Issue<select value={type} onChange={e => setType(e.target.value)}><option value="">All types</option>{viewTypes.map(issueType => <option key={issueType}>{issueType}</option>)}</select></label><label>Status<select value={status} onChange={e => setStatus(e.target.value)}><option value="">All statuses</option><option>Open</option><option>Closed</option></select></label><label>Search<input value={query} onChange={e => setQuery(e.target.value)} placeholder="Vehicle, transporter, remarks" /></label></div>
    {error && <div className="vehicle-page-error">{error}</div>}
    <div className="issue-sheet"><table><thead><tr><th colSpan={10} className="issue-sheet-title">Intercarting Vehicle Breakdown &amp; Absent Reports</th></tr><tr>{headers.map(h => <th key={h}>{h}</th>)}</tr></thead><tbody>{busy ? <tr><td colSpan={10}>Loading...</td></tr> : !filtered.length ? <tr><td colSpan={10}>No records found</td></tr> : filtered.map((r, i) => <tr key={`${r.vehicleId}-${r.key}`}>{values(r, i).map((v, k) => <td key={k} className={k === 7 ? (r.status === "Closed" ? "issue-closed" : "issue-open") : ""}>{v ?? "-"}</td>)}</tr>)}</tbody></table></div><div className="issue-footer">Showing {filtered.length} of {visibleRows.length} records</div>

  </main>;
};

export default MaintenanceAbsentReport;
