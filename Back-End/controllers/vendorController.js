const mongoose = require("mongoose");
const Vendor = require("../models/Vendor");
const keys = [
  "vendorName",
  "vendorType",
  "contactPerson",
  "mobile",
  "email",
  "address",
  "city",
  "state",
  "pinCode",
  "gstNumber",
  "panNumber",
  "accountHolder",
  "bankName",
  "accountNumber",
  "ifsc",
  "branch",
  "onboardingDate",
  "remarks",
  "status",
  "tdsApplicable",
];
const slots = ["pan", "gst", "cheque", "agreement"];
const norm = (s) => s.trim().replace(/\s+/g, " ").toLowerCase();
const fail = (status, message) => {
  throw Object.assign(new Error(message), { status });
};
const wrap = (fn) => async (req, res, next) => {
  try {
    await fn(req, res);
  } catch (e) {
    if (e.code === 11000)
      return res.status(409).json({ message: "Vendor already exists" });
    if (e.name === "ValidationError" || e.name === "CastError")
      return res.status(400).json({ message: "Invalid vendor details" });
    next(e);
  }
};
function clean(body) {
  const out = {};
  for (const k of keys) {
    if (!Object.hasOwn(body, k)) continue;
    if (k === "tdsApplicable") {
      if (typeof body[k] !== "boolean") fail(400, "Invalid TDS value");
      out[k] = body[k];
      continue;
    }
    if (typeof body[k] !== "string") fail(400, "Invalid " + k);
    out[k] = body[k].trim();
  }
  if (Object.hasOwn(out, "vendorName")) {
    if (!out.vendorName) fail(400, "Vendor name required");
    out.nameKey = norm(out.vendorName);
  }
  return out;
}
function publicRow(v) {
  const o = v.toObject();
  o.documents = Object.fromEntries(
    Array.from(v.documents || []).map(([k, d]) => [
      k,
      { name: d.name, mime: d.mime },
    ]),
  );
  delete o.nameKey;
  return o;
}
exports.list = wrap(async (req, res) => {
  const vendors = await Vendor.find()
    .select("vendorName vendorType contactPerson mobile email gstNumber status")
    .sort("vendorName")
    .lean();
  const names = await mongoose.connection
    .collection("intercartingvehicles")
    .distinct("vendorName");
  const known = new Set(vendors.map((v) => norm(v.vendorName)));
  for (const name of names) {
    if (typeof name !== "string" || !name.trim() || known.has(norm(name)))
      continue;
    known.add(norm(name));
    vendors.push({ vendorName: name.trim(), status: "Pending onboarding" });
  }
  res.json({ vendors });
});
exports.detail = wrap(async (req, res) => {
  const v = await Vendor.findById(req.params.id).select("+documents");
  if (!v) fail(404, "Vendor not found");
  res.json({ vendor: publicRow(v) });
});
exports.save = wrap(async (req, res) => {
  const v = req.params.id
    ? await Vendor.findById(req.params.id).select("+documents")
    : new Vendor();
  if (!v) fail(404, "Vendor not found");
  v.set(clean(req.body));
  if (!v.vendorName) fail(400, "Vendor name required");
  await v.save();
  res.json({ vendor: publicRow(v) });
});
exports.upload = wrap(async (req, res) => {
  const { slot } = req.params;
  if (!slots.includes(slot)) fail(400, "Invalid document type");
  const { name, data } = req.body;
  if (
    typeof name !== "string" ||
    name.length > 200 ||
    typeof data !== "string" ||
    data.length > 7000000 ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(data)
  )
    fail(400, "Invalid document");
  const b = Buffer.from(data, "base64");
  if (b.length > 5 * 1024 * 1024) fail(400, "Maximum file size is 5 MB");
  const mime =
    b.subarray(0, 5).toString() === "%PDF-"
      ? "application/pdf"
      : b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
        ? "image/png"
        : b[0] === 255 && b[1] === 216 && b[2] === 255
          ? "image/jpeg"
          : null;
  if (!mime) fail(400, "Only PDF, PNG and JPEG allowed");
  const v = await Vendor.findById(req.params.id).select("+documents");
  if (!v) fail(404, "Vendor not found");
  const total =
    Array.from(v.documents || [])
      .filter(([k]) => k !== slot)
      .reduce((s, [, d]) => s + d.data.length, 0) + b.length;
  if (total > 12 * 1024 * 1024)
    fail(400, "Total documents must be below 12 MB");
  if (!v.documents) v.documents = new Map();
  v.documents.set(slot, { name: name.replace(/[\r\n]/g, ""), mime, data: b });
  await v.save();
  res.json({ vendor: publicRow(v) });
});
exports.download = wrap(async (req, res) => {
  const v = await Vendor.findById(req.params.id).select("+documents");
  const d = v?.documents?.get(req.params.slot);
  if (!d) fail(404, "Document not found");
  res.set("X-Content-Type-Options", "nosniff");
  res.attachment(d.name);
  res.type(d.mime).send(d.data);
});
