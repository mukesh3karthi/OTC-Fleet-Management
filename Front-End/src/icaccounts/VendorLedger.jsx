import { useRef, useState } from "react";
import { Download, Search } from "lucide-react";
import { useEmployeeAction } from "../administration/administrationAccess";
import { money, downloadAccountsExcel } from "./icAccountsData";
import { useICAccountsToast } from "./ICAccountsToast";
import ICAccountsSkeleton, { ICButtonBusy, ICState } from "./ICAccountsSkeleton";
import "./vendorledger.css";
export default function VendorLedger({ vendorRows = [], month, loading }) {
  const [search,setSearch] = useState("");
  const [exporting,setExporting] = useState(false);
  const exportingRef = useRef(false);
  const allowed = useEmployeeAction("icAccounts.vendorLedger");
  const notify = useICAccountsToast();
  const rows = vendorRows.filter(r => r.vendor.toLowerCase().includes(search.toLowerCase()));
  const totals = rows.reduce((sum,r) => ({vehicles:sum.vehicles+r.vehicles,net:sum.net+r.net,paid:sum.paid+r.paid,balance:sum.balance+r.balance}),{vehicles:0,net:0,paid:0,balance:0});
  async function excel() {
    if (!allowed("export")) return;
    if(exportingRef.current) return;
    exportingRef.current=true;setExporting(true);
    try { await downloadAccountsExcel({title:`Vendor Ledger - ${month}`,headers:["Vendor","Vehicles","Payable","Paid","Outstanding"],rows:rows.map(r=>[r.vendor,r.vehicles,r.net,r.paid,r.balance]),totals:["Total",totals.vehicles,totals.net,totals.paid,totals.balance],filename:`vendor-ledger-${month}.xlsx`});notify("success","Vendor ledger exported."); }
    catch(e){notify("error",e.message || "Unable to prepare Excel report.");}
    finally{exportingRef.current=false;setExporting(false);}
  }
  return <section className="ica-panel ica-data-panel">
    <div className="ica-data-toolbar"><label className="ica-search-field"><Search size={15} aria-hidden="true" /><input aria-label="Search vendors" placeholder="Search vendor..." value={search} onChange={e=>setSearch(e.target.value)} disabled={loading}/></label><span>{loading ? "" : `${rows.length} vendors`}</span><button className="ica-primary" onClick={excel} disabled={!allowed("export") || loading || exporting || !rows.length}>{exporting ? <ICButtonBusy label="Preparing Excel..."/> : <><Download size={15}/>Excel</>}</button></div>
    <div className="ica-table-wrap"><table className="ica-data-table"><thead><tr>{["Vendor","Vehicles","Payable","Paid","Outstanding"].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>
      {loading ? <ICAccountsSkeleton variant="rows" columns={5}/> : rows.map(r=><tr key={r.vendor}><td className="ica-medium">{r.vendor}</td><td className="ica-number">{r.vehicles}</td><td className="ica-number">{money(r.net)}</td><td className="ica-number">{money(r.paid)}</td><td className="ica-number ica-outstanding">{money(r.balance)}</td></tr>)}
      {!loading && !rows.length && <tr><td colSpan={5}><ICState message={search ? "No vendors match your search." : "No vendor records for this month."}/></td></tr>}
    </tbody><tfoot>{loading ? <ICAccountsSkeleton variant="rows" columns={5} rows={1}/> : <tr><td>Total ({rows.length})</td><td className="ica-number">{totals.vehicles}</td><td className="ica-number">{money(totals.net)}</td><td className="ica-number">{money(totals.paid)}</td><td className="ica-number ica-outstanding">{money(totals.balance)}</td></tr>}</tfoot></table></div>
  </section>;
}
