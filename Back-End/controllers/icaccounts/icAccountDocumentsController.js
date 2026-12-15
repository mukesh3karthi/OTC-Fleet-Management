"use strict";
const fs = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");
const mongoose = require("mongoose");
const multer = require("multer");
const Entry = require("../../models/icaccounts/ICAccountEntry");
const Month = require("../../models/icaccounts/ICAccountMonth");
const Document = require("../../models/icaccounts/ICAccountDocument");
const TYPES = ["Vendor Invoice", "Monthly Log Sheet", "Diesel Statement", "Breakdown Report", "Induction Document", "Payment Supporting Document", "Other Document"];
const MAX_SIZE = 10 * 1024 * 1024;
let storageReady;
const initialize = () => storageReady ||= (async () => {
  await Document.createCollection();
  await Document.createIndexes();
})().catch(error => { storageReady = null; throw error; });
const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const wrap = handler => (req, res, next) => Promise.resolve(handler(req, res)).catch(next);
const publicDocument = record => ({ id: String(record._id), entryId: String(record.entryId), month: record.month,
  vehicleNumber: record.vehicleNumber, documentType: record.documentType, originalName: record.originalName,
  mimeType: record.mimeType, size: record.size, uploadedBy: record.uploadedBy, uploadedAt: record.createdAt });
const actor = req => req.employeeIdentity
  ? `${req.employeeIdentity.employeeCode} · ${req.employeeIdentity.employeeName}`
  : req.icaSession?.username;
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_SIZE, files: 1, fields: 3, fieldSize: 2048 } }).single("file");
exports.uploadFile = (req, res, next) => upload(req, res, error => {
  if (error) return res.status(error.code === "LIMIT_FILE_SIZE" ? 413 : 400).json({ success: false, message: error.code === "LIMIT_FILE_SIZE" ? "Each document must be 10 MB or smaller." : "Invalid document upload." });
  next();
});
function directory() {
  const folder = path.resolve(process.env.IC_ACCOUNTS_DOCUMENT_DIR || path.join(__dirname, "../../private/ic-accounts"));
  const publicUploads = path.resolve(__dirname, "../../uploads");
  if (folder === publicUploads || folder.startsWith(publicUploads + path.sep)) fail(503, "Accounts documents must be stored outside public uploads.");
  return folder;
}
function referencePath(reference) {
  if (!/^[a-f0-9]{64}$/.test(reference || "")) fail(404, "Document unavailable.");
  return path.join(directory(), reference);
}
function validateFile(file) {
  if (!file || !Buffer.isBuffer(file.buffer) || !file.buffer.length) fail(400, "Choose a document to upload.");
  if (file.buffer.length > MAX_SIZE) fail(413, "Each document must be 10 MB or smaller.");
  const name = path.basename(String(file.originalname).replace(/\\/g, "/")).replace(/[\x00-\x1f\x7f]/g, "_").slice(0, 180);
  const extension = path.extname(name).toLowerCase(), bytes = file.buffer;
  const ole = bytes.subarray(0, 8).equals(Buffer.from([0xd0,0xcf,0x11,0xe0,0xa1,0xb1,0x1a,0xe1]));
  let mime;
  if (extension === ".pdf" && bytes.subarray(0, 5).toString() === "%PDF-") {
    if (/\/(?:JavaScript|JS|Launch|EmbeddedFile)\b/.test(bytes.toString("latin1"))) fail(400, "Active or embedded PDF content is not supported.");
    mime = "application/pdf";
  } else if ([".jpg", ".jpeg"].includes(extension) && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) mime = "image/jpeg";
  else if (extension === ".png" && bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) mime = "image/png";
  else if (extension === ".doc" && ole) mime = "application/msword";
  else if (extension === ".xls" && ole) mime = "application/vnd.ms-excel";
  else if ([".docx", ".xlsx"].includes(extension) && bytes.length >= 4 && bytes.readUInt32LE(0) === 0x04034b50) {
    // Inspect ZIP central-directory names without expanding untrusted archives.
    const names = [];
    for (let i = 0; i + 46 <= bytes.length; i++) if (bytes.readUInt32LE(i) === 0x02014b50) {
      const n = bytes.readUInt16LE(i + 28), extra = bytes.readUInt16LE(i + 30), comment = bytes.readUInt16LE(i + 32);
      if (i + 46 + n + extra + comment > bytes.length) fail(400, "Invalid Office document.");
      names.push(bytes.subarray(i + 46, i + 46 + n).toString("utf8")); i += 45 + n + extra + comment;
    }
    const main = extension === ".docx" ? "word/document.xml" : "xl/workbook.xml";
    if (!names.includes("[Content_Types].xml") || !names.includes(main) || names.some(n => /(?:^|\/)\.\.(?:\/|$)|vbaproject\.bin|\.exe$/i.test(n))) fail(400, "Invalid or macro-enabled Office document.");
    mime = extension === ".docx" ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  }
  if (!mime) fail(400, "Choose a valid PDF, Excel, Word, JPG, JPEG or PNG document.");
  return { originalName: name, mimeType: mime, size: bytes.length, checksum: crypto.createHash("sha256").update(bytes).digest("hex") };
}
async function entry(req) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(req.params.month) || !mongoose.isValidObjectId(req.params.id)) fail(400, "Invalid account month or entry.");
  const row = await Entry.findOne({ _id: req.params.id, month: req.params.month }).lean();
  if (!row) fail(404, "Monthly entry not found.");
  return row;
}
async function write(req, handler) {
  const session = await mongoose.startSession();
  try { return await session.withTransaction(async () => {
    // Serialize attachment modifications with the existing lock/revision workflow.
    const month = await Month.findOneAndUpdate({ month: req.params.month, locked: false }, { $inc: { revision: 1 } }, { new: true, session });
    if (!month) fail(409, "Month missing or locked. Documents are read-only.");
    return handler(session);
  }); } finally { await session.endSession(); }
}
exports.list = wrap(async (req, res) => {
  await entry(req);
  const rows = await Document.find({ entryId: req.params.id, month: req.params.month, removedAt: null }).sort({ createdAt: 1 }).lean();
  res.set("Cache-Control", "no-store, private").json({ success: true, documents: rows.map(publicDocument), types: TYPES, maxSize: MAX_SIZE });
});
exports.create = wrap(async (req, res) => {
  const row = await entry(req), user = actor(req);
  if (!user) fail(401, "Verified Accounts identity required.");
  if (!(await Month.findOne({ month: req.params.month, locked: false }).lean())) fail(409, "Month missing or locked. Documents are read-only.");
  if (!TYPES.includes(req.body.documentType) || !/^[a-f0-9-]{32,64}$/i.test(req.body.uploadId || "")) fail(400, "Choose a valid document type and upload identifier.");
  const info = validateFile(req.file);
  await initialize();
  const existing = await Document.findOne({ entryId: row._id, uploadId: req.body.uploadId }).select("+checksum").lean();
  if (existing) {
    if (existing.removedAt || existing.checksum !== info.checksum || existing.documentType !== req.body.documentType) fail(409, "This upload identifier was already used.");
    return res.json({ success: true, document: publicDocument(existing), duplicate: true });
  }
  const reference = crypto.randomBytes(32).toString("hex");
  await fs.mkdir(directory(), { recursive: true, mode: 0o700 });
  await fs.writeFile(referencePath(reference), req.file.buffer, { flag: "wx", mode: 0o600 });
  let saved = false;
  try {
    const document = await write(req, async session => {
      const [created] = await Document.create([{ entryId: row._id, month: row.month, sourceVehicleId: row.sourceVehicleId,
        vehicleNumber: row.vehicleNumber, documentType: req.body.documentType, ...info, fileReference: reference,
        uploadId: req.body.uploadId, uploadedBy: user }], { session });
      return created;
    });
    saved = true; res.status(201).json({ success: true, document: publicDocument(document) });
  } finally { if (!saved) await fs.unlink(referencePath(reference)).catch(() => {}); }
});
exports.download = wrap(async (req, res) => {
  await entry(req);
  if (!mongoose.isValidObjectId(req.params.documentId)) fail(404, "Document not found.");
  const record = await Document.findOne({ _id: req.params.documentId, entryId: req.params.id, month: req.params.month, removedAt: null }).select("+fileReference").lean();
  if (!record) fail(404, "Document not found.");
  res.set({ "Cache-Control": "no-store, private", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "sandbox; default-src 'none'" });
  const inline = req.query.preview === "1" && ["application/pdf", "image/jpeg", "image/png"].includes(record.mimeType);
  res.attachment(record.originalName); res.type(record.mimeType);
  if (inline) res.set("Content-Disposition", res.get("Content-Disposition").replace(/^attachment/, "inline"));
  res.sendFile(referencePath(record.fileReference));
});
exports.remove = wrap(async (req, res) => {
  await entry(req);
  if (!actor(req) || req.body.confirmed !== true || !mongoose.isValidObjectId(req.params.documentId)) fail(400, "Confirm removal of this document.");
  await write(req, async session => {
    const removed = await Document.findOneAndUpdate({ _id: req.params.documentId, entryId: req.params.id, month: req.params.month, removedAt: null },
      { $set: { removedAt: new Date(), removedBy: actor(req) } }, { new: true, session });
    if (!removed && !(await Document.findOne({ _id: req.params.documentId, entryId: req.params.id, month: req.params.month, removedAt: { $ne: null } }).session(session).lean())) fail(404, "Document not found.");
  });
  res.json({ success: true });
});
exports.validateFile = validateFile;
exports.TYPES = TYPES;
exports.MAX_SIZE = MAX_SIZE;
