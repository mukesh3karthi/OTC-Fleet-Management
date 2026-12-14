import { FileSearch, TriangleAlert, RotateCw } from "lucide-react";

import otcLogo from "../asset/otclogo.jpg";
import "./icaccounts.css";
import "../administration/employee.css";

export function WorkspaceLoader({ fullPage = false, message = "Preparing your workspace...", error, retry, variant = "page" }) {
  return <section className={`workspace-loading ${fullPage ? "workspace-loading-full" : ""}`} role={error ? "alert" : "status"} aria-busy={!error}>
    <div className="workspace-loading-brand">{fullPage && <img src={otcLogo} alt="OTC Groups" />}<span className={error ? "workspace-loading-error" : "workspace-loading-spinner"} aria-hidden="true" /><p>{error || message}</p>{error && retry && <button className="employee-button" onClick={retry}>Retry</button>}</div>
    {!error && !fullPage && <div className="workspace-loading-structure" aria-hidden="true">
      <ICAccountsSkeleton page="Dashboard" variant="cards" />
      {variant === "dashboard" && <div className="ica-skeleton-charts"><div className="ica-skeleton ica-skeleton-chart" /><div className="ica-skeleton ica-skeleton-chart" /></div>}
      <div className="ica-table-wrap"><table><tbody><ICAccountsSkeleton variant="rows" columns={variant === "orders" ? 8 : 5} rows={5} /></tbody></table></div>
    </div>}
  </section>;
}
const headers = {
  "Vendor Ledger": ["Vendor", "Vehicles", "Payable", "Paid", "Outstanding"],
  "Vehicle Master": ["Vehicle Number", "Vehicle Type", "Vendor", "Customer", "Site", "Hire Amount", "Period", "Status"],
  "Month-wise History": ["Month", "Net Payable", "Paid", "Outstanding"],
  Payments: ["Vendor", "Vehicles", "Net payable", "Paid", "Outstanding", "Status", "Action"],
  "Monthly Entry": ["Vehicle / Vendor", "Type", "Customer", "Site", "Billing Period", "Monthly hire", "Days on Hire", "Working days", "Breakdown", "Net payable"],
};
export function ICButtonBusy({ label }) {
  return <><span className="ica-button-spinner" aria-hidden="true" />{label}</>;
}
export function ICState({ error, message, retry }) {
  const Icon = error ? TriangleAlert : FileSearch;
  return <div className={"ica-content-state" + (error ? " is-error" : "")} role={error ? "alert" : "status"}><Icon size={20} aria-hidden="true" /><span>{message || (error ? "Unable to load records. Please retry." : "No records found.")}</span>{retry && <button type="button" onClick={retry}><RotateCw size={13} />Retry</button>}</div>;
}
export default function ICAccountsSkeleton({ page = "Vendor Ledger", variant = "page", columns = 5, rows = 5, sections = 3 }) {
  if (variant === "rows") return <>{Array.from({length: rows}, (_, i) => <tr className="ica-skeleton-row" key={i} aria-hidden="true">{Array.from({length: columns}, (_, j) => <td key={j}><span className={"ica-skeleton ica-skeleton-line" + (j === columns - 1 ? " ica-skeleton-short" : "")} /></td>)}</tr>)}</>;
  if (variant === "form") return <div className="ica-skeleton-form" role="status" aria-label="Loading form" aria-busy="true">{Array.from({length: sections}, (_, i) => <section key={i}><span className="ica-skeleton ica-skeleton-line ica-skeleton-short" /><div>{Array.from({length: 4}, (_, j) => <span className="ica-skeleton ica-skeleton-input" key={j} />)}</div></section>)}</div>;
  const cards = page === "Dashboard" ? 6 : page === "Payments" ? 4 : page === "Month-wise History" ? 3 : 0;
  if (variant === "cards") return <div className="ica-skeleton-cards" style={{"--skeleton-columns": cards === 6 ? 3 : cards}} role="status" aria-label="Loading financial summary" aria-busy="true">{Array.from({length:cards},(_,i)=><div className="ica-skeleton-card" key={i}><span className="ica-skeleton ica-skeleton-line"/><span className="ica-skeleton ica-skeleton-value"/></div>)}</div>;
  const labels = headers[page];
  return <div className="ica-skeleton-page" role="status" aria-label={"Loading " + page} aria-busy="true">
    {cards > 0 && <div className="ica-skeleton-cards" style={{"--skeleton-columns": cards === 6 ? 3 : cards}}>{Array.from({length: cards}, (_, i) => <div className="ica-skeleton-card" key={i}><span className="ica-skeleton ica-skeleton-line" /><span className="ica-skeleton ica-skeleton-value" /></div>)}</div>}
    {page === "Dashboard" ? <><div className="ica-skeleton-charts"><div className="ica-skeleton ica-skeleton-chart" /><div className="ica-skeleton ica-skeleton-chart" /></div><div className="ica-skeleton ica-skeleton-chart" /></> : page === "Backup & Notes" ? <ICAccountsSkeleton variant="form" sections={2} /> : <>
      <div className="ica-skeleton-toolbar"><span className="ica-skeleton ica-skeleton-input" /><span className="ica-skeleton ica-skeleton-input" /></div>
      <div className="ica-table-wrap"><table><thead><tr>{(labels || Array.from({length: columns}, () => "")).map((label, i) => <th key={i}>{label || <span className="ica-skeleton ica-skeleton-line" />}</th>)}</tr></thead><tbody><ICAccountsSkeleton variant="rows" columns={labels?.length || columns} rows={rows} /></tbody><tfoot><ICAccountsSkeleton variant="rows" columns={labels?.length || columns} rows={1} /></tfoot></table></div>
    </>}
  </div>;
}
