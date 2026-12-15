import { useICAccountsToast } from "./ICAccountsToast";
import { exportMonthlyHire } from "./exportMonthlyHire";
import SupportingDocuments from "./SupportingDocuments";
import { useEmployeeAction } from "../administration/administrationAccess";
import { roundICAccountsMoney } from "./icAccountsData";
import { useState, useEffect, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import {
  CalendarCheck,
  CalendarPlus,
  Plus,
  Download,
  LockKeyhole,
  Unlock,
  MoreHorizontal,
  X,
  Trash2,
  Info,
  Calendar,
  CalendarDays,
  Banknote,
  Wrench,
  Fuel,
  ClipboardCheck,
  MinusCircle,
  Percent,
  FileText,
  Wallet,
  Receipt,
  ShieldCheck,
} from "lucide-react";
import {
  icAccountsApi,
  getAccountsData,
  peekAccountsData,
} from "./icAccountsApi";
import "./monthlyentry.css";
import ICAccountsSkeleton, {
  ICButtonBusy,
  ICState,
} from "./ICAccountsSkeleton";

const editFieldIcons = {
  basic: Banknote,
  onHire: CalendarDays,
  workingDays: CalendarCheck,
  bdDays: Wrench,
  hamali: Wallet,
  diesel: Fuel,
  induction: ClipboardCheck,
  otherDed: MinusCircle,
  gstPct: Percent,
  tdsPct: Percent,
  remarks: FileText,
};
const editSections = [
  {
    title: "Billing & Hire Details",
    icon: CalendarDays,
    fields: [
      ["basic", "Monthly Hire"],
      ["onHire", "Days on Hire"],
      ["workingDays", "Working Days"],
      ["bdDays", "Breakdown Days"],
    ],
  },
  {
    title: "Charges & Deductions",
    icon: Receipt,
    fields: [
      ["hamali", "Hamali"],
      ["diesel", "Diesel"],
      ["induction", "Induction"],
      ["otherDed", "Other Debits"],
    ],
  },
  {
    title: "Tax Details",
    icon: ShieldCheck,
    fields: [
      ["gstPct", "GST %"],
      ["tdsPct", "TDS %"],
    ],
  },
  { title: "Other Details", icon: FileText, fields: [["remarks", "Remarks"]] },
];

const fmt = (n) =>
  roundICAccountsMoney(n).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fields = [
  ["workingDays", "Working days"],
  ["bdDays", "Breakdown days"],
  ["diesel", "Diesel"],
  ["induction", "Induction"],
  ["otherDed", "Other Debits"],
  ["hamali", "Hamali"],
];
const breakdownField = ["bdAmount", "Breakdown amount"];
const tableFields = [
  ["onHire", "Days on Hire"],
  ...fields.slice(0, 2),
  breakdownField,
  ...fields.slice(2),
];
const calculationGuide = {
  bdDays: [
    "Breakdown / idle days",
    "Days on hire - Working days",
    "31 - 28 = 3 days",
  ],
  bdAmount: [
    "Breakdown amount",
    "Monthly hire / Billing cycle days x Breakdown days",
    "45,000 / 31 x 3 = 4,354.84",
  ],
  hire: [
    "Revised hire",
    "Monthly hire / Billing cycle days x Working days",
    "45,000 / 31 x 28 = 40,645.16",
  ],
  hamali: [
    "Hamali deduction",
    "Revised hire after Hamali = Revised hire - Hamali (deducted once)",
    "40,645.16 - 1,000 = 39,645.16",
  ],
  gross: [
    "Gross Amount",
    "Revised hire - Hamali",
    "67,742.00 - 1,000.00 = 66,742.00",
  ],
  gst: [
    "GST",
    "Revised hire x selected GST % / 100, rounded to two decimals before Hamali",
    "67,742.00 x 5 / 100 = 3,387.10",
  ],
  tds: [
    "TDS",
    "Existing taxable base x TDS % / 100, rounded to two decimals",
    "43,145.16 x 2% / 100 = 862.90",
  ],
  net: [
    "Net payable",
    "Gross + GST - TDS - Diesel - Induction - Other Debits and historical deductions",
    "66,742.00 + 3,387.10 - 1,335.00 - 5,000.00 - 500.00 - 4,500.10 = 58,794.00",
  ],
};
const results = [
  ["hire", "Revised hire"],
  ["gross", "Gross"],
  ["gst", "GST"],
  ["tds", "TDS"],
  ["net", "Net payable"],
];
const deductions = (r) =>
  [
    "debitNote",
    "recoveries",
    "penalties",
    "diesel",
    "induction",
    "otherDed",
  ].reduce((s, k) => s + Number(r[k] || 0), 0);
function cycle(ym) {
  const [y, m] = ym.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}
const roundMoney = roundICAccountsMoney;
const validDate = (value) =>
  typeof value === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) &&
  new Date(value).toISOString().slice(0, 10) === value;
const dateDays = (from, to) =>
  validDate(from) && validDate(to) && from <= to
    ? Math.round((Date.parse(to) - Date.parse(from)) / 86400000) + 1
    : null;
const displayDate = (value) =>
  validDate(value) ? value.split("-").reverse().join("-") : "\u2014";
const shortBillingDate = (value) =>
  validDate(value)
    ? new Date(value + "T00:00:00Z").toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "short",
        timeZone: "UTC",
      })
    : "\u2014";
function savedPeriod(r) {
  return {
    from: r.billingFrom || r.month + "-01",
    to: r.billingTo || r.month + "-" + cycle(r.month),
  };
}
function entryError(r) {
  const { from, to } = savedPeriod(r);
  const on = dateDays(r.workedFrom, r.workedTo);
  if (on === null)
    return "Select valid worked dates with From on or before To.";
  if (r.workedFrom < from || r.workedTo > to)
    return "Vehicle worked dates must be inside the saved customer billing period.";
  if (
    r.workingDays !== null &&
    r.workingDays !== "" &&
    (!Number.isInteger(r.workingDays) ||
      r.workingDays < 0 ||
      r.workingDays > on)
  )
    return "Correct Working Days: enter a whole number from 0 to Days on Hire.";
  return "";
}
const calculationInputs = (r) =>
  JSON.stringify(
    [
      "workedFrom",
      "workedTo",
      "basic",
      "workingDays",
      "additional",
      "hamali",
      "diesel",
      "induction",
      "debitNote",
      "recoveries",
      "penalties",
      "otherDed",
      "gstPct",
      "tdsPct",
      "additionalTaxable",
    ].map((k) =>
      k === "additionalTaxable"
        ? r[k] !== false
        : k === "workedFrom" || k === "workedTo" || k === "workingDays"
          ? (r[k] ?? null)
          : (r[k] ?? 0),
    ),
  );
function calc(r) {
  if (r.frozen) return r;
  if (r._savedInputs === calculationInputs(r))
    return { ...r, ...r._savedCalculation };
  const days =
      dateDays(r.billingFrom, r.billingTo) || r.billingDays || cycle(r.month),
    on =
      r.workedFrom || r.workedTo
        ? dateDays(r.workedFrom, r.workedTo)
        : (r.onHire ?? null),
    pending = r.workingDays == null || r.workingDays === "";
  if (pending)
    return {
      ...r,
      onHire: on,
      pending,
      hire: 0,
      gross: 0,
      gst: 0,
      tds: 0,
      net: 0,
      bdDays: 0,
      bdAmount: 0,
    };
  const hire = roundMoney((r.basic * Number(r.workingDays)) / days);
  const gross = roundMoney(hire - Number(r.hamali || 0));
  const taxable = Math.max(0, gross);
  const gst = roundMoney((hire * r.gstPct) / 100);
  const tds = roundMoney((taxable * r.tdsPct) / 100);
  return {
    ...r,
    onHire: on,
    pending,
    bdDays: Math.max(0, on - r.workingDays),
    bdAmount: roundMoney((r.basic * Math.max(0, on - r.workingDays)) / days),
    hire,
    gross,
    gst,
    tds,
    net: roundMoney(gross + gst - tds - deductions(r)),
  };
}
function changeDate(r, k, v) {
  const next = { ...r, [k]: v };
  next.onHire = dateDays(next.workedFrom, next.workedTo);
  return calc(next);
}
const mapEntry = (e) => {
  const on =
    e.workedFrom || e.workedTo
      ? dateDays(e.workedFrom?.slice(0, 10), e.workedTo?.slice(0, 10))
      : e.daysOnHire;
  const row = {
    ...e,
    workedFrom: e.workedFrom ? String(e.workedFrom).slice(0, 10) : "",
    workedTo: e.workedTo ? String(e.workedTo).slice(0, 10) : "",
    id: e._id,
    mid: e.sourceVehicleId,
    vehicle: e.vehicleNumber,
    vendor: e.vendorName,
    customer: e.customerName,
    site: e.siteName,
    type: e.vehicleType,
    basic: e.hireAmount,
    onHire: on,
    debitNote: e.debit,
    otherDed: e.other,
    gstPct: e.gst,
    tdsPct: e.tds,
    hire: e.revised || 0,
    gst: e.gstAmount || 0,
    tds: e.tdsAmount || 0,
    net: e.netPayable || 0,
    bdDays: e.workingDays == null ? 0 : Math.max(0, on - e.workingDays),
    bdAmount:
      e.breakdownAmount ??
      (e.workingDays == null
        ? 0
        : roundMoney(
            (e.hireAmount * Math.max(0, on - e.workingDays)) /
              (e.billingDays || cycle(e.month)),
          )),
    frozen: false,
  };
  return {
    ...row,
    _savedGstPct: e.gst,
    _savedInputs: calculationInputs(row),
    _savedCalculation: Object.fromEntries(
      [
        "pending",
        "bdDays",
        "bdAmount",
        "hire",
        "gross",
        "gst",
        "tds",
        "net",
      ].map((k) => [k, row[k]]),
    ),
  };
};
const payload = (r) => ({
  workedFrom: r.workedFrom || null,
  workedTo: r.workedTo || null,
  hireAmount: r.basic,
  workingDays: r.workingDays,
  hamali: r.hamali || 0,
  diesel: r.diesel || 0,
  induction: r.induction || 0,
  debit: r.debitNote || 0,
  recoveries: r.recoveries || 0,
  penalties: r.penalties || 0,
  other: r.otherDed || 0,
  gst: r.gstPct || 0,
  tds: r.tdsPct || 0,
  remarks: r.remarks || "",
});
export default function MonthlyEntry({
  month,
  current,
  reload,
  setMonth,
  all = [],
  loading = false,
}) {
  const notify = useICAccountsToast();
  const allowed = useEmployeeAction("icAccounts.monthlyEntry");
  const canAdd = allowed("add"), canEdit = allowed("edit"), canExport = allowed("export");
  const [q, Q] = useState(""),
    [vendor, V] = useState(""),
    [customer, C] = useState(""),
    [site, setSite] = useState(""),
    [pendingOnly, P] = useState(false),
    [modal, M] = useState(""),
    [draft, D] = useState(null),
    [search, S] = useState(""),
    [error, E] = useState(""),
    [master, setMaster] = useState([]),
    [busy, B] = useState(false);
  const [masterLoading, setMasterLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const exportGate = useRef(false);
  const actionGate = useRef(false);
  const documentsRef = useRef(null);
  const [actionLabel, setActionLabel] = useState("Updating...");
  const [masterRetry, setMasterRetry] = useState(0);
  const [calculation, setCalculation] = useState("bdAmount");
  const [newMonthValue, setNewMonthValue] = useState("");
  const ym = month;
  const rows = useMemo(() => current.entries.map(mapEntry), [current.entries]);
  const locked = current.locked;
  const label = ym;
  const pending = useMemo(() => rows.filter((r) => r.pending).length, [rows]);
  useEffect(() => {
    M("");
    V("");
    C("");
    setSite("");
  }, [month]);
  useEffect(() => {
    if (modal !== "import") return;
    E("");
    const cached = peekAccountsData(`/vehicles?month=${ym}`);
    setMasterLoading(!cached);
    if (!cached) setMaster([]);
    let cancelled = false;
    getAccountsData(`/vehicles?month=${ym}`)
      .then(
        (r) =>
          !cancelled &&
          setMaster(
            r.data.vehicles.map((v) => ({
              id: v._id,
              vehicle: v.vehicleNumber,
              vendor: v.vendorName,
              customer: v.customerName,
              site: v.siteName,
              type: v.vehicleType,
              basic: /^\d+(\.\d+)?$/.test(
                String(v.hireAmount ?? "").replace(/[₹,\s]/g, ""),
              )
                ? Number(String(v.hireAmount).replace(/[₹,\s]/g, ""))
                : null,
              active: v.status === "Active",
              period: v.period,
              daysOnHire: v.daysOnHire,
              billingError: v.billingError,
              billingMonthBasis: v.billingMonthBasis,
              billingFrom: v.billingFrom,
              billingTo: v.billingTo,
            })),
          ),
      )
      .catch((e) => {
        if (!cancelled) {
          const message =
            e.response?.data?.message || "Unable to fetch vehicles";
          E(message);
          notify("error", message);
        }
      })
      .finally(() => {
        if (!cancelled) setMasterLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [modal, month, ym, notify, masterRetry]);
  const run = async (
    fn,
    message = "Monthly accounts updated successfully.",
    label = "Updating...",
  ) => {
    if (actionGate.current || loading) return;
    actionGate.current = true;
    setActionLabel(label);
    B(true);
    E("");
    try {
      await fn();
      await reload({ month: ym, entries: true });
      M("");
      notify("success", message);
    } catch (e) {
      const message = e.response?.data?.message || e.message || "Save failed";
      E(message);
      notify("error", message);
    } finally {
      actionGate.current = false;
      B(false);
    }
  };
  const update = (fn, afterSave) =>
    run(async () => {
      const next = fn(rows);
      for (const r of next) {
        const prev = rows.find((x) => x.id === r.id);
        if (
          prev &&
          JSON.stringify(payload(prev)) !== JSON.stringify(payload(r)) &&
          entryError(r)
        )
          throw new Error(entryError(r));
      }
      for (const r of next) {
        const prev = rows.find((x) => x.id === r.id);
        if (
          prev &&
          JSON.stringify(payload(prev)) !== JSON.stringify(payload(r))
        )
          await icAccountsApi.patch(
            `/months/${ym}/entries/${r.id}`,
            payload(r),
          );
      }
      if (afterSave) await afterSave();
    });
  useEffect(() => {
    if (!modal) return;
    const close = (e) => {
      if (e.key === "Escape" && !busy) M("");
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [modal, busy]);
  const edit = (r, k, v) => {
    if (k === "onHire") return r;
    const n = v === "" ? null : Number(v);
    const on = r.onHire ?? r.billingDays ?? cycle(ym);
    if (
      n !== null &&
      (!Number.isFinite(n) ||
        n < 0 ||
        (["workingDays", "bdDays"].includes(k) &&
          (!Number.isInteger(n) || n > on)))
    ) {
      notify(
        "warning",
        "Days must be whole numbers between 0 and Days on Hire; amounts cannot be negative.",
      );
      return r;
    }
    return calc({
      ...r,
      frozen: false,
      ...(k === "bdDays"
        ? { workingDays: n === null ? null : on - n }
        : { [k]: n }),
    });
  };
  const vis = useMemo(
    () =>
      rows.filter(
        (r) =>
          (!vendor || r.vendor === vendor) &&
          (!customer || r.customer === customer) &&
          (!site || r.site === site) &&
          (!pendingOnly || (!r.frozen && r.pending)) &&
          [r.vehicle, r.vendor, r.site, r.type]
            .join(" ")
            .toLowerCase()
            .includes(q.toLowerCase()),
      ),
    [rows, vendor, customer, site, pendingOnly, q],
  );
  const options = (k) =>
    [...new Set(rows.map((r) => r[k]).filter(Boolean))].sort();
  const siteOptions = [
    ...new Set(
      rows
        .filter(
          (r) =>
            (!vendor || r.vendor === vendor) &&
            (!customer || r.customer === customer),
        )
        .map((r) => r.site)
        .filter(Boolean),
    ),
  ].sort();
  useEffect(() => {
    if (site && !siteOptions.includes(site)) setSite("");
  }, [site, rows, vendor, customer]);
  const csv = async () => {
    if (!canExport) return;
    if (exportGate.current || loading) return;
    exportGate.current = true;
    setExporting(true);
    try {
      E("");
      await exportMonthlyHire(rows, ym);
      notify("success", "Excel report generated.");
    } catch (e) {
      E(e.message || "Unable to export Excel report");
      notify("error", e.message || "Unable to export Excel report");
    } finally {
      exportGate.current = false;
      setExporting(false);
    }
  };
  const [importVendor, setImportVendor] = useState("");
  const [importCustomer, setImportCustomer] = useState("");
  const [importSite, setImportSite] = useState("");
  const importVehicles = () => {
    if (!canAdd) return;
    S("");
    setImportVendor("");
    setImportCustomer("");
    setImportSite("");
    M("import");
  };
  const [selected, setSelected] = useState({});
  const bulkImport = () => {
    const items = Object.entries(selected).map(([sourceVehicleId, v]) => ({
      sourceVehicleId,
      hireAmount: Number(v.rate),
    }));
    if (
      !items.length ||
      Object.values(selected).some((v) => v.rate === "") ||
      items.some((x) => !Number.isFinite(x.hireAmount) || x.hireAmount <= 0)
    ) {
      E("Confirm valid rates and days on hire for every selected vehicle.");
      notify(
        "warning",
        "Confirm valid rates and days on hire for every selected vehicle.",
      );
      return;
    }
    if (
      !window.confirm(
        "Confirm selected vehicles, monthly rates and days on hire?",
      )
    )
      return;
    run(
      async () => {
        if (current.missing) await icAccountsApi.post("/months", { month: ym });
        await icAccountsApi.post(`/months/${ym}/entries/import`, {
          items,
          confirmMonthlyRate: true,
        });
        setSelected({});
      },
      "Vehicles imported successfully.",
      "Importing...",
    );
  };
  const newMonth = () => {
    if (!canAdd) return;
    const [year, monthNumber] = ym.split("-").map(Number);
    const next = new Date(year, monthNumber, 1);
    setNewMonthValue(
      `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}`,
    );
    E("");
    M("newMonth");
  };
  const validNewMonth = /^\d{4}-(0[1-9]|1[0-2])$/.test(newMonthValue);
  const createNewMonth = () => {
    if (!validNewMonth || busy) return;
    run(async () => {
      await icAccountsApi.post("/months", { month: newMonthValue });
      setMonth(newMonthValue);
    }, "Month created successfully.");
  };
  const eligible = master.filter(
    (m) =>
      !rows.some(
        (r) =>
          r.mid === m.id ||
          (!r.mid && r.vehicle === m.vehicle && r.vendor === m.vendor),
      ),
  );
  const importVendors = [
    ...new Set(eligible.map((v) => v.vendor).filter(Boolean)),
  ].sort();
  const vendorEligible = eligible.filter(
    (v) => !importVendor || v.vendor === importVendor,
  );
  const importCustomers = [
    ...new Set(vendorEligible.map((v) => v.customer).filter(Boolean)),
  ].sort();
  const importSites = [
    ...new Set(
      vendorEligible
        .filter((v) => !importCustomer || v.customer === importCustomer)
        .map((v) => v.site)
        .filter(Boolean),
    ),
  ].sort();
  const available = eligible
    .filter(
      (m) =>
        modal !== "import" ||
        ((!importVendor || m.vendor === importVendor) &&
          (!importCustomer || m.customer === importCustomer) &&
          (!importSite || m.site === importSite)),
    )
    .filter((m) =>
      [m.vehicle, m.vendor, m.site, m.type, m.customer]
        .join(" ")
        .toLowerCase()
        .includes(search.toLowerCase()),
    );
  const selectable = available.filter(
    (v) => v.basic != null && v.basic > 0 && !v.billingError,
  );
  const allVisibleSelected =
    selectable.length > 0 && selectable.every((v) => selected[v.id]);
  const toggleVisible = () =>
    setSelected((old) => {
      const next = { ...old };
      selectable.forEach((v) => {
        if (allVisibleSelected) delete next[v.id];
        else if (!next[v.id]) next[v.id] = { rate: v.basic ?? "" };
      });
      return next;
    });
  return (
    <div className="me-root">
      <div className="me-top me-compact-top">
        <div className="me-top-copy">
          <small>INTERCARTING · MONTHLY PAYABLE HIRE</small>
          <strong>Monthly Entry</strong>
        </div>
        <div className="me-top-progress">
          <div className="me-progress">
            <div
              style={{
                width: `${rows.length ? ((rows.length - pending) / rows.length) * 100 : 0}%`,
              }}
            />
          </div>
          <p className="me-hint">
            {rows.length - pending} of {rows.length} entries completed
          </p>
        </div>
        <select
          aria-label="Month"
          value={month}
          onChange={(e) => setMonth(e.target.value)}
        >
          {[...new Set([month, ...all.map((m) => m.month)])]
            .sort()
            .reverse()
            .map((m) => (
              <option key={m}>{m}</option>
            ))}
        </select>
        <span className="me-top-status">
          {locked ? <LockKeyhole size={14} /> : <Unlock size={14} />}
          {locked ? "Locked" : "Open"}
        </span>
        <button onClick={newMonth} disabled={!canAdd}>
          <Plus size={15} /> New month
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {(locked || pending > 0) && (
        <div className="me-alert">
          {locked
            ? "This month is locked — historical figures are protected."
            : `${pending} of ${rows.length} vehicles are waiting for working days. Hire for these shows as 0 until entered.`}
        </div>
      )}
      {loading ? (
        <div
          className="ica-skeleton-toolbar"
          aria-label="Loading monthly filters"
        >
          <span className="ica-skeleton ica-skeleton-input" />
          <span className="ica-skeleton ica-skeleton-input" />
        </div>
      ) : (
        <div className="me-filters">
          <label>
            Search
            <input
              value={q}
              onChange={(e) => Q(e.target.value)}
              placeholder="Vendor, vehicle, site..."
            />
          </label>
          <label>
            Vendor
            <select
              value={vendor}
              onChange={(e) => {
                V(e.target.value);
                setSite("");
              }}
            >
              <option value="">All vendors</option>
              {options("vendor").map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
          <label>
            Customer
            <select
              value={customer}
              onChange={(e) => {
                C(e.target.value);
                setSite("");
              }}
            >
              <option value="">All customers</option>
              {options("customer").map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
          <label className="me-site-filter">
            Site
            <select value={site} onChange={(e) => setSite(e.target.value)}>
              <option value="">All sites</option>
              {siteOptions.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <label className="me-check">
            <input
              type="checkbox"
              checked={pendingOnly}
              onChange={(e) => P(e.target.checked)}
            />
            Pending entries only
          </label>
          <div className="me-actions">
            <button
              disabled={!canAdd || locked || busy || loading}
              onClick={() => {
                setSelected({});
                importVehicles();
              }}
            >
              <Download size={15} /> Import vehicles
            </button>
            <button
              disabled={!canEdit || locked || busy}
              onClick={() =>
                update((rs) =>
                  rs.map((r) =>
                    !r.frozen && r.pending
                      ? calc({
                          ...r,
                          workingDays: r.onHire ?? cycle(ym, r.cycle),
                        })
                      : r,
                  ),
                )
              }
            >
              <CalendarCheck size={15} />
              {busy && !modal && actionLabel === "Updating..." ? (
                <ICButtonBusy label="Updating..." />
              ) : (
                "Full month for blanks"
              )}
            </button>
            <button onClick={csv} disabled={!canExport || exporting || loading}>
              {exporting ? (
                <ICButtonBusy label="Preparing Excel..." />
              ) : (
                <>
                  <Download size={15} />
                  Excel
                </>
              )}
            </button>
            <button
              disabled={!allowed(locked ? "unlockMonth" : "lockMonth") || busy || loading}
              onClick={() => {
                if (
                  window.confirm(
                    locked
                      ? "Unlock this month?"
                      : pending
                        ? "Pending entries remain. Lock anyway?"
                        : "Lock this month?",
                  )
                )
                  run(
                    () =>
                      icAccountsApi.patch(`/months/${ym}/lock`, {
                        locked: !locked,
                      }),
                    undefined,
                    locked ? "Unlocking month..." : "Locking month...",
                  );
              }}
            >
              {busy && actionLabel.includes("month") ? (
                <ICButtonBusy label={actionLabel} />
              ) : (
                <>
                  {locked ? <Unlock size={15} /> : <LockKeyhole size={15} />}{" "}
                  {locked ? "Unlock" : "Lock"} month
                </>
              )}
            </button>
          </div>
        </div>
      )}
      <section className="me-panel">
        <div className="me-heading">
          <b>MONTHLY HIRE ENTRY</b>
          {busy && (
            <span className="ica-refresh-status" role="status">
              <ICButtonBusy label={actionLabel} />
            </span>
          )}
          <button onClick={() => M("help")}>How is it calculated?</button>
        </div>
        <div className="me-scroll">
          <table>
            <thead>
              <tr>
                {[
                  ["vehicle", "Vehicle / Vendor"],
                  ["type", "Type"],
                  ["customer", "Customer"],
                  ["site", "Site"],
                  ["billing", "Billing Period"],
                  ["basic", "Monthly hire"],
                  ...tableFields,
                  ...results,
                  ["action", ""],
                ].map(([k, label]) => (
                  <th
                    key={k}
                    className={
                      ["customer", "site", "billing"].includes(k)
                        ? `me-column-${k}`
                        : undefined
                    }
                  >
                    <span className="me-calc-heading">
                      {label}
                      {calculationGuide[k] && (
                        <button
                          type="button"
                          className="me-info"
                          aria-label={`Calculation for ${label}`}
                          onClick={() => {
                            setCalculation(k);
                            M("calculation");
                          }}
                        >
                          <Info size={13} />
                        </button>
                      )}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading && (
                <ICAccountsSkeleton
                  variant="rows"
                  columns={6 + tableFields.length + results.length + 1}
                />
              )}
              {vis.map((r) => (
                <tr
                  key={r.id + JSON.stringify(payload(r))}
                  className={!r.frozen && r.pending ? "me-pending" : ""}
                >
                  <td>
                    <b>{r.vehicle}</b>
                    <small>{r.vendor}</small>
                  </td>
                  <td>
                    <span className="me-chip">{r.type}</span>
                  </td>
                  <td className="me-column-customer">
                    {r.customer || "\u2014"}
                  </td>
                  <td className="me-column-site">{r.site}</td>
                  <td
                    className="me-billing-period"
                    title={
                      displayDate(savedPeriod(r).from) +
                      " \u2013 " +
                      displayDate(savedPeriod(r).to)
                    }
                  >
                    {shortBillingDate(savedPeriod(r).from)} &ndash;{" "}
                    {shortBillingDate(savedPeriod(r).to)}
                  </td>
                  <td>{fmt(r.basic)}</td>
                  {tableFields.map(([k]) => (
                    <td key={k}>
                      {k === "onHire" ? (
                        <span title="Auto: Worked To - Worked From + 1">
                          {r.onHire ?? "\u2014"}
                        </span>
                      ) : k === "bdAmount" ? (
                        r.pending ? (
                          "—"
                        ) : (
                          fmt(r.bdAmount)
                        )
                      ) : locked || !canEdit ? (
                        ["workingDays", "bdDays"].includes(k) ? (r[k] ?? "—") : fmt(r[k])
                      ) : (
                        <input
                          aria-label={`${k} ${r.vehicle}`}
                          type="number"
                          min="0"
                          step={
                            ["workingDays", "bdDays"].includes(k) ? "1" : "0.01"
                          }
                          placeholder={k === "workingDays" ? "days" : ""}
                          key={String(r[k])}
                          max={
                            ["workingDays", "bdDays"].includes(k)
                              ? r.onHire
                              : undefined
                          }
                          defaultValue={r[k] ?? ""}
                          onFocus={(e) => {
                            if (k !== "workingDays" && e.target.value !== "" && Number(e.target.value) === 0) {
                              e.target.dataset.clearedZero = "true";
                              e.target.value = "";
                            }
                          }}
                          onBlur={(e) => {
                            if (e.target.dataset.clearedZero === "true" && e.target.value === "") {
                              delete e.target.dataset.clearedZero;
                              e.target.value = "0";
                              return;
                            }
                            delete e.target.dataset.clearedZero;
                            const next = edit(r, k, e.target.value);
                            e.target.value = next[k] ?? (k === "workingDays" ? "" : "0");
                            update((rs) =>
                              rs.map((x) => (x.id === r.id ? next : x)),
                            );
                          }}
                        />
                      )}
                    </td>
                  ))}
                  {results.map(([k]) => (
                    <td key={k} className={k === "net" ? "me-net" : ""}>
                      {fmt(r[k])}
                    </td>
                  ))}
                  <td>
                    <button
                      aria-label="Edit details"
                      onClick={() => {
                        const period = savedPeriod(r);
                        const from =
                          r.workedFrom ||
                          (r.vehicleInDate > period.from &&
                          r.vehicleInDate <= period.to
                            ? r.vehicleInDate
                            : period.from);
                        const to =
                          r.workedTo ||
                          (r.vehicleOutDate >= period.from &&
                          r.vehicleOutDate < period.to
                            ? r.vehicleOutDate
                            : period.to);
                        const opened = { ...r, workedFrom: from, workedTo: to };
                        D({ ...opened, _editInitialInputs: calculationInputs(opened), _savedInputs: calculationInputs(opened) });
                        E("");
                        M("edit");
                      }}
                    >
                      <MoreHorizontal size={16} />
                    </button>
                  </td>
                </tr>
              ))}
              {!loading && !vis.length && (
                <tr>
                  <td colSpan={6 + tableFields.length + results.length + 1}>
                    <ICState message="No monthly entries match this selection." />
                  </td>
                </tr>
              )}
            </tbody>
            <tfoot>
              {loading ? (
                <ICAccountsSkeleton
                  variant="rows"
                  columns={6 + tableFields.length + results.length + 1}
                  rows={1}
                />
              ) : (
                <tr>
                  <td>Total ({vis.length})</td>
                  <td />
                  <td />
                  <td />
                  <td />
                  <td />
                  <td />
                  {[...tableFields.slice(1), ...results].map(([k]) => (
                    <td key={k}>
                      {["workingDays", "bdDays"].includes(k) ? vis.reduce((s, r) => s + Number(r[k] || 0), 0) : fmt(vis.reduce((s, r) => s + Number(r[k] || 0), 0))}
                    </td>
                  ))}
                  <td />
                </tr>
              )}
            </tfoot>
          </table>
        </div>
      </section>
      {modal &&
        createPortal(
          <div className="me-dialog-back" onClick={() => !busy && M("")}>
            <section
              className={`me-dialog ${modal === "edit" ? "me-edit-dialog" : ""} ${modal === "import" ? "me-import-dialog" : modal === "newMonth" ? "me-new-month-dialog" : modal === "calculation" ? "me-calculation-dialog" : ""}`}
              role="dialog"
              aria-modal="true"
              aria-label={
                modal === "newMonth"
                  ? "Create new month"
                  : modal === "edit"
                    ? "Vehicle details"
                    : modal === "add"
                      ? "Add vehicle"
                      : modal === "import"
                        ? "Import vehicles"
                        : "Calculation"
              }
              onClick={(e) => e.stopPropagation()}
            >
              <header>
                <div className="me-modal-title">
                  <small>IC ACCOUNTS</small>
                  <b>
                    {modal === "newMonth"
                      ? "Create New Month"
                      : modal === "edit"
                        ? `${draft.vehicle} · ${draft.vendor}`
                        : modal === "add"
                          ? `ADD VEHICLE TO ${label.toUpperCase()}`
                          : modal === "import"
                            ? "IMPORT VEHICLES"
                            : modal === "calculation"
                              ? calculationGuide[calculation][0]
                              : "HOW IS IT CALCULATED?"}
                  </b>
                </div>
                <button
                  disabled={busy}
                  aria-label="Close"
                  onClick={() => M("")}
                >
                  <X size={21} />
                </button>
              </header>
              <div className="me-dialog-body">
                {modal === "newMonth" ? (
                  <form
                    id="me-new-month-form"
                    onSubmit={(e) => {
                      e.preventDefault();
                      createNewMonth();
                    }}
                  >
                    <div className="me-month-card">
                      <div className="me-month-intro">
                        <CalendarPlus size={25} />
                        <div>
                          <b>Billing month</b>
                          <p>Select the month for vehicle hire entries.</p>
                        </div>
                      </div>
                      <label htmlFor="me-billing-month">SELECT MONTH *</label>
                      <input
                        id="me-billing-month"
                        type="month"
                        required
                        value={newMonthValue}
                        disabled={busy}
                        onChange={(e) => setNewMonthValue(e.target.value)}
                      />
                      {validNewMonth && (
                        <div className="me-month-stats">
                          <div>
                            <small>Billing period</small>
                            <b>
                              1 – {cycle(newMonthValue)}{" "}
                              {new Date(
                                Number(newMonthValue.slice(0, 4)),
                                Number(newMonthValue.slice(5)) - 1,
                                1,
                              ).toLocaleDateString("en-GB", { month: "short" })}
                            </b>
                          </div>
                          <div>
                            <small>Billing cycle days</small>
                            <b>{cycle(newMonthValue)} days</b>
                          </div>
                        </div>
                      )}
                    </div>
                    <p className="me-month-info">
                      After creating the month, import vehicles from
                      Intercarting. Worked dates follow the customer billing
                      cycle and placement/release dates. Working days remain
                      blank.
                    </p>
                    {error && <p role="alert">{error}</p>}
                  </form>
                ) : modal === "import" ? (
                  <>
                    <p className="me-import-note">
                      Hire rates and billing periods are filled automatically from the customer's month basis.
                      Working days remain blank.
                    </p>
                    <div className="me-import-tools">
                      <input
                        placeholder="Search vehicle, vendor, site..."
                        value={search}
                        onChange={(e) => S(e.target.value)}
                      />
                      <select
                        aria-label="Filter by vendor"
                        value={importVendor}
                        disabled={busy}
                        onChange={(e) => {
                          setImportVendor(e.target.value);
                          setImportCustomer("");
                          setImportSite("");
                        }}
                      >
                        <option value="">All vendors</option>
                        {importVendors.map((v) => (
                          <option key={v} value={v}>
                            {v}
                          </option>
                        ))}
                      </select>
                      <select
                        aria-label="Filter by customer"
                        value={importCustomer}
                        disabled={busy}
                        onChange={(e) => {
                          setImportCustomer(e.target.value);
                          setImportSite("");
                        }}
                      >
                        <option value="">All customers</option>
                        {importCustomers.map((v) => (
                          <option key={v}>{v}</option>
                        ))}
                      </select>
                      <select
                        aria-label="Filter by site"
                        value={importSite}
                        disabled={busy}
                        onChange={(e) => setImportSite(e.target.value)}
                      >
                        <option value="">All sites</option>
                        {importSites.map((v) => (
                          <option key={v}>{v}</option>
                        ))}
                      </select>
                      <button
                        disabled={busy || !selectable.length}
                        onClick={toggleVisible}
                      >
                        {allVisibleSelected ? "Unselect All" : "Select All"}
                      </button>
                      <span>
                        {available.length} vehicles ·{" "}
                        {Object.keys(selected).length} selected
                      </span>
                    </div>
                    <div className="me-import-scroll">
                      <table className="me-import-table">
                        <thead>
                          <tr>
                            <th>
                              <input
                                type="checkbox"
                                aria-label="Select all visible vehicles"
                                checked={allVisibleSelected}
                                disabled={!selectable.length || busy}
                                onChange={toggleVisible}
                              />
                            </th>
                            <th>Vehicle</th>
                            <th>Vendor</th>
                            <th>Customer</th>
                            <th>Site</th>
                            <th>Type</th>
                            <th>Status</th>
                            <th>Monthly hire (₹)</th>
                            <th>Days on hire</th>
                          </tr>
                        </thead>
                        <tbody>
                          {masterLoading && (
                            <ICAccountsSkeleton variant="rows" columns={9} />
                          )}
                          {available.map((v) => (
                            <tr
                              key={v.id}
                              className={selected[v.id] ? "me-selected" : ""}
                            >
                              <td>
                                <input
                                  type="checkbox"
                                  aria-label={`Select ${v.vehicle}`}
                                  disabled={
                                    busy ||
                                    v.basic == null ||
                                    v.basic <= 0 ||
                                    !!v.billingError
                                  }
                                  checked={!!selected[v.id]}
                                  onChange={(e) => {
                                    const checked = e.target.checked;
                                    setSelected((old) => {
                                      const next = { ...old };
                                      if (checked)
                                        next[v.id] = {
                                          rate: v.basic ?? "",
                                        };
                                      else delete next[v.id];
                                      return next;
                                    });
                                  }}
                                />
                              </td>
                              <td>
                                <b>{v.vehicle || "—"}</b>
                              </td>
                              <td>{v.vendor}</td>
                              <td>{v.customer || "—"}</td>
                              <td>{v.site}</td>
                              <td>{v.type}</td>
                              <td>{v.active ? "Active" : "Other status"}</td>
                              <td>
                                {v.basic == null || v.basic <= 0 ? (
                                  <span style={{ color: "#a87516" }}>
                                    Rate not configured
                                  </span>
                                ) : (
                                  fmt(v.basic)
                                )}
                              </td>
                              <td title={v.billingFrom && v.billingTo ? `${v.billingFrom} – ${v.billingTo}${v.billingMonthBasis ? ` (${v.billingMonthBasis})` : ""}` : undefined}>{v.billingError || v.daysOnHire || "—"}</td>
                            </tr>
                          ))}
                          {!masterLoading && !error && !available.length && (
                            <tr>
                              <td colSpan={9}>No available vehicles match.</td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                    {error && (
                      <ICState
                        error
                        message={error}
                        retry={() => setMasterRetry((n) => n + 1)}
                      />
                    )}
                  </>
                ) : modal === "add" ? (
                  <>
                    <input
                      autoFocus
                      placeholder="Search master list..."
                      value={search}
                      onChange={(e) => S(e.target.value)}
                    />
                    <div className="me-master">
                      {available.map((m) => (
                        <button
                          key={m.id}
                          disabled={busy || m.basic == null || m.basic <= 0}
                          onClick={() => {
                            if (m.basic == null || m.basic <= 0) return;
                            const rate = m.basic;
                            if (
                              !window.confirm(
                                "Confirm vehicle, vendor, site and monthly rate for this billing month?",
                              )
                            )
                              return;
                            run(async () => {
                              if (current.missing)
                                await icAccountsApi.post("/months", {
                                  month: ym,
                                });
                              return icAccountsApi.post(
                                `/months/${ym}/entries`,
                                {
                                  sourceVehicleId: m.id,
                                  hireAmount: Number(rate),
                                  confirmMonthlyRate: true,
                                },
                              );
                            });
                          }}
                        >
                          <span>
                            <b>{m.vehicle}</b>
                            <small>{m.vendor}</small>
                          </span>
                          <span className="me-chip">{m.type}</span>
                          <span>{m.site}</span>
                          <span>{fmt(m.basic)}</span>
                          <span className="me-chip">
                            {m.active ? "active" : "inactive"}
                          </span>
                        </button>
                      ))}
                    </div>
                    <p className="me-hint">
                      Vehicle details are read from Intercarting. Confirm
                      historical rates before adding.
                    </p>
                  </>
                ) : modal === "calculation" ? (
                  <div className="me-calculation-content">
                    <small>CALCULATION FORMULA</small>
                    <div className="me-formula">
                      {calculationGuide[calculation][1]}
                    </div>
                    <small>EXAMPLE · DECEMBER (31 DAYS)</small>
                    <div className="me-formula">
                      {calculationGuide[calculation][2]}
                    </div>
                    <p className="me-hint">
                      {calculation === "bdAmount"
                        ? "Informational only. Revised hire already excludes non-working days; do not deduct this amount again."
                        : calculation === "tds"
                          ? "New financial calculations round TDS to two decimal places. Saved historical amounts are retained until financial inputs are edited. The taxable base is unchanged."
                          : ["gst"].includes(calculation)
                            ? "GST uses Revised Hire before deducting Hamali and the selected GST percentage, rounded to two decimal places. Saved historical amounts are retained until financial inputs are edited."
                            : "Example uses calendar-month billing and configured tax rates."}
                    </p>
                  </div>
                ) : modal === "help" ? (
                  <p>
                    Breakdown amount = monthly hire / billing cycle days x
                    breakdown days (informational only). Revised hire = monthly
                    hire / billing cycle days x working days. Gross = revised
                    hire - Hamali. Hamali is deducted only
                    once. GST uses revised hire x selected GST % / 100 before
                    Hamali. TDS retains its existing calculation. New monetary
                    calculations retain two decimal places; saved historical
                    amounts remain unchanged until financial inputs are edited.
                    Net = gross + GST - TDS - Diesel - Induction - Other Debits and historical
                    deductions. Select GST according to the vendor invoice and
                    approved tax treatment.
                  </p>
                ) : (
                  <>
                    <p className="me-hint">
                      Billing cycle{" "}
                      {draft.billingStartDay != null
                        ? `(${draft.billingStartDay} – ${draft.billingEndDay === 0 ? "Month End" : draft.billingEndDay})`
                        : ""}{" "}
                      · {draft.billingFrom || "Calendar month"}{" "}
                      {draft.billingTo ? "– " + draft.billingTo : ""} ·{" "}
                      {draft.billingDays || cycle(ym)} days
                    </p>
                    {editSections.map(
                      (
                        { title, icon: SectionIcon, fields: sectionFields },
                        sectionIndex,
                      ) => (
                        <section className="me-edit-section" key={title}>
                          <h3>
                            <SectionIcon size={15} aria-hidden="true" />
                            {title}
                          </h3>
                          <div className="me-form">
                            {sectionIndex === 0 && (
                              <>
                                <label>
                                  <span>Vehicle Worked From</span>
                                  <span className="me-edit-field">
                                    <Calendar size={15} aria-hidden="true" />
                                    <input
                                      type="date"
                                      disabled={locked || busy || !canEdit}
                                      min={savedPeriod(draft).from}
                                      max={savedPeriod(draft).to}
                                      value={draft.workedFrom || ""}
                                      onChange={(e) =>
                                        D((r) =>
                                          changeDate(
                                            r,
                                            "workedFrom",
                                            e.target.value,
                                          ),
                                        )
                                      }
                                    />
                                  </span>
                                </label>
                                <label>
                                  <span>Vehicle Worked To</span>
                                  <span className="me-edit-field">
                                    <Calendar size={15} aria-hidden="true" />
                                    <input
                                      type="date"
                                      disabled={locked || busy || !canEdit}
                                      min={draft.billingFrom || undefined}
                                      max={draft.billingTo || undefined}
                                      value={draft.workedTo || ""}
                                      onChange={(e) =>
                                        D((r) =>
                                          changeDate(
                                            r,
                                            "workedTo",
                                            e.target.value,
                                          ),
                                        )
                                      }
                                    />
                                  </span>
                                </label>
                              </>
                            )}
                            {sectionFields.map(([k, l]) => {
                              const FieldIcon = editFieldIcons[k];
                              return (
                                <label
                                  key={k}
                                  className={k === "remarks" ? "me-wide" : ""}
                                >
                                  <span>{l}</span>
                                  <span className="me-edit-field">
                                    <FieldIcon size={15} aria-hidden="true" />
                                    {k.endsWith("Pct") ? (
                                      <select
                                        disabled={locked || busy || !canEdit}
                                        value={draft[k] || 0}
                                        onChange={(e) =>
                                          D((r) =>
                                            calc({
                                              ...r,
                                              frozen: false,
                                              [k]: Number(e.target.value),
                                            }),
                                          )
                                        }
                                      >
                                        {(k === "gstPct"
                                          ? [
                                              ...new Set([
                                                0,
                                                5,
                                                18,
                                                ...(draft._savedGstPct != null
                                                  ? [draft._savedGstPct]
                                                  : []),
                                              ]),
                                            ].sort((a, b) => a - b)
                                          : [0, 1, 2]
                                        ).map((n) => (
                                          <option key={n} value={n}>
                                            {n}%
                                          </option>
                                        ))}
                                      </select>
                                    ) : (
                                      <input
                                        disabled={locked || busy || !canEdit}
                                        readOnly={k === "onHire"}
                                        max={
                                          ["workingDays", "bdDays"].includes(k)
                                            ? draft.onHire
                                            : undefined
                                        }
                                        type={
                                          k === "remarks" ? "text" : "number"
                                        }
                                        min="0"
                                        step={
                                          [
                                            "onHire",
                                            "workingDays",
                                            "bdDays",
                                          ].includes(k)
                                            ? "1"
                                            : "0.01"
                                        }
                                        value={draft[k] ?? ""}
                                        onChange={
                                          k === "onHire"
                                            ? undefined
                                            : (e) =>
                                                D((r) =>
                                                  k === "remarks"
                                                    ? {
                                                        ...r,
                                                        remarks: e.target.value,
                                                      }
                                                    : edit(
                                                        r,
                                                        k,
                                                        e.target.value,
                                                      ),
                                                )
                                        }
                                      />
                                    )}
                                  </span>
                                </label>
                              );
                            })}
                          </div>
                        </section>
                      ),
                    )}
                    {(entryError(draft) || error) && (
                      <p role="alert">{entryError(draft) || error}</p>
                    )}
                    <SupportingDocuments key={draft.id} ref={documentsRef} month={ym} entryId={draft.id} locked={locked} canEdit={canEdit} busy={busy} />
                    <section className="me-edit-section">
                      <h3>
                        <Wallet size={15} aria-hidden="true" />
                        Payment Summary
                      </h3>
                      <div className="me-summary">
                        {[
                          ["Breakdown Amount", draft.bdAmount],
                          ["Revised Hire", draft.hire],
                          ["Less: Hamali", Number(draft.hamali || 0)],
                          ["Gross Amount", draft.gross],
                          ["Add: GST", draft.gst],
                          ["Less: TDS", draft.tds],
                          ["Less: Diesel", Number(draft.diesel || 0)],
                          ["Less: Induction", Number(draft.induction || 0)],
                          [
                            "Less: Other Debits",
                            roundMoney(
                              deductions(draft) -
                                Number(draft.diesel || 0) -
                                Number(draft.induction || 0),
                            ),
                          ],
                          ["Net Payable", draft.net],
                        ].map(([l, v]) => (
                          <div key={l}>
                            <span>{l}</span>
                            <b>₹{fmt(v)}</b>
                          </div>
                        ))}
                      </div>
                    </section>
                  </>
                )}
              </div>
              {modal === "calculation" && (
                <footer>
                  <span />
                  <button className="me-primary" onClick={() => M("")}>
                    Close
                  </button>
                </footer>
              )}
              {modal === "newMonth" && (
                <footer>
                  <span />
                  <button disabled={busy} onClick={() => M("")}>
                    Cancel
                  </button>
                  <button
                    type="submit"
                    form="me-new-month-form"
                    className="me-primary"
                    disabled={busy || !validNewMonth}
                  >
                    <CalendarPlus size={15} />
                    {busy ? <ICButtonBusy label="Saving..." /> : "Create Month"}
                  </button>
                </footer>
              )}
              {modal === "import" && (
                <footer>
                  <span>{Object.keys(selected).length} selected</span>
                  <button disabled={busy} onClick={() => setSelected({})}>
                    Clear selection
                  </button>
                  <button disabled={busy} onClick={() => M("")}>
                    Cancel
                  </button>
                  <button
                    className="me-primary"
                    disabled={
                      busy ||
                      masterLoading ||
                      !Object.keys(selected).length ||
                      Object.values(selected).some((v) => v.rate === "")
                    }
                    onClick={bulkImport}
                  >
                    {busy ? (
                      <ICButtonBusy label="Importing..." />
                    ) : (
                      "Import selected vehicles"
                    )}
                  </button>
                </footer>
              )}
              {modal === "edit" && (
                <footer>
                  {false && (
                    <button
                      className="me-danger"
                      onClick={() => {
                        if (
                          window.confirm("Remove this vehicle from the month?")
                        ) {
                          update((rs) => rs.filter((r) => r.id !== draft.id));
                          M("");
                        }
                      }}
                    >
                      <Trash2 size={15} />
                      Remove from month
                    </button>
                  )}
                  <span />
                  <button disabled={busy} onClick={() => M("")}>Cancel</button>
                  {!locked && canEdit && (
                    <button
                      className="me-primary"
                      disabled={busy}
                      onClick={() => {
                        const message = calculationInputs(draft) === draft._editInitialInputs ? "" : entryError(draft);
                        if (message) {
                          E(message);
                          notify("warning", message);
                          return;
                        }
                        update((rs) =>
                          rs.map((r) => (r.id === draft.id ? calculationInputs(draft) === draft._editInitialInputs ? { ...r, remarks: draft.remarks } : calc(draft) : r)),
                          () => documentsRef.current?.flush(),
                        );
                      }}
                    >
                      {busy ? <ICButtonBusy label="Saving..." /> : "Save"}
                    </button>
                  )}
                </footer>
              )}
            </section>
          </div>,
          document.body,
        )}
    </div>
  );
}
