import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { Paperclip, Upload, Eye, Download, Trash2, X } from "lucide-react";
import { icAccountsApi } from "./icAccountsApi";
import { ICButtonBusy } from "./ICAccountsSkeleton";
import "./supportingdocuments.css";

const extensions = /\.(pdf|xls|xlsx|doc|docx|jpe?g|png)$/i;
const message = error => error.response?.data?.message || error.message || "Document request failed.";
const SupportingDocuments = forwardRef(function SupportingDocuments({ month, entryId, locked, canEdit, busy }, ref) {
  const base = `/months/${month}/entries/${entryId}/documents`;
  const [documents, setDocuments] = useState([]), [pending, setPending] = useState([]);
  const [removals, setRemovals] = useState(new Set()), [types, setTypes] = useState([]);
  const [type, setType] = useState(""), [error, setError] = useState("");
  const [loading, setLoading] = useState(true), [working, setWorking] = useState(false), [preview, setPreview] = useState(null);
  const input = useRef(null), gate = useRef(false), limit = useRef(10 * 1024 * 1024);
  const mutable = canEdit && !locked && !busy && !working && !loading;
  const load = async () => {
    setLoading(true); setError("");
    try {
      const { data } = await icAccountsApi.get(base);
      setDocuments(data.documents); setTypes(data.types); limit.current = data.maxSize;
      setType(previous => previous || data.types[0]);
    } catch (failure) { setError(message(failure)); }
    finally { setLoading(false); }
  };
  useEffect(() => { let active = true;
    icAccountsApi.get(base).then(({ data }) => {
      if (!active) return;
      setDocuments(data.documents); setTypes(data.types); limit.current = data.maxSize; setType(data.types[0]);
    }).catch(failure => { if (active) setError(message(failure)); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [base]);
  useEffect(() => () => { if (preview?.url) URL.revokeObjectURL(preview.url); }, [preview]);
  async function choose(files) {
    if (!mutable || !type) return;
    setError("");
    const additions = [];
    for (const file of files) {
      if (pending.length + additions.length >= 10) { setError("Select up to 10 new documents per save."); break; }
      if (!extensions.test(file.name) || !file.size || file.size > limit.current) { setError("Choose supported documents of 10 MB or smaller."); continue; }
      // Check common file signatures before queueing; the server performs authoritative validation.
      const bytes = new Uint8Array(await file.slice(0, 8).arrayBuffer());
      const name = file.name.toLowerCase();
      const matches = name.endsWith(".pdf") ? String.fromCharCode(...bytes.slice(0, 5)) === "%PDF-"
        : /\.jpe?g$/.test(name) ? bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
        : name.endsWith(".png") ? [137,80,78,71,13,10,26,10].every((n, i) => bytes[i] === n)
        : /\.(docx|xlsx)$/.test(name) ? bytes[0] === 80 && bytes[1] === 75
        : [208,207,17,224,161,177,26,225].every((n, i) => bytes[i] === n);
      if (!matches) { setError(`The contents of ${file.name} do not match its file type.`); continue; }
      additions.push({ id: crypto.randomUUID(), file, documentType: type, status: "queued", progress: 0 });
    }
    setPending(previous => [...previous, ...additions]);
    if (input.current) input.current.value = "";
  }
  useImperativeHandle(ref, () => ({
    async flush() {
      if (!pending.length && !removals.size) return;
      if (!canEdit || locked || gate.current) throw new Error("Document changes are not available.");
      gate.current = true; setWorking(true); setError("");
      let failed = false;
      try {
        for (const item of pending) {
          setPending(rows => rows.map(row => row.id === item.id ? { ...row, status: "uploading", progress: 0 } : row));
          const form = new FormData(); form.append("file", item.file); form.append("documentType", item.documentType); form.append("uploadId", item.id);
          try {
            const { data } = await icAccountsApi.post(base, form, { headers: { "Content-Type": undefined }, timeout: 60000,
              onUploadProgress: event => setPending(rows => rows.map(row => row.id === item.id ? { ...row, progress: Math.round((event.loaded / (event.total || item.file.size)) * 100) } : row)) });
            setDocuments(rows => rows.some(row => row.id === data.document.id) ? rows : [...rows, data.document]);
            setPending(rows => rows.filter(row => row.id !== item.id));
          } catch (failure) {
            failed = true;
            setPending(rows => rows.map(row => row.id === item.id ? { ...row, status: "failed", error: message(failure) } : row));
          }
        }
        if (failed) throw new Error("Some documents failed. Successful uploads are saved; click Save to retry only failed files.");
        for (const id of removals) {
          await icAccountsApi.post(`${base}/${id}/remove`, { confirmed: true });
          setDocuments(rows => rows.filter(row => row.id !== id));
          setRemovals(previous => { const next = new Set(previous); next.delete(id); return next; });
        }
      } catch (failure) { setError(message(failure)); throw failure; }
      finally { gate.current = false; setWorking(false); }
    },
  }));
  async function fileAction(document, view) {
    setError("");
    try {
      const response = await icAccountsApi.get(`${base}/${document.id}${view ? "?preview=1" : ""}`, { responseType: "blob" });
      const url = URL.createObjectURL(response.data);
      if (view && ["application/pdf", "image/jpeg", "image/png"].includes(document.mimeType)) setPreview({ ...document, url });
      else { const link = window.document.createElement("a"); link.href = url; link.download = document.originalName; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
    } catch (failure) { setError(message(failure)); }
  }
  return <section className="me-edit-section me-documents">
    <h3><Paperclip size={15} aria-hidden="true" />Supporting Documents <small>{documents.length + pending.length} · Optional</small></h3>
    {loading ? <ICButtonBusy label="Loading documents..." /> : <>
      {canEdit && !locked && <>
        <label>Document Type<select value={type} disabled={!mutable} onChange={event => setType(event.target.value)}>{types.map(value => <option key={value}>{value}</option>)}</select></label>
        <div className="me-document-drop" onDragOver={event => event.preventDefault()} onDrop={event => { event.preventDefault(); choose(Array.from(event.dataTransfer.files)); }}>
          <Upload size={19} /><span>Drop files here or <button type="button" disabled={!mutable} onClick={() => input.current.click()}>Browse Files</button></span><small>PDF, Excel, Word, JPG, JPEG, PNG · 10 MB per file</small>
          <input ref={input} type="file" hidden multiple accept=".pdf,.xls,.xlsx,.doc,.docx,.jpg,.jpeg,.png" onChange={event => choose(Array.from(event.target.files))} />
        </div>
      </>}
      {locked && <p>Month locked. Documents can be viewed and downloaded.</p>}
      {!!pending.length && <ul className="me-document-queue">{pending.map(item => <li key={item.id}>
        <span>{item.file.name}<small>{item.status === "uploading" ? `Uploading ${item.progress}%` : item.error || "Pending save"}</small></span>
        <select aria-label={`Document type for ${item.file.name}`} value={item.documentType} disabled={!mutable || item.status === "failed"} onChange={event => setPending(rows => rows.map(row => row.id === item.id ? { ...row, documentType: event.target.value } : row))}>{types.map(value => <option key={value}>{value}</option>)}</select>
        <button type="button" title="Remove selected file" disabled={!mutable} onClick={() => setPending(rows => rows.filter(row => row.id !== item.id))}><X size={14} /></button>
      </li>)}</ul>}
      {!!documents.length && <div className="me-document-list"><table><thead><tr>{["#", "Document Name", "Document Type", "File Size", "Uploaded Date", "Uploaded By", "Actions"].map(title => <th key={title}>{title}</th>)}</tr></thead><tbody>{documents.map((document, index) => <tr key={document.id} className={removals.has(document.id) ? "me-document-removing" : ""}>
        <td>{index + 1}</td><td>{document.originalName}</td><td>{document.documentType}</td><td>{(document.size / 1024).toFixed(1)} KB</td><td>{new Date(document.uploadedAt).toLocaleDateString("en-IN")}</td><td>{document.uploadedBy}</td><td>
          {["application/pdf", "image/jpeg", "image/png"].includes(document.mimeType) && <button type="button" title="View document" onClick={() => fileAction(document, true)}><Eye size={14} /></button>}
          <button type="button" title="Download document" onClick={() => fileAction(document, false)}><Download size={14} /></button>
          {canEdit && !locked && <button type="button" title={removals.has(document.id) ? "Undo removal" : "Remove document"} disabled={!mutable} onClick={() => {
            if (!removals.has(document.id) && !window.confirm(`Remove ${document.originalName} when saving?`)) return;
            setRemovals(previous => { const next = new Set(previous); if (next.has(document.id)) next.delete(document.id); else next.add(document.id); return next; });
          }}><Trash2 size={14} /></button>}
        </td></tr>)}</tbody></table></div>}
      {!documents.length && !pending.length && <p>No supporting documents saved.</p>}
    </>}
    {error && <p role="alert">{error} <button type="button" disabled={working || busy} onClick={load}>Refresh documents</button></p>}
    {preview && <div className="me-document-preview" role="dialog" aria-modal="true" aria-label={preview.originalName}>
      <header><strong>{preview.originalName}</strong><button type="button" onClick={() => setPreview(null)} aria-label="Close document preview"><X size={17} /></button></header>
      {preview.mimeType.startsWith("image/") ? <img src={preview.url} alt={preview.originalName} /> : <iframe sandbox="" title={preview.originalName} src={preview.url} />}
    </div>}
  </section>;
});
export default SupportingDocuments;
