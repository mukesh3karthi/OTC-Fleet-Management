import { useEffect, useMemo, useState } from "react";
import { Search, RotateCcw, RefreshCw, TriangleAlert } from "lucide-react";
import { useAccountsResource } from "./icAccountsApi";
import { useICAccountsToast } from "./ICAccountsToast";
import { money, getMonthVehicles } from "./icAccountsData";
import ICAccountsSkeleton, { ICButtonBusy, ICState } from "./ICAccountsSkeleton";
import "./vehiclemaster.css";
export default function VehicleMaster({month, onCountChange}) {
  const {data,error,loading,refreshing,retry} = useAccountsResource("/vehicles");
  const notify = useICAccountsToast();
  useEffect(()=>{if(error)notify("error",error);},[error,notify]);
  const [search,setSearch] = useState("");
  const [filters,setFilters] = useState({vendorName:"",customerName:"",siteName:"",status:""});
  const vehicles = data?.vehicles;
  const model = useMemo(()=>getMonthVehicles(vehicles || [],month),[vehicles,month]);
  const rows = model.rows;
  useEffect(()=>{
    if(onCountChange) onCountChange({month,total:vehicles ? model.total : null,missing:model.missing.length});
  },[month,vehicles,model,onCountChange]);
  const optionCounts = useMemo(()=>Object.fromEntries(["vendorName","customerName","siteName","status"].map(key=>{const counts=new Map();for(const row of rows){if(row[key]) counts.set(row[key],(counts.get(row[key]) || 0)+1);}return [key,counts];})),[rows]);
  const filtered = rows.filter(v=>Object.entries(filters).every(([key,value])=>!value || v[key]===value) && [v.vehicleNumber,v.vehicleType,v.vendorName,v.customerName,v.siteName].some(x=>String(x||"").toLowerCase().includes(search.toLowerCase())));
  return <section className="ica-panel ica-data-panel ica-vehicle-master">
    {loading ? <div className="ica-skeleton-toolbar" aria-label="Loading vehicle filters" role="status">{[0,1,2,3,4].map(i=><span key={i} className="ica-skeleton ica-skeleton-input"/>)}</div> : <>
    <div className="ica-data-toolbar"><label className="ica-search-field"><Search size={15} aria-hidden="true"/><input aria-label="Search vehicles" placeholder="Search vehicle, vendor, customer or site" value={search} onChange={e=>setSearch(e.target.value)} disabled={loading}/></label><div className="ica-vehicle-counts" aria-label="Selected account month vehicle counts"><span title={model.missing.length ? "Verified overlaps only; review incomplete records" : "Vehicles overlapping the selected month"}>Total <b>{model.total}</b></span><span>Active <b>{model.active}</b></span><span>Released <b>{model.released}</b></span></div>
    {!!model.missing.length && <details className="ica-vehicle-data-warning"><summary><TriangleAlert size={13} aria-hidden="true"/>{model.missing.length} incomplete</summary><div><strong>Excluded from verified month-wise counts</strong><ul>{model.missing.map((item,index)=><li key={index}><b>{item.vehicle}</b>: {item.reason}</li>)}</ul></div></details>}<button onClick={()=>retry()} disabled={refreshing || loading}>{refreshing ? <ICButtonBusy label="Refreshing..."/> : <><RefreshCw size={14}/>Refresh</>}</button></div>
    <div className="ica-data-filters">
      {[["vendorName","Vendor"],["customerName","Customer"],["siteName","Site"],["status","Status"]].map(([key,label])=><label key={key}><span>{label}</span><select aria-label={label} value={filters[key]} disabled={loading} onChange={e=>setFilters(old=>({...old,[key]:e.target.value}))}><option value="">All {label === "Status" ? "Statuses" : label + "s"} ({model.total})</option>{[...new Set([...optionCounts[key].keys(), ...(key === "status" ? ["Active","Released"] : []), ...(filters[key] ? [filters[key]] : [])])].sort().map(value=><option key={value} value={value}>{value} ({optionCounts[key].get(value) || 0})</option>)}</select></label>)}
      <button onClick={()=>{setSearch("");setFilters({vendorName:"",customerName:"",siteName:"",status:""});}}><RotateCcw size={14}/>Clear Filters</button><span>{!loading && `${filtered.length} of ${model.total} vehicles${model.missing.length ? " (verified)" : ""}`}</span>
    </div>
    </>}
    {error && <ICState error message={error} retry={()=>retry()}/>}
    <div className="ica-table-wrap"><table className="ica-data-table ica-vehicle-table"><thead><tr>{["Vehicle Number","Vehicle Type","Vendor","Customer","Site","Hire Amount","Period","Status"].map(label=><th key={label}>{label}</th>)}</tr></thead><tbody>
      {loading ? <ICAccountsSkeleton variant="rows" columns={8}/> : filtered.map(v=><tr key={v._id}><td className="ica-medium">{v.vehicleNumber || "\u2014"}</td><td>{v.vehicleType || "\u2014"}</td><td>{v.vendorName || "\u2014"}</td><td>{v.customerName || "\u2014"}</td><td>{v.siteName || "\u2014"}</td><td className="ica-number">{v.hireAmount == null ? "\u2014" : money(v.hireAmount)}</td><td>{v.period || "\u2014"}</td><td><span title={"Status as of " + model.to} className={"ica-status-dot " + (v.status === "Active" ? "is-active" : "is-muted")}>{v.status || "\u2014"}</span></td></tr>)}
      {!loading && !error && !filtered.length && <tr><td colSpan={8}><ICState message={rows.length ? "No vehicles match your filters." : "No verified vehicle hire periods overlap this account month."}/></td></tr>}
    </tbody></table></div>
  </section>;
}
