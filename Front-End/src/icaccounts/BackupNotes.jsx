import { useRef, useState } from "react";
import { Database, Download, NotebookPen } from "lucide-react";
import { useICAccountsToast } from "./ICAccountsToast";
import { ICButtonBusy } from "./ICAccountsSkeleton";
import { useEmployeeAction, EmployeeAccessContext } from "../administration/administrationAccess";
import { useContext } from "react";
import { icAccountsApi } from "./icAccountsApi";
import "./backupnotes.css";
export default function BackupNotes({all,notes,setNotes,loading,loadError}) {
  const employee = useContext(EmployeeAccessContext);
  const allowed = useEmployeeAction("icAccounts.backupNotes");
  const notify=useICAccountsToast();
  const [downloading,setDownloading]=useState(false);
  const gate=useRef(false);
  async function download(){
    if(gate.current || loading || loadError || !allowed("download"))return;
    gate.current=true;setDownloading(true);
    try {
      const records = employee ? (await icAccountsApi.get("/backup")).data.months : all;
      const backup = await new Response(JSON.stringify(records,null,2), {headers:{"Content-Type":"application/json"}}).blob();
      const url=URL.createObjectURL(backup);
      const link=document.createElement("a");link.href=url;link.download="ic-accounts-backup.json";link.click();
      notify("success","Financial backup generated.");setTimeout(()=>URL.revokeObjectURL(url),1000);
    } catch(e){notify("error",e.message||"Unable to prepare financial backup.");}
    finally {gate.current=false;setDownloading(false);}
  }
  return <div className="ica-backup-sections"><section className="ica-panel ica-backup-section"><h2><Database size={17}/>Financial Records Backup</h2><p>Download the existing IC Accounts monthly financial records as a JSON backup.</p>{loading ? <div className="ica-skeleton ica-skeleton-input" role="status" aria-label="Loading financial records"/> : <button className="ica-primary" disabled={!allowed("download") || downloading || loadError} onClick={download}>{downloading ? <ICButtonBusy label="Downloading..."/> : <><Download size={15}/>Download financial records</>}</button>}</section><section className="ica-panel ica-backup-section"><h2><NotebookPen size={17}/>Account Notes</h2><textarea readOnly={!allowed("editNotes")} rows={7} aria-label="Temporary account notes" placeholder="Write temporary account notes for this session..." value={notes} onChange={e=>setNotes(e.target.value)}/><p className="ica-temporary-note">Notes are temporary and not saved. They are cleared when you leave this accounts session.</p></section></div>;
}
