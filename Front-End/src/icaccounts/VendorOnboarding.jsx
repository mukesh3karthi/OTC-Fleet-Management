import { useEffect, useState, useRef } from "react";
import { createPortal } from "react-dom";
import { Plus, Eye, Pencil, X, Building2, User, Phone, Mail, MapPin, Map, Hash, Landmark, CreditCard, Calendar, FileText, ShieldCheck, Wallet, Contact, ClipboardList } from "lucide-react";
import { icAccountsApi, getAccountsData, peekAccountsData, useAccountsResource } from "./icAccountsApi";
import { useICAccountsToast } from "./ICAccountsToast";
import "./vendoronboarding.css";
import CustomerBilling from "./CustomerBilling";
import { useEmployeeAction } from "../administration/administrationAccess";
import ICAccountsSkeleton, { ICButtonBusy, ICState } from "./ICAccountsSkeleton";
export default function VendorOnboarding() {
  const allowed = useEmployeeAction("icAccounts.vendorOnboarding");
  const billingAllowed = useEmployeeAction("icAccounts.customerBilling");
  const resource = useAccountsResource("/vendors", { enabled: allowed("view") });
  const rows = resource.data?.vendors || [];
  const loading = resource.loading;
  const error = resource.error;
  const load = () => resource.retry();
  const [q,Q] = useState(""), [status,S] = useState(""), [modal,M] = useState(null);
  const [tab,setTab] = useState(allowed("view") ? "vendors" : "billing");
  const openRequest = useRef(0);
  const closeModal = () => { openRequest.current++; M(null); };
  const notify = useICAccountsToast();
  async function open(row, mode) {
    if (!allowed(mode === "view" ? "view" : mode === "edit" ? "edit" : "add")) return;
    const ticket = ++openRequest.current;
    if (!row?._id) { M({vendor:row || {},mode:row ? "add" : mode}); return; }
    const url = "/vendors/" + row._id;
    M({vendor:peekAccountsData(url)?.data.vendor || row,mode,fetching:!peekAccountsData(url)});
    try {
      const {data} = await getAccountsData(url);
      if (ticket === openRequest.current) M({vendor:data.vendor,mode});
    } catch(e) {
      const message=e.response?.data?.message || "Unable to load vendor";
      if(ticket === openRequest.current) M({vendor:row,mode,fetchError:message,retry:()=>open(row,mode)});
      notify("error",message);
    }
  }
  const filtered = rows.filter(
    (r) =>
      (!status || r.status === status) &&
      [r.vendorName, r.contactPerson, r.mobile, r.gstNumber].some((x) =>
        String(x || "")
          .toLowerCase()
          .includes(q.toLowerCase()),
      ),
  );
  return (
    <section className="ica-panel vo-page">
      <div className="vo-tabs" role="tablist" aria-label="Onboarding sections">
        {allowed("view") && <button role="tab" aria-selected={tab === "vendors"} className="vo-tab" onClick={() => setTab("vendors")}><Building2 size={15} aria-hidden="true" />Vendor List</button>}
        {billingAllowed("view") && <button role="tab" aria-selected={tab === "billing"} className="vo-tab" onClick={() => setTab("billing")}><Calendar size={15} aria-hidden="true" />Customer Billing</button>}
      </div>
      {tab === "billing" ? <CustomerBilling /> : <>
      <div className="vo-toolbar">
        <h2>Vendor List ({rows.length})</h2>
        <input
          aria-label="Search vendors"
          placeholder="Search vendor..."
          value={q}
          onChange={(e) => Q(e.target.value)}
        />
        <select
          aria-label="Status"
          value={status}
          onChange={(e) => S(e.target.value)}
        >
          {["", "Active", "Inactive", "Pending onboarding"].map((x) => (
            <option key={x} value={x}>
              {x || "All Status"}
            </option>
          ))}
        </select>
        <button className="vo-primary" disabled={!allowed("add")} onClick={() => open(null, "add")}>
          <Plus size={16} /> Add Vendor
        </button>
      </div>
      {error && <ICState error message={error} retry={load}/>}
      {resource.refreshing && <div className="ica-refresh-status"><ICButtonBusy label="Refreshing vendors..."/></div>}
      <div className="ica-table-wrap">
          <table>
            <thead>
              <tr>
                {[
                  "#",
                  "Vendor Name",
                  "Contact Person",
                  "Mobile",
                  "Email",
                  "GST Number",
                  "Status",
                  "Actions",
                ].map((x) => (
                  <th key={x}>{x}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading && <ICAccountsSkeleton variant="rows" columns={8}/>}
              {filtered.map((r, i) => (
                <tr key={r._id || r.vendorName}>
                  <td>{i + 1}</td>
                  {[
                    "vendorName",
                    "contactPerson",
                    "mobile",
                    "email",
                    "gstNumber",
                    "status",
                  ].map((k) => (
                    <td key={k}>{r[k] || "—"}</td>
                  ))}
                  <td>
                    <div className="vo-actions">
                      {r._id && (
                        <button
                          aria-label="View vendor"
                          onClick={() => open(r, "view")}
                        >
                          <Eye size={16} />
                        </button>
                      )}
                      <button
                        aria-label="Edit or onboard vendor"
                        disabled={!allowed("edit")} onClick={() => open(r, "edit")}
                      >
                        <Pencil size={16} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!loading && !error && !filtered.length && <ICState message={q || status ? "No vendors match your filters." : "No vendors found."}/>}
        </div>
      </>}
      {modal && <VendorModal key={modal.fetching ? "loading" : modal.fetchError ? "error" : "ready"} {...modal} close={closeModal} onSaved={load} />}
    </section>
  );
}

const groups = [
  [
    "Basic Details",
    [
      ["vendorName", "Vendor Name"],
    ],
  ],
  [
    "Contact Details",
    [
      ["contactPerson", "Contact Person"],
      ["mobile", "Mobile Number"],
      ["email", "Email"],
    ],
  ],
  [
    "Address Details",
    [
      ["address", "Address"],
      ["city", "City"],
      ["state", "State"],
      ["pinCode", "PIN Code"],
    ],
  ],
  [
    "Tax Details",
    [
      ["gstNumber", "GST Number"],
      ["panNumber", "PAN Number"],
    ],
  ],
  [
    "Bank Details",
    [
      ["accountHolder", "Account Holder"],
      ["bankName", "Bank Name"],
      ["accountNumber", "Account Number"],
      ["ifsc", "IFSC Code"],
      ["branch", "Branch"],
    ],
  ],
  [
    "Other Details",
    [
      ["onboardingDate", "Onboarding Date"],
      ["remarks", "Remarks"],
    ],
  ],
];
const fieldMeta = {
  vendorName: [Building2, "Enter registered vendor name"],
  contactPerson: [User, "Enter contact person"],
  mobile: [Phone, "Enter mobile number"],
  email: [Mail, "Enter email address"],
  address: [MapPin, "Enter complete address"],
  city: [MapPin, "Enter city"], state: [Map, "Enter state"],
  pinCode: [Hash, "Enter PIN code"],
  gstNumber: [ShieldCheck, "Enter GSTIN"], panNumber: [CreditCard, "Enter PAN number"],
  accountHolder: [User, "Enter account holder name"], bankName: [Landmark, "Enter bank name"],
  accountNumber: [Wallet, "Enter account number"], ifsc: [Hash, "Enter IFSC code"],
  branch: [MapPin, "Enter branch name"], onboardingDate: [Calendar, ""],
  remarks: [FileText, "Enter additional remarks"],
};
const sectionIcons = { "Basic Details": Building2, "Contact Details": Contact, "Address Details": MapPin, "Tax Details": ShieldCheck, "Bank Details": Landmark, "Other Details": ClipboardList };
const slots = {
  pan: "PAN Card",
  gst: "GST Certificate",
  cheque: "Cancelled Cheque",
  agreement: "Vendor Agreement",
};
function VendorModal({ vendor, mode, close, onSaved, fetching = false, fetchError, retry }) {
  const allowed = useEmployeeAction("icAccounts.vendorOnboarding");
  const notify = useICAccountsToast(),
    dialog = useRef(null);
  const [form, F] = useState({
      ...vendor,
      status: vendor.status === "Inactive" ? "Inactive" : "Active",
      onboardingDate:
        vendor.onboardingDate || new Date().toLocaleDateString("en-CA"),
    }),
    [files, Files] = useState({}),
    [busy, B] = useState(false);
  const view = mode === "view";
  const savingRef = useRef(false);
  const [uploading,setUploading] = useState(false);
  const [downloading,setDownloading] = useState("");
  useEffect(() => {
    const node = dialog.current;
    node.showModal();
    return () => node.close();
  }, []);
  const set = (k, v) => F((f) => ({ ...f, [k]: v }));
  async function save(e) {
    e.preventDefault();
    if(savingRef.current || fetching || fetchError || !(view ? allowed("upload") && Object.keys(files).length : allowed(form._id ? "edit" : "add"))) return;
    savingRef.current=true;
    B(true);
    try {
      const body = Object.fromEntries(
        groups.flatMap(([, fields]) => fields.map(([k]) => [k, form[k] || ""])),
      );
      if (form.vendorType !== undefined) body.vendorType = form.vendorType;
      body.status = form.status;
      body.tdsApplicable = !!form.tdsApplicable;
      const r = view ? { data: { vendor: form } } : await (form._id
        ? icAccountsApi.patch("/vendors/" + form._id, body)
        : icAccountsApi.post("/vendors", body));
      let saved = r.data.vendor;
      F(saved);
      for (const [slot, file] of Object.entries(files)) {
        if (!file) continue;
        if (!allowed("upload")) throw new Error("Vendor document upload permission required.");
        setUploading(true);
        const data = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result.split(",")[1]);
          reader.onerror = reject;
          reader.readAsDataURL(file);
        });
        saved = (
          await icAccountsApi.post(`/vendors/${saved._id}/documents/${slot}`, {
            name: file.name,
            data,
          })
        ).data.vendor;
        F(saved);
        Files((old) => {
          const next = { ...old };
          delete next[slot];
          return next;
        });
      }
      notify("success", "Vendor saved successfully");
      onSaved();
      close();
    } catch (e) {
      notify(
        "error",
        e.response?.data?.message ||
          "Save or document upload failed. Retry remaining files.",
      );
      onSaved();
    } finally {
      savingRef.current=false;
      setUploading(false);
      B(false);
    }
  }
  async function download(slot, preview) {
    if(downloading) return;
    setDownloading(slot);
    try {
      const r = await icAccountsApi.get(
        `/vendors/${form._id}/documents/${slot}`,
        { responseType: "blob" },
      );
      const url = URL.createObjectURL(r.data);
      if (preview) {
        window.open(url, "_blank", "noopener,noreferrer");
      } else {
        const a = document.createElement("a");
        a.href = url;
        a.download = form.documents[slot].name;
        a.click();
      }
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch {
      notify("error", "Unable to open document");
    } finally { setDownloading(""); }
  }
  return createPortal(
    <dialog
      ref={dialog}
      className="vo-modal"
      aria-labelledby="vo-modal-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <form onSubmit={save}>
        <header>
          <div className="vo-modal-title"><small>INTERCARTING · IC ACCOUNTS</small><h2 id="vo-modal-title">{view ? "View" : form._id ? "Edit" : "Add"} Vendor</h2></div>
          <button
            type="button"
            disabled={busy}
            onClick={close}
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </header>
        <div className="vo-body">
          {fetching ? <ICAccountsSkeleton variant="form" sections={6}/> : fetchError ? <ICState error message={fetchError} retry={retry}/> : <>
          <fieldset disabled={busy || view}>
            {groups.map(([title, fields]) => {
              const SectionIcon = sectionIcons[title];
              return <section className="vo-section" key={title}>
                <h3><SectionIcon size={15} aria-hidden="true" />{title}</h3>
                <div className="vo-grid">
                  {fields.map(([k, label]) => {
                    const [Icon, placeholder] = fieldMeta[k];
                    return <label key={k} className={['vendorName','address','remarks'].includes(k) ? 'vo-wide' : ''}>
                      <span>{label}{k === 'vendorName' && <span className="vo-required"> *</span>}</span>
                      <span className="vo-field">
                        <Icon size={15} aria-hidden="true" />
                        <input required={k === 'vendorName'} type={k === 'email' ? 'email' : k === 'onboardingDate' ? 'date' : 'text'}
                          placeholder={placeholder} value={form[k] || ''} onChange={(e) => set(k, e.target.value)} />
                      </span>
                    </label>;
                  })}
                </div>
              </section>;
            })}
            <div className="vo-grid vo-other-grid">
              <label>
                Status
                <select
                  value={form.status}
                  onChange={(e) => set("status", e.target.value)}
                >
                  <option>Active</option>
                  <option>Inactive</option>
                </select>
              </label>
              <label className="vo-check">
                <input
                  type="checkbox"
                  checked={!!form.tdsApplicable}
                  onChange={(e) => set("tdsApplicable", e.target.checked)}
                />{" "}
                TDS Applicable
              </label>
            </div>
          </fieldset>
          <h3><FileText size={15} aria-hidden="true" />Documents</h3>
          <div className="vo-grid">
            {Object.entries(slots).map(([slot, label]) => (
              <div key={slot} className="vo-document">
                <strong>{label}</strong>
                {allowed("upload") && (
                  <input
                    type="file" disabled={!allowed("upload") || busy}
                    accept=".pdf,.png,.jpg,.jpeg"
                    onChange={(e) => {
                      const f = e.target.files[0];
                      if (f && f.size > 5242880) {
                        notify("warning", "Maximum file size is 5 MB");
                        e.target.value = "";
                        return;
                      }
                      Files((old) => ({ ...old, [slot]: f }));
                    }}
                  />
                )}
                {form.documents?.[slot] && (
                  <div>
                    <button type="button" disabled={!allowed("download") || !!downloading} onClick={() => download(slot, true)}>
                      View
                    </button>{" "}
                    <button type="button" disabled={!allowed("download") || !!downloading} onClick={() => download(slot, false)}>
                      {downloading === slot ? <ICButtonBusy label="Downloading..."/> : "Download"}
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
          </>}
        </div>
        <footer>
          <button type="button" disabled={busy} onClick={close}>
            {view ? "Close" : "Cancel"}
          </button>
          {(!view || Object.keys(files).length > 0) && (
            <button className="vo-primary" disabled={busy || fetching || !!fetchError}>
              {busy ? <ICButtonBusy label={uploading ? "Uploading..." : "Saving..."}/> : "Save Vendor"}
            </button>
          )}
        </footer>
      </form>
    </dialog>,
    document.body
  );
}
