import { useEmployeeAction } from "../administration/administrationAccess";
﻿import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Building2, Calendar, Eye, Mail, Pencil, Plus, X } from "lucide-react";
import { icAccountsApi, useAccountsResource } from "./icAccountsApi";
import { useICAccountsToast } from "./ICAccountsToast";
import ICAccountsSkeleton, { ICButtonBusy, ICState } from "./ICAccountsSkeleton";

export default function CustomerBilling() {
  const allowed = useEmployeeAction("icAccounts.customerBilling");
  const resource = useAccountsResource("/customer-billing");
  const rows = resource.data?.customers || [];
  const loading=resource.loading, error=resource.error;
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState("");
  const [modal, setModal] = useState(null);
  const dialog = useRef(null);
  const saveGate = useRef(false);
  const notify = useICAccountsToast();
  const mode = modal?.mode;
  useEffect(() => {
    if (!mode) return;
    const node = dialog.current;
    node.showModal();
    return () => node.close();
  }, [mode]);
  const available = rows.filter(row => !row.configured);
  const filtered = rows.filter(row => [row.customerName, row.email].some(value => String(value || "").toLowerCase().includes(search.toLowerCase())));
  const open = (row, nextMode) => setModal({mode: nextMode, form: {...row, email: row?.email || "", customerName: row?.customerName || "", startDay: row?.startDay ?? 1, endDay: row?.endDay ?? 0, billingMonthBasis: row?.billingMonthBasis ?? (row?.customerName?.trim().toLowerCase() === "suzlon" ? "Ending Month" : "Starting Month")}});
  const set = (field, value) => setModal(old => ({...old, form: {...old.form, [field]: value}}));
  async function save(event) {
    event.preventDefault();
    if (saveGate.current || mode === "view" || !allowed("edit")) return;
    const row = modal.form;
    const email = row.email.trim();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      notify("warning", "Enter a valid customer email");
      return;
    }
    saveGate.current=true;
    setSaving(true);
    try {
      const { data } = await icAccountsApi.put("/customer-billing", {customerName: row.customerName, email, startDay: row.startDay, endDay: row.endDay, billingMonthBasis: row.billingMonthBasis});
      resource.setData(old => ({...old,customers:old.customers.map(r => r.customerName === row.customerName ? {...r,...data.customer,email:data.customer.email || "",configured:true} : r)}));
      notify("success", "Customer billing saved. New monthly entries will use this period.");
      setModal(null);
    } catch (e) { notify("error", e.response?.data?.message || "Unable to save customer billing"); }
    finally { saveGate.current=false; setSaving(false); }
  }
  return <div>
    <div className="vo-toolbar">
      <h2>Customer Billing ({rows.length})</h2>
      <input aria-label="Search customers" placeholder="Search customer or email..." value={search} onChange={e => setSearch(e.target.value)} />
      <button className="vo-primary" disabled={!allowed("edit") || loading || !available.length} onClick={() => open(null, "add")}><Plus size={15} />Add Customer Billing</button>
    </div>
    <p className="vo-billing-help">Customers from Intercarting. Starting Month treats the selected account month as the period's first month; Ending Month treats it as the period's last month. For example, a 16–15 cycle is 16 June–15 July for June with Starting Month and for July with Ending Month. Month End uses the final day of the applicable month; days beyond a month's length use its last day. Changes apply only to newly imported entries; saved periods remain unchanged.</p>
    {error && <ICState error message={error} retry={()=>resource.retry()}/>}
    {resource.refreshing && <div className="ica-refresh-status"><ICButtonBusy label="Refreshing customers..."/></div>}
      <div className="ica-table-wrap"><table><thead><tr><th>Serial Number</th><th>Customer Name</th><th>Email</th><th>Billing Month Basis</th><th>Billing Start Day</th><th>Billing End Day</th><th>Actions</th></tr></thead>
        <tbody>{loading && <ICAccountsSkeleton variant="rows" columns={7}/>}
        {filtered.map((row, index) => <tr key={row.customerName}>
          <td>{index + 1}</td><td>{row.customerName}</td><td>{row.email || "\u2014"}</td><td>{row.billingMonthBasis}</td><td>{row.startDay}</td><td>{row.endDay === 0 ? "Month End" : row.endDay}</td>
          <td><div className="vo-actions"><button aria-label={`View customer billing for ${row.customerName}`} onClick={() => open(row, "view")}><Eye size={16} /></button><button disabled={!allowed("edit")} aria-label={`Edit customer billing for ${row.customerName}`} onClick={() => open(row, "edit")}><Pencil size={16} /></button></div></td>
        </tr>)}</tbody></table>
        {!loading && !error && !filtered.length && <ICState message={rows.length ? "No customers match your search." : "No customers found in Intercarting."}/>}
      </div>
    {modal && createPortal(<dialog ref={dialog} className="vo-modal vo-customer-modal" aria-labelledby="vo-customer-title" onCancel={e => {e.preventDefault(); if (!saving) setModal(null);}}>
      <form onSubmit={save}>
        <header><div className="vo-modal-title"><small>INTERCARTING &middot; IC ACCOUNTS</small><h2 id="vo-customer-title">{mode === "view" ? "View" : mode === "add" ? "Add" : "Edit"} Customer Billing</h2></div><button type="button" aria-label="Close" disabled={saving} onClick={() => setModal(null)}><X size={18} /></button></header>
        <div className="vo-body"><fieldset disabled={saving || mode === "view"}>
          <section className="vo-section"><h3><Building2 size={15} aria-hidden="true" />Customer Details</h3><div className="vo-grid">
            <label className="vo-wide"><span>Customer Name<span className="vo-required"> *</span></span><span className="vo-field"><Building2 size={15} aria-hidden="true" />{mode === "add" ? <select className="vo-customer-select" required value={modal.form.customerName} onChange={e => {
              const row = available.find(r => r.customerName === e.target.value);
              setModal(old => ({...old, form: {...old.form, customerName: e.target.value, email: row?.email || "", startDay: row?.startDay ?? 1, endDay: row?.endDay ?? 0, billingMonthBasis: row?.billingMonthBasis ?? (e.target.value.trim().toLowerCase() === "suzlon" ? "Ending Month" : "Starting Month")}}));
            }}><option value="">Select customer from Intercarting</option>{available.map(row => <option key={row.customerName}>{row.customerName}</option>)}</select> : <input value={modal.form.customerName} readOnly />}</span></label>
            <label className="vo-wide"><span>Customer Email</span><span className="vo-field"><Mail size={15} aria-hidden="true" /><input type="email" maxLength={254} placeholder="Enter customer email (optional)" value={modal.form.email} onChange={e => set("email", e.target.value)} /></span></label>
          </div></section>
          <section className="vo-section"><h3><Calendar size={15} aria-hidden="true" />Billing Period</h3><div className="vo-grid">
            <label><span>Billing Month Basis</span><select value={modal.form.billingMonthBasis} onChange={e => set("billingMonthBasis", e.target.value)}><option>Starting Month</option><option>Ending Month</option></select></label>
            <label><span>Billing Start Day</span><select value={modal.form.startDay} onChange={e => set("startDay", Number(e.target.value))}>{Array.from({length:31}, (_, i) => <option key={i+1} value={i+1}>{i+1}</option>)}</select></label>
            <label><span>Billing End Day</span><select value={modal.form.endDay} onChange={e => set("endDay", Number(e.target.value))}><option value={0}>Month End</option>{Array.from({length:31}, (_, i) => <option key={i+1} value={i+1}>{i+1}</option>)}</select></label>
          </div></section>
        </fieldset></div>
        <footer><button type="button" disabled={saving} onClick={() => setModal(null)}>{mode === "view" ? "Close" : "Cancel"}</button>{mode !== "view" && <button className="vo-primary" disabled={saving}>{saving ? <ICButtonBusy label="Saving..."/> : "Save Customer Billing"}</button>}</footer>
      </form>
    </dialog>, document.body)}
  </div>;
}
