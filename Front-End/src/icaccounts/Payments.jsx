import { useICAccountsToast } from "./ICAccountsToast";
import { icAccountsApi } from "./icAccountsApi";
import { useEmployeeAction } from "../administration/administrationAccess";
import { roundICAccountsMoney } from "./icAccountsData";
import { Fragment, useId, useState, useMemo, useEffect, useRef } from "react";
import {
  Wallet,
  CircleCheck,
  Hourglass,
  TriangleAlert,
  Download,
  Plus,
  X,
  LockKeyhole,
  Unlock,
  ChevronRight,
} from "lucide-react";
import "./payments.css";
import ICAccountsSkeleton, { ICButtonBusy, ICState } from "./ICAccountsSkeleton";

const fmt = (n) =>
  roundICAccountsMoney(n).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const compact = (n) => `₹${fmt(n)}`;
const monthLabel = (m) => (/\d{4}/.test(String(m)) ? String(m) : `${m} 2026`);
export default function Payments({
  month = "Oct",
  vendorRows,
  previousOutstanding,
  current,
  all,
  reload,
  setMonth,
  loading = false,
}) {
  const notify = useICAccountsToast();
  const allowed = useEmployeeAction("icAccounts.payments");
  const period = month;
  const demo = false;
  const source = vendorRows || [];
  const records = (current?.payments || []).map((p) => ({
    ...p,
    id: p._id,
    vendor: p.vendorName,
    month: p.month,
  }));
  const [draft, setDraft] = useState(null);
  const [saving,setSaving] = useState(false);
  const savingRef = useRef(false);
  const [expanded, setExpanded] = useState(null);
  const historyId = useId();
  const toggleHistory = vendor => setExpanded(old => old?.period === period && old.vendor === vendor ? null : {period, vendor});
  const [error, setError] = useState("");
  const [storageError, setStorageError] = useState("");
  const rows = useMemo(
    () =>
      source.map((r) => {
        const paid = records
          .filter((p) => p.month === period && p.vendor === r.vendor)
          .reduce((s, p) => s + p.amount, 0);
        return { ...r, paid, balance: r.net - paid };
      }),
    [source, records, period],
  );
  const totals = rows.reduce(
    (a, r) => ({
      net: a.net + r.net,
      paid: a.paid + r.paid,
      balance: a.balance + r.balance,
      vehicles: a.vehicles + r.vehicles,
    }),
    { net: 0, paid: 0, balance: 0, vehicles: 0 },
  );
  const prior = (all || [])
    .filter((m) => m.month !== month)
    .reduce(
      (s, m) =>
        s +
        m.entries.reduce((n, e) => n + (e.netPayable || 0), 0) -
        m.payments.reduce((n, p) => n + p.amount, 0),
      0,
    );
  const selected = rows.find((r) => r.vendor === draft?.vendor);
  useEffect(() => {
    setDraft(null);
    setError("");
    setExpanded(null);
  }, [period]);
  useEffect(() => {
    if (!draft) return;
    const close = (e) => {
      if (e.key === "Escape" && !savingRef.current) setDraft(null);
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [draft]);
  function open(vendor = "") {
    if (!allowed("add")) return;
    if(savingRef.current || loading) return;
    setError("");
    setDraft({
      vendor,
      amount: "",
      date: new Date().toLocaleDateString("en-CA"),
      mode: "NEFT",
      reference: "",
      remarks: "",
    });
  }
  function update(k, v) {
    setDraft((d) => ({ ...d, [k]: v }));
    setError("");
  }
  async function save(e) {
    e.preventDefault();
    if(savingRef.current || loading) return;
    const amount = Number(draft.amount);
    if (
      !selected ||
      !Number.isFinite(amount) ||
      amount <= 0 ||
      amount > selected.balance ||
      !draft.date
    ) {
      setError("Enter a valid amount within the outstanding balance.");
      notify("warning", "Enter a valid amount within the outstanding balance.");
      return;
    }
    savingRef.current=true;setSaving(true);
    try {
      await icAccountsApi.post(`/months/${month}/payments`, {
        vendorName: draft.vendor,
        amount,
        date: draft.date,
        mode: draft.mode,
        reference: draft.reference,
        remarks: draft.remarks,
      });
      await reload({month,payments:true});
      setDraft(null);
      setStorageError("");
      notify("success", "Payment recorded successfully.");
    } catch (e) {
      const message = e.response?.data?.message || "Payment not confirmed; refresh before retrying.";
      setError(message); notify("error", message);
    } finally { savingRef.current=false;setSaving(false); }
  }
  function csv() {
    if (!allowed("export")) return;
    const cell = (v) => '"' + String(v).replace(/"/g, '""') + '"';
    const data = [
      ["Vendor", "Vehicles", "Net payable", "Paid", "Outstanding", "Status"],
      ...rows.map((r) => [
        r.vendor,
        r.vehicles,
        roundICAccountsMoney(r.net),
        roundICAccountsMoney(r.paid),
        roundICAccountsMoney(r.balance),
        r.balance <= 0 ? "Paid" : r.paid > 0 ? "Partial" : "Unpaid",
      ]),
    ]
      .map((r) => r.map(cell).join(","))
      .join("\r\n");
    const url = URL.createObjectURL(
      new Blob(["\ufeff" + data], { type: "text/csv;charset=utf-8" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = `vendor-payments-${period}.csv`;
    a.click();
    notify("success", "Payment report generated.");
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const cards = [
    ["Net payable", compact(totals.net), period, Wallet, "#0aa398"],
    [
      "Paid",
      compact(totals.paid),
      `${totals.net ? Math.round((totals.paid / totals.net) * 100) : 0}% settled`,
      CircleCheck,
      "#29b486",
    ],
    [
      "Outstanding",
      compact(totals.balance),
      "This month",
      Hourglass,
      "#d7a542",
    ],
    [
      "Outstanding · all months",
      prior == null ? "—" : compact(prior + totals.balance),
      "Across every vendor",
      TriangleAlert,
      "#dd7b8e",
    ],
  ];
  return (
    <div className="ica-payments">
      <header className="icp-page-header">
        <div>
          <small>INTERCARTING · MONTHLY PAYABLE HIRE</small>
          <h1>Payments</h1>
        </div>
        <select
          aria-label="Month"
          value={month}
          onChange={(e) => setMonth(e.target.value)}
        >
          {[...new Set([month, ...(all || []).map((m) => m.month)])]
            .sort()
            .reverse()
            .map((m) => (
              <option key={m}>{m}</option>
            ))}
        </select>
        <span className="icp-month-status">
          {current?.locked ? <LockKeyhole size={14} /> : <Unlock size={14} />}
          {current?.locked ? "Locked" : "Open"}
        </span>
      </header>
      {demo && (
        <p className="icp-notice">
          Sample data · October vendor records only. Payments are stored in this
          browser.
        </p>
      )}
      {storageError && <p role="alert">{storageError}</p>}
      {loading ? <ICAccountsSkeleton page="Payments" variant="cards"/> : <div className="icp-cards">
        {cards.map(([label, value, sub, Icon, color]) => (
          <article
            key={label}
            className="icp-card"
            style={{ "--icp-accent": color }}
          >
            <div>
              <span>{label}</span>
              <Icon size={19} />
            </div>
            <strong>{value}</strong>
            <small>{sub}</small>
          </article>
        ))}
      </div>}
      <section className="icp-panel">
        <header className="icp-heading">
          <h2>Vendor payments</h2>
          <div className="icp-actions">
            <button onClick={csv} disabled={!allowed("export") || loading}>
              <Download size={15} /> CSV
            </button>
            <button
              className="icp-primary"
              onClick={() => open()}
              disabled={!allowed("add") || loading || !rows.some((r) => r.balance > 0)}
            >
              <Plus size={15} /> Record payment
            </button>
          </div>
        </header>
        <div className="icp-scroll">
          <table>
            <thead>
              <tr>
                {[
                  "Vendor",
                  "Vehicles",
                  "Net payable ₹",
                  "Paid ₹",
                  "Outstanding ₹",
                  "Status",
                  "Action",
                ].map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading && <ICAccountsSkeleton variant="rows" columns={7}/>}
              {rows.map((r, vendorIndex) => {
                const isExpanded = expanded?.period === period && expanded.vendor === r.vendor;
                const transactions = records.filter(p => p.month === period && p.vendor === r.vendor);
                const historyTotal = roundICAccountsMoney(transactions.reduce((sum, p) => sum + Number(p.amount || 0), 0));
                const panelId = historyId + "-" + vendorIndex;
                return <Fragment key={r.vendor}>
                <tr className={"icp-vendor-row" + (isExpanded ? " icp-expanded" : "")} onClick={() => toggleHistory(r.vendor)}>
                  <td><span className="icp-vendor-name"><button type="button" className="icp-expand-toggle" aria-label={(isExpanded ? "Collapse" : "Expand") + " payment history for " + r.vendor} aria-expanded={isExpanded} aria-controls={panelId} onClick={e => { e.stopPropagation(); toggleHistory(r.vendor); }}><ChevronRight size={14} aria-hidden="true" /></button>{r.vendor}</span></td>
                  <td>{r.vehicles}</td>
                  <td>{fmt(r.net)}</td>
                  <td>{fmt(r.paid)}</td>
                  <td className="icp-balance">{fmt(r.balance)}</td>
                  <td>
                    <span
                      className={`icp-status ${r.balance <= 0 ? "paid" : r.paid > 0 ? "partial" : "unpaid"}`}
                    >
                      {r.balance <= 0
                        ? "Paid"
                        : r.paid > 0
                          ? "Partial"
                          : "Unpaid"}
                    </span>
                  </td>
                  <td onClick={e => e.stopPropagation()}>
                    <button
                      disabled={!allowed("add") || r.balance <= 0}
                      onClick={e => { e.stopPropagation(); open(r.vendor); }}
                    >
                      Pay
                    </button>
                  </td>
                </tr>
                <tr className="icp-history-row">
                  <td colSpan={7}>
                    <div id={panelId} className={"icp-history-collapse" + (isExpanded ? " is-open" : "")} aria-hidden={!isExpanded} inert={!isExpanded}>
                      <div className="icp-history-clip">
                        <section className="icp-history" aria-label={"Payment history for " + r.vendor}>
                          <h3>Payment History</h3>
                          <table className="icp-history-table">
                            <thead><tr>{["Serial Number", "Payment Date", "Payment Mode", "Transaction / Reference Number", "Paid Amount", "Remarks"].map(label => <th key={label}>{label}</th>)}</tr></thead>
                            <tbody>
                              {transactions.map((payment, index) => <tr key={payment.id}>
                                <td>{index + 1}</td>
                                <td>{/^\d{4}-\d{2}-\d{2}/.test(payment.date || "") ? payment.date.slice(0, 10).split("-").reverse().join("-") : payment.date || "\u2014"}</td>
                                <td>{payment.mode || "\u2014"}</td>
                                <td>{payment.reference || "\u2014"}</td>
                                <td>{fmt(payment.amount)}</td>
                                <td>{payment.remarks || "\u2014"}</td>
                              </tr>)}
                              {!transactions.length && <tr><td colSpan={6} className="icp-history-empty">No payment history for this month.</td></tr>}
                            </tbody>
                            <tfoot><tr><td colSpan={4}>Total Paid</td><td>{fmt(historyTotal)}</td><td /></tr></tfoot>
                          </table>
                        </section>
                      </div>
                    </div>
                  </td>
                </tr>
                </Fragment>;
              })}
              {!loading && !rows.length && (
                <tr>
                  <td colSpan={7}><ICState message={"No vendor payable records for " + period + "."}/></td>
                </tr>
              )}
            </tbody>
            <tfoot>
              {loading ? <ICAccountsSkeleton variant="rows" columns={7} rows={1}/> : <tr>
                <td>Total ({rows.length})</td>
                <td>{totals.vehicles}</td>
                <td>{fmt(totals.net)}</td>
                <td>{fmt(totals.paid)}</td>
                <td>{fmt(totals.balance)}</td>
                <td />
                <td />
              </tr>}
            </tfoot>
          </table>
        </div>
      </section>
      {draft && (
        <div className="icp-overlay" onClick={() => {if(!savingRef.current) setDraft(null);}}>
          <form
            className="icp-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Record payment"
            onClick={(e) => e.stopPropagation()}
            onSubmit={save}
          >
            <header className="icp-heading">
              <h2>Record payment</h2>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setDraft(null)}
              >
                <X size={18} />
              </button>
            </header>
            <div className="icp-form">
              <label className="icp-wide">
                Vendor
                <select
                  required
                  value={draft.vendor}
                  onChange={(e) => {
                    update("vendor", e.target.value);
                    update("amount", "");
                  }}
                >
                  <option value="">Select vendor</option>
                  {rows
                    .filter((r) => r.balance > 0)
                    .map((r) => (
                      <option key={r.vendor}>{r.vendor}</option>
                    ))}
                </select>
              </label>
              <div className="icp-wide icp-summary">
                <span>{period} · Outstanding</span>
                <strong>₹{fmt(selected?.balance ?? 0)}</strong>
              </div>
              <label>
                Payment amount (₹)
                <input
                  required
                  type="number"
                  min="0.01"
                  step="0.01"
                  max={selected?.balance ?? 0}
                  value={draft.amount}
                  onChange={(e) => update("amount", e.target.value)}
                />
              </label>
              <label>
                Payment date
                <input
                  required
                  type="date"
                  value={draft.date}
                  onChange={(e) => update("date", e.target.value)}
                />
              </label>
              <label>
                Payment mode
                <select
                  value={draft.mode}
                  onChange={(e) => update("mode", e.target.value)}
                >
                  {["NEFT", "RTGS", "IMPS", "Cheque", "Cash", "UPI"].map(
                    (v) => (
                      <option key={v}>{v}</option>
                    ),
                  )}
                </select>
              </label>
              <label>
                UTR / Reference
                <input
                  value={draft.reference}
                  onChange={(e) => update("reference", e.target.value)}
                />
              </label>
              <label className="icp-wide">
                Remarks
                <textarea
                  rows={2}
                  value={draft.remarks}
                  onChange={(e) => update("remarks", e.target.value)}
                />
              </label>
              <div className="icp-wide icp-summary">
                <span>Balance after payment</span>
                <strong>
                  ₹{fmt((selected?.balance ?? 0) - (Number(draft.amount) || 0))}
                </strong>
              </div>
              {error && (
                <p className="icp-wide" role="alert">
                  {error}
                </p>
              )}
            </div>
            <footer className="icp-actions icp-footer">
              <button type="button" onClick={() => setDraft(null)}>
                Cancel
              </button>
              <button className="icp-primary" type="submit" disabled={saving || loading}>
                {saving ? <ICButtonBusy label="Recording payment..."/> : "Save payment"}
              </button>
            </footer>
          </form>
        </div>
      )}
    </div>
  );
}
