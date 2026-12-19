import { useICAccountsToast } from "./ICAccountsToast";
import { lazy, Suspense, useState, useEffect, useCallback, useRef, useContext } from "react";
import { Routes, Route, Navigate, useLocation } from "react-router-dom";
import { LockKeyhole } from "lucide-react";
import Navbar from "../component/Navbar";
import ICAccountsSidebar from "./ICAccountsSidebar";
import { EmployeeAccessContext, EmployeeSessionContext, canEmployee, canEmployeeAction } from "../administration/administrationAccess";
import { icAccountsApi, clearAccountsRequests, getAccountsData, peekAccountsData, isAccountsRequestCanceled, isICAccountsSessionExpired, useAccountsResource } from "./icAccountsApi";
import { vendorTotals } from "./icAccountsData";
import "./icaccounts.css";
import ICAccountsSkeleton, { ICButtonBusy, ICState, WorkspaceLoader } from "./ICAccountsSkeleton";
const ICDashboard = lazy(() => import("./ICDashboard"));
const MonthlyEntry = lazy(() => import("./MonthlyEntry"));
const Payments = lazy(() => import("./Payments"));
const VendorLedger = lazy(() => import("./VendorLedger"));
const VendorOnboarding = lazy(() => import("./VendorOnboarding"));
const VehicleMaster = lazy(() => import("./VehicleMaster"));
const MonthWiseHistory = lazy(() => import("./MonthWiseHistory"));
const BackupNotes = lazy(() => import("./BackupNotes"));
export default function ICAccounts() {
 const employee = useContext(EmployeeAccessContext);
 return employee
  ? <ICAccountsContent key={JSON.stringify([employee.id, employee.effectivePermissions])} />
  : <AdminAccountsEntry />;
}
// Verify the central admin session before mounting financial data screens.
// This is not an additional login; the existing Main Login JWT is reused.
function AdminAccountsEntry() {
 const [ready, setReady] = useState(false);
 const [error, setError] = useState("");
 const [attempt, setAttempt] = useState(0);
 useEffect(() => {
  let active = true;
  setReady(false);
  setError("");
  clearAccountsRequests();
  const controller = new AbortController();
  icAccountsApi.get("/auth/session", { signal: controller.signal }).then(({data}) => {
   if (!data.success || data.user?.role !== "admin") throw new Error("Unable to verify administrator access.");
   if (active) setReady(true);
  }).catch(e => {
   if (active && !isAccountsRequestCanceled(e) && e.response?.status !== 401)
    setError(e.response?.data?.message || "Unable to verify your session. Please retry.");
  });
  return () => { active = false; controller.abort(); clearAccountsRequests(); };
 }, [attempt]);
 if (!ready) return <WorkspaceLoader fullPage message="Verifying your session..." error={error} retry={() => setAttempt(n => n + 1)} />;
 return <ICAccountsContent />;
}
function ICAccountsContent() {
 const employee = useContext(EmployeeAccessContext);
 const session = useContext(EmployeeSessionContext);
 const overview = useAccountsResource("/overview", { enabled: Boolean(employee && canEmployee(employee, "icAccounts.view")) });
 const financialReports = !employee || ["vendorLedger", "history"].some(module => canEmployeeAction(employee, "icAccounts." + module, "view"));
 const canReadEntries = !employee || financialReports || ["monthlyEntry", "payments"].some(module => canEmployeeAction(employee, "icAccounts." + module, "view"));
 const canReadPayments = !employee || financialReports || canEmployeeAction(employee, "icAccounts.payments", "view");
 const notify = useICAccountsToast();
 const [vehicleCount,setVehicleCount] = useState(null);
 const [collapsed,setCollapsed] = useState(() => window.innerWidth <= 560);
 const [month,setMonth] = useState(new Date().toISOString().slice(0,7));
 const [all,setAll] = useState(null), [error,setError] = useState(""), [notes,setNotes] = useState("");
 const pending = useRef(new Map());
 const versions = useRef(new Map());
 const [refreshing,setRefreshing] = useState(0);
 const [initialLoading,setInitialLoading] = useState(true);
 const hasData = useRef(false);
 const reload = useCallback((options = {}) => {
  const target = options.month;
  const key = target ? target + (options.payments ? ":payments" : ":entries") : "initial";
  if(pending.current.has(key)) return pending.current.get(key);
  const version = (versions.current.get(target || "initial") || 0) + 1;
  versions.current.set(target || "initial",version);
  setRefreshing(n => n+1);
  if(!target && !hasData.current) { setInitialLoading(true); setError(""); }
  const request = (async () => {
   const {data} = await getAccountsData("/months");
   const months = target ? data.months.filter(m => m.month === target) : data.months;
   const snapshots = new Map();
   const records = await Promise.all(months.map(async m => {
    snapshots.set(m.month,versions.current.get(m.month));
    const [e,p] = await Promise.all([canReadEntries ? target && options.payments && peekAccountsData(`/months/${m.month}/entries`) || getAccountsData(`/months/${m.month}/entries`) : {data:{entries:[]}}, canReadPayments ? target && options.entries && peekAccountsData(`/months/${m.month}/payments`) || getAccountsData(`/months/${m.month}/payments`) : {data:{payments:[]}}]);
    return {...m,entries:e.data.entries,payments:p.data.payments};
   }));
   if (versions.current.get(target || "initial") !== version) return;
   hasData.current=true;
   setAll(previous => target && previous ? data.months.map(m => records.find(r => r.month === m.month) || previous.find(r => r.month === m.month) || {...m,entries:[],payments:[]}) : records.map(record => versions.current.get(record.month) === snapshots.get(record.month) ? record : previous?.find(old => old.month === record.month) || record));
   setError("");
  })();
  pending.current.set(key,request);
  const done = failure => { if(!target && !isAccountsRequestCanceled(failure)) setInitialLoading(false); pending.current.delete(key); setRefreshing(n => Math.max(0,n-1)); };
  request.then(()=>done(),done);
  return request;
 },[canReadEntries,canReadPayments]);
 const reportLoadError = useCallback(e=>{if(isAccountsRequestCanceled(e) || e.response?.status === 401 || isICAccountsSessionExpired()) return; const message=e.response?.data?.message || (e.code === "ERR_NETWORK" ? "Network connection failed. Please retry." : "Unable to load accounts. Please retry.");setError(message);notify("error",message);},[notify]);
 useEffect(()=>{
  let mounted = true;
  const initialLoad = async () => {
   try { await reload(); }
   catch(e) {
    if(!mounted || isICAccountsSessionExpired()) return;
    if(isAccountsRequestCanceled(e)) {
     // One cancellation-only recovery; genuine API failures still use Retry.
     try { await reload(); }
     catch(next) { if(mounted) reportLoadError(next); }
    } else reportLoadError(e);
   }
  };
  initialLoad();
  return () => { mounted = false; };
 },[reload,reportLoadError]);
 useEffect(()=>{const mq=window.matchMedia("(max-width: 560px)");const change=e=>{if(e.matches)setCollapsed(true);};mq.addEventListener("change",change);return ()=>mq.removeEventListener("change",change);},[]);
 const current=all?.find(m=>m.month===month)||{month,entries:[],payments:[],locked:false,missing:true};
 const props={month,current,all:all||[],reload,setMonth,loading:all===null && initialLoading,loadError:all===null && !!error,vendorRows:vendorTotals(current.entries,current.payments),notes,setNotes};
 const overviewCurrent = overview.data?.months.find(row => row.month === month) || {month,entries:[],payments:[]};
 const overviewProps = employee ? { ...props, all: overview.data?.months || [], current: overviewCurrent,
   vendorRows: vendorTotals(overviewCurrent.entries, overviewCurrent.payments), loading: overview.loading } : props;
 const location=useLocation();
 const employeeIndex = employee ? [
  ["icAccounts.monthlyEntry.view","monthly-entry"],
  ["icAccounts.payments.view","payments"],
  ["icAccounts.vendorOnboarding.view","vendor-onboarding"],
  ["icAccounts.customerBilling.view","vendor-onboarding"],
  ["icAccounts.vendorLedger.view","vendor-ledger"],
  ["icAccounts.vehicleMaster.view","vehicle-master"],
  ["icAccounts.history.view","history"],
  ["icAccounts.backupNotes.view","backup-notes"],
 ].find(([permission]) => canEmployee(employee, permission))?.[1] : null;
 const titles={"":"Dashboard","monthly-entry":"Monthly Entry",payments:"Payments","vendor-onboarding":"Vendor Onboarding","vendor-ledger":"Vendor Ledger","vehicle-master":"Vehicle Master",history:"Month-wise History","backup-notes":"Backup & Notes"};
 const title=titles[location.pathname.split("/ic-accounts")[1]?.replace(/^\//,"").replace(/\/$/,"")||""]||"Dashboard";
 const financialFailure = !!error && !all && !initialLoading && !["Vendor Onboarding","Vehicle Master","Backup & Notes"].includes(title);
 return <div className={`ica-shell ${collapsed ? "ica-collapsed" : ""}`}><Navbar employee={employee} onEmployeeLogout={session?.logout} collapsed={collapsed} toggleSidebar={()=>setCollapsed(v=>!v)}/>{!collapsed&&<button className="ica-overlay" aria-label="Close sidebar" onClick={()=>setCollapsed(true)}/>}<ICAccountsSidebar setCollapsed={setCollapsed}/><main className={`ica-page ${["Vendor Ledger","Vehicle Master","Month-wise History","Backup & Notes"].includes(title) ? "ica-professional-page" : ""}`}>
 {title!=="Monthly Entry"&&title!=="Payments"&&<header className="ica-header"><div><p>INTERCARTING · MONTHLY PAYABLE HIRE</p><h1>{title}{title === "Vehicle Master" && <span className="ica-vehicle-heading-count" title="Vehicles whose verified hire period overlaps the selected account month">{vehicleCount?.month === month && vehicleCount.total !== null ? `${vehicleCount.total}${vehicleCount.missing ? " verified" : ""}` : "\u2014"}</span>}</h1></div>{title!=="Vendor Onboarding"&&<div className="ica-controls"><label htmlFor="ica-month">Month</label><select id="ica-month" value={month} onChange={e=>setMonth(e.target.value)}>{[...new Set([month,...(all||[]).map(m=>m.month)])].sort().reverse().map(m=><option key={m}>{m}</option>)}</select><span className="ica-locked"><LockKeyhole size={13}/>{current.locked?"Locked":"Open"}</span></div>}</header>}
 {financialFailure && ["Monthly Entry","Payments"].includes(title) && <header className="ica-loading-header"><small>INTERCARTING &middot; MONTHLY PAYABLE HIRE</small><h1>{title}</h1></header>}
 {error&&<ICState error message={error} retry={()=>reload().catch(reportLoadError)}/>}
 {all && refreshing > 0 && <div className="ica-refresh-status" role="status"><ICButtonBusy label="Refreshing records..." /></div>}
 <Suspense fallback={<>{["Monthly Entry","Payments"].includes(title) && <header className="ica-loading-header"><small>INTERCARTING &middot; MONTHLY PAYABLE HIRE</small><h1>{title}</h1></header>}<ICAccountsSkeleton page={title}/></>}>{!financialFailure && <Routes><Route index element={employee && !canEmployeeAction(employee,"icAccounts","view") && employeeIndex ? <Navigate to={`/intercartingdash/ic-accounts/${employeeIndex}`} replace/> : employee && overview.error ? <ICState error message={overview.error} retry={overview.retry}/> : <ICDashboard {...overviewProps}/>}/><Route path="monthly-entry" element={<MonthlyEntry {...props}/>}/><Route path="payments" element={<Payments {...props}/>}/><Route path="vendor-onboarding" element={<VendorOnboarding/>}/><Route path="vendor-ledger" element={<VendorLedger {...props}/>}/><Route path="vehicle-master" element={<VehicleMaster {...props} onCountChange={setVehicleCount}/>}/><Route path="history" element={<MonthWiseHistory {...props}/>}/><Route path="backup-notes" element={<BackupNotes {...props}/>}/><Route path="*" element={<Navigate to="/intercartingdash/ic-accounts" replace/>}/></Routes>}</Suspense><footer className="ica-footer">OTC Groups · IC Accounts</footer></main></div>;
}
