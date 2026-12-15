import React, { useContext, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import { ArrowRight, Calendar, Car, ClipboardList, Truck, Download, Search } from "lucide-react";
import "./intercarting.css";
import {
  EmployeeAccessContext,
  canEmployeeAccessPath,
  canEmployeeAction,
} from "../administration/administrationAccess";

const API_BASE_URL = (import.meta.env.VITE_API_URL || "http://localhost:5000").replace(/\/+$/, "");
const VEHICLES_URL = `${API_BASE_URL}/api/intercarting`;
const pages = [
  { icon: Car, title: "Vehicle Details", description: "Vehicle registration, documents and current status.", label: "Vehicle Details", path: "/intercartingdash/intercarting/vehicle-details" },
  { icon: ClipboardList, title: "Daily Logs", description: "Daily distance, diesel, attendance and driver records.", label: "Review Logs", path: "/intercartingdash/intercarting/daily-logs" },
  { icon: Calendar, title: "Monthly Logs", description: "Monthly vehicle utilization and operational reports.", label: "View Reports", path: "/intercartingdash/intercarting/monthly-logs" },
  { icon: Truck, title: "Intercarting Orders", description: "Customer orders and intercarting movement progress.", label: "View Orders", path: "/intercartingdash/intercarting/intercarting-orders" },
];
const clean = (value) => String(value ?? "").trim();
const key = (value) => clean(value).toLowerCase();
const csvCell = (value) => {
  let text = String(value ?? "");
  if (/^[\s]*[=+@-]/.test(text)) text = "'" + text;
  return '"' + text.replace(/"/g, '""') + '"';
};

export default function Intercarting() {
  const employee = useContext(EmployeeAccessContext);
  const navigate = useNavigate();
  const [vehicles, setVehicles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [siteFilter, setSiteFilter] = useState("");
  const [details, setDetails] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    const token = localStorage.getItem("token");
    axios.get(VEHICLES_URL, {
      signal: controller.signal,
      timeout: 20000,
      withCredentials: true,
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    }).then(({ data }) => {
      const records = Array.isArray(data) ? data : data?.vehicles || data?.data || [];
      setVehicles(Array.isArray(records) ? records : []);
      setError("");
    }).catch((requestError) => {
      if (requestError.code !== "ERR_CANCELED") {
        setError(requestError.response?.data?.message || "Unable to load fleet data.");
      }
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, []);

  const matrix = useMemo(() => {
    const vendors = new Map();
    const sites = new Map();
    const seen = new Set();
    vehicles.forEach((vehicle, index) => {
      if ([vehicle.status, vehicle.vehicleStatus].some(s => ["released", "replaced"].includes(key(s)))) return;
      const id = key(vehicle.vehicleNumber).replace(/\s+/g, "") || String(vehicle._id ?? vehicle.id ?? `row-${index}`);
      if (seen.has(id)) return;
      seen.add(id);
      const vendor = clean(vehicle.vendorName) || clean(vehicle.transportProvider) || "Unassigned Vendor";
      const site = clean(vehicle.siteName) || "Unassigned Site";
      const vk = key(vendor), sk = key(site);
      if (!sites.has(sk)) sites.set(sk, site);
      if (!vendors.has(vk)) vendors.set(vk, { name: vendor, cells: new Map() });
      const row = vendors.get(vk);
      if (!row.cells.has(sk)) row.cells.set(sk, []);
      row.cells.get(sk).push(vehicle);
    });
    return { sites: [...sites].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name)), vendors: [...vendors.values()] };
  }, [vehicles]);

  const visible = useMemo(() => {
    const sites = matrix.sites.filter(s => !siteFilter || s.id === siteFilter);
    const rows = matrix.vendors.filter(v => key(v.name).includes(key(search))).map(v => ({ ...v, total: sites.reduce((sum, s) => sum + (v.cells.get(s.id)?.length || 0), 0) })).filter(v => v.total > 0).sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
    const totals = sites.map(s => rows.reduce((sum, v) => sum + (v.cells.get(s.id)?.length || 0), 0));
    return { sites, rows, totals, total: totals.reduce((a, b) => a + b, 0) };
  }, [matrix, search, siteFilter]);
  const availablePages = employee
    ? pages.filter((page) => {
        if (page.path.endsWith("/vehicle-details")) return true;
        if (
          page.path.endsWith("/daily-logs") ||
          page.path.endsWith("/monthly-logs")
        )
          return canEmployeeAction(
            employee,
            "intercarting.dailyLogs",
            "view",
          );
        if (page.path.endsWith("/intercarting-orders"))
          return canEmployeeAccessPath(employee, page.path);
        return false;
      })
    : pages;

  const download = () => {
    const records = [["Vendor Name", ...visible.sites.map(s => s.name), "Total"], ...visible.rows.map(v => [v.name, ...visible.sites.map(s => v.cells.get(s.id)?.length || 0), v.total]), ["Grand Total", ...visible.totals, visible.total]];
    const blob = new Blob(["\uFEFF", records.map(r => r.map(csvCell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url; link.download = "intercarting-vendor-site-allocation.csv";
    document.body.appendChild(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <main className="fleet-page">
      <header className="fleet-header">
        <span className="fleet-title-line" aria-hidden="true" />
        <div className="fleet-heading-content">
          <h1>Intercarting Vehicle Overview</h1>
          <p>Manage vehicle registrations, daily logs, monthly reports and customer movements.</p>
        </div>
      </header>
      <section
        className="fleet-card-grid"
        aria-label="Intercarting pages"
        style={{ "--fleet-card-count": availablePages.length }}
      >
        {availablePages.map(({ icon: Icon, ...page }) => (
          <article className="fleet-feature-card" key={page.path}>
            <div className="fleet-icon-box"><Icon size={23} aria-hidden="true" /></div>
            <h2>{page.title}</h2>
            <p>{page.description}</p>
            <button type="button" className="fleet-card-link" onClick={() => navigate(page.path)}>{page.label}<ArrowRight size={16} aria-hidden="true" /></button>
          </article>
        ))}
      </section>
      <section className="fleet-chart-card fleet-matrix-card" aria-label="Vendor and site allocation">
        <div className="fleet-chart-top">
          <div><h2>Vendor &amp; Site Allocation</h2><p>Current fleet distribution by vendor and site</p></div>
          <div className="fleet-matrix-tools">
            <label className="fleet-matrix-search"><Search size={14} aria-hidden="true" /><input aria-label="Search vendor" placeholder="Search vendor..." value={search} onChange={e => setSearch(e.target.value)} /></label>
            <select aria-label="Filter site" value={siteFilter} onChange={e => setSiteFilter(e.target.value)}><option value="">All Sites</option>{matrix.sites.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
            {(!employee || canEmployeeAction(employee, "intercarting", "export")) && <button type="button" className="fleet-matrix-export" onClick={download} disabled={loading || !!error || !visible.rows.length}><Download size={14} /> Export CSV</button>}
          </div>
        </div>
        {error ? <p className="fleet-error" role="alert">{error}</p> : loading ? <p className="fleet-loading">Loading vendor and site allocation…</p> : (
          <div className="fleet-matrix-scroll" tabIndex={0} aria-label="Scrollable allocation table">
            <table className="fleet-matrix-table">
              <thead><tr><th scope="col" className="fleet-matrix-vendor">Vendor Name</th>{visible.sites.map(s => <th scope="col" key={s.id}>{s.name}</th>)}<th scope="col" className="fleet-matrix-total">Total</th></tr></thead>
              <tbody>{visible.rows.map(v => <tr key={v.name}><th scope="row" className="fleet-matrix-vendor">{v.name}</th>{visible.sites.map(s => { const list = v.cells.get(s.id) || []; return <td key={s.id}>{list.length ? <button type="button" className="fleet-matrix-count" onClick={() => setDetails({ title: `${v.name} — ${s.name}`, vehicles: list })}>{list.length}</button> : <span className="fleet-matrix-zero">–</span>}</td>; })}<td className="fleet-matrix-total">{v.total}</td></tr>)}{!visible.rows.length && <tr><td colSpan={visible.sites.length + 2}>No matching vehicles found.</td></tr>}</tbody>
              <tfoot><tr><th scope="row" className="fleet-matrix-vendor">Grand Total</th>{visible.totals.map((n, i) => <td key={visible.sites[i].id}>{n}</td>)}<td className="fleet-matrix-total">{visible.total}</td></tr></tfoot>
            </table>
          </div>
        )}
        <div className="fleet-chart-footer fleet-matrix-footer"><span>{visible.rows.length} Vendors · {visible.sites.length} Sites · {visible.total} Vehicles</span><span>Scroll to view all sites</span></div>
      </section>
      {details && <div className="fleet-matrix-overlay" onClick={() => setDetails(null)}><section role="dialog" aria-modal="true" aria-label={details.title} className="fleet-matrix-dialog" onClick={e => e.stopPropagation()} onKeyDown={e => { if (e.key === "Escape") setDetails(null); }}><header><h2>{details.title}</h2><button autoFocus type="button" onClick={() => setDetails(null)}>Close</button></header><div className="fleet-matrix-detail-scroll"><table className="fleet-matrix-detail-table"><thead><tr><th>Vehicle Number</th><th>Vehicle Type</th><th>Status</th></tr></thead><tbody>{details.vehicles.map((v, i) => <tr key={v._id ?? v.id ?? i}><td>{v.vehicleNumber || "–"}</td><td>{v.vehicleType || "–"}</td><td>{v.status || "–"}</td></tr>)}</tbody></table></div></section></div>}
    </main>
  );
}
