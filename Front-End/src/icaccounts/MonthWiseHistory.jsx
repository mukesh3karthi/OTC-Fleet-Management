import { useRef, useState } from "react";
import { CircleCheck, Download, Hourglass, Wallet } from "lucide-react";
import { useEmployeeAction } from "../administration/administrationAccess";
import { money, vendorTotals, downloadAccountsExcel } from "./icAccountsData";
import { useICAccountsToast } from "./ICAccountsToast";
import ICAccountsSkeleton, { ICButtonBusy, ICState } from "./ICAccountsSkeleton";
import "./monthwisehistory.css";
export default function MonthWiseHistory({all = [], loading}) {
  const [exporting,setExporting]=useState(false);
  const gate=useRef(false);
  const allowed = useEmployeeAction("icAccounts.history");
  const notify=useICAccountsToast();
  const rows=all.map(m=>{const vendors=vendorTotals(m.entries,m.payments);return {month:m.month,label:new Date(m.month+"-01T00:00:00Z").toLocaleDateString("en-GB",{month:"long",year:"numeric",timeZone:"UTC"}),...Object.fromEntries(["net","paid","balance"].map(key=>[key,vendors.reduce((sum,r)=>sum+r[key],0)]))};});
  const total=Object.fromEntries(["net","paid","balance"].map(key=>[key,rows.reduce((sum,r)=>sum+r[key],0)]));
  async function excel(){if(!allowed("export"))return;if(gate.current)return;gate.current=true;setExporting(true);try{await downloadAccountsExcel({title:"Month-wise History",headers:["Month","Net Payable","Paid","Outstanding"],rows:rows.map(r=>[r.label,r.net,r.paid,r.balance]),totals:["Total",total.net,total.paid,total.balance],filename:"ic-accounts-monthly-history.xlsx"});notify("success","Monthly history exported.");}catch(e){notify("error",e.message||"Unable to prepare Excel report.");}finally{gate.current=false;setExporting(false);}}
  return <>
    {loading ? <ICAccountsSkeleton page="Month-wise History" variant="cards"/> : <div className="ica-history-cards">{[["Total Payable","net",Wallet],["Total Paid","paid",CircleCheck],["Outstanding","balance",Hourglass]].map(([label,key,Icon])=><article className="ica-history-card" key={key}><div><span>{label}</span><Icon size={15}/></div><strong className={key==="balance"?"ica-outstanding":""}>{money(total[key])}</strong></article>)}</div>}
    <section className="ica-panel ica-data-panel"><div className="ica-data-toolbar"><span>{loading ? "" : `${rows.length} account months`}</span><button className="ica-primary" disabled={!allowed("export") || loading || exporting || !rows.length} onClick={excel}>{exporting ? <ICButtonBusy label="Preparing Excel..."/> : <><Download size={15}/>Excel</>}</button></div>
      <div className="ica-table-wrap"><table className="ica-data-table"><thead><tr>{["Month","Net Payable","Paid","Outstanding"].map(label=><th key={label}>{label}</th>)}</tr></thead><tbody>{loading ? <ICAccountsSkeleton variant="rows" columns={4}/> : rows.map(r=><tr key={r.month}><td className="ica-medium">{r.label}</td><td className="ica-number">{money(r.net)}</td><td className="ica-number">{money(r.paid)}</td><td className="ica-number ica-outstanding">{money(r.balance)}</td></tr>)}{!loading && !rows.length && <tr><td colSpan={4}><ICState message="No monthly financial records found."/></td></tr>}</tbody><tfoot>{loading ? <ICAccountsSkeleton variant="rows" columns={4} rows={1}/> : <tr><td>Total</td><td className="ica-number">{money(total.net)}</td><td className="ica-number">{money(total.paid)}</td><td className="ica-number ica-outstanding">{money(total.balance)}</td></tr>}</tfoot></table></div>
    </section>
  </>;
}
