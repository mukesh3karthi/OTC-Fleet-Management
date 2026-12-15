"use strict";

const mongoose = require("mongoose");
const Month = require("../../models/icaccounts/ICAccountMonth");
const Entry = require("../../models/icaccounts/ICAccountEntry");
const CustomerBilling = require("../../models/icaccounts/ICCustomerBilling");
const Payment = require("../../models/icaccounts/ICAccountPayment");
const {
  BASIS_VALUES,
  calculateBillingPeriod,
  defaultBillingMonthBasis,
} = require("../../utils/billingPeriod");

// ======================================================
// INTERCARTING SOURCE - READ ONLY
// Never update or delete Intercarting operational records.
// ======================================================

const source = () => mongoose.connection.collection("intercartingvehicles");

const projection = {
  id: 1,
  vehicleNumber: 1,
  vehicleType: 1,
  vendorName: 1,
  transportProvider: 1,
  customerName: 1,
  siteName: 1,
  hireAmount: 1,
  dieselScope: 1,
  period: 1,
  vehicleInDate: 1,
  vehicleOutDate: 1,
  releasedAt: 1,
  status: 1,
};

// ======================================================
// NORMALIZE INTERCARTING HIRE AMOUNT
// ======================================================

const normalizeHireAmount = (value) => {
  if (value === null || value === undefined) {
    return null;
  }

  const cleaned = String(value)
    .trim()
    .replace(/^(?:INR|Rs\.?)\s*/i, "")
    .replace(/[₹,\s]/g, "");

  if (!/^\d+(\.\d+)?$/.test(cleaned)) {
    return null;
  }

  const amount = Number(cleaned);

  return Number.isFinite(amount) && amount >= 0 ? amount : null;
};

// ======================================================
// COMMON HELPERS
// ======================================================

const fail = (status, message) => {
  throw Object.assign(new Error(message), { status });
};

const monthKey = (m) => {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(m)) {
    fail(400, "Use YYYY-MM");
  }

  return m;
};

// Automatically calculate total calendar days in the month.
// December = 31, November = 30, February = 28 or 29.

const days = (m) =>
  new Date(Date.UTC(+m.slice(0, 4), +m.slice(5), 0)).getUTCDate();

const money = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

// ======================================================
// MONTHLY HIRE CALCULATION
// ======================================================

const norm = s => String(s || "").trim().replace(/\s+/g," ").toLowerCase();
const iso = d => d.toISOString().slice(0,10);
const dateOnly = v => { const s=String(v||"").slice(0,10); if(!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null; const d=new Date(s+"T00:00:00Z"); return Number.isFinite(+d)&&iso(d)===s?s:null; };
const count = (a,b) => Math.max(0,Math.round((Date.parse(b)-Date.parse(a))/86400000)+1);
function workedDays(from, to) {
  if (!dateOnly(from) || !dateOnly(to) || from > to) fail(400, "Select valid worked dates with From on or before To");
  return count(from, to);
}
async function billing(m,v,session) {
  const rule = await CustomerBilling.findOne({nameKey:norm(v.customerName)}).session(session).lean();
  const start = rule?.startDay ?? 1;
  const end = rule?.endDay ?? 0;
  const billingMonthBasis = rule?.billingMonthBasis || defaultBillingMonthBasis(v.customerName);
  const period = calculateBillingPeriod(m, {startDay:start,endDay:end,billingMonthBasis});
  const {billingFrom,billingTo} = period;
  const placement=dateOnly(v.vehicleInDate), release=dateOnly(v.vehicleOutDate);
  if ((v.vehicleInDate&&!placement)||(v.vehicleOutDate&&!release)) fail(400,`Invalid source vehicle dates: ${v.vehicleNumber}`);
  const workedFrom=placement&&placement>billingFrom?placement:billingFrom, workedTo=release&&release<billingTo?release:billingTo;
  if(workedFrom>workedTo) fail(400,`Vehicle ${v.vehicleNumber} outside billing period`);
  return {...period,billingDays:count(billingFrom,billingTo),workedFrom,workedTo,daysOnHire:workedDays(workedFrom,workedTo)};
}
async function noOverlap(e,session) {
 if (!e.workedFrom || !e.workedTo) return;
 const q={sourceVehicleId:e.sourceVehicleId,month:{$ne:e.month},workedFrom:{$lte:e.workedTo},workedTo:{$gte:e.workedFrom}};
 if(await Entry.exists(q).session(session)) fail(409,"Vehicle billing dates overlap another account month");
}
// Reading historical records must not apply a new rounding policy.
const financialInputs = e => JSON.stringify(["workedFrom","workedTo","hireAmount","workingDays","additional","hamali","diesel","induction","debit","recoveries","penalties","other","gst","tds","additionalTaxable"].map(k => k === "additionalTaxable" ? e[k] !== false : k === "workedFrom" || k === "workedTo" || k === "workingDays" ? e[k] ?? null : e[k] ?? 0));
function calculate(e, recalculate = false) {
  const saved = (key, value) => !recalculate && Number.isFinite(e[key]) ? e[key] : value;
  if (e.workingDays == null) {
    return {
      breakdownDays: 0,
      breakdownAmount: 0,
      revised: 0, gross: 0, gstAmount: 0, tdsAmount: 0,
      netPayable: 0,
      pending: true,
    };
  }

  const revised = saved("revised", money((e.hireAmount * e.workingDays) / (e.billingDays || days(e.month))));

  // Preserve historical fallbacks; new calculations deduct Hamali only once.
  const gross = saved("gross", money(revised + (recalculate ? 0 : e.additional) - e.hamali));

  const base = Math.max(0, gross - (recalculate || e.additionalTaxable ? 0 : e.additional));

  const gst = saved("gstAmount", recalculate ? money((revised * e.gst) / 100) : money((base * e.gst) / 100));
  const tds = saved("tdsAmount", money((base * e.tds) / 100));

  const breakdownDays = saved("breakdownDays", Math.max(
    0,
    (e.daysOnHire ?? days(e.month)) - e.workingDays,
  ));
  const breakdownAmount = saved("breakdownAmount", money((e.hireAmount * breakdownDays) / (e.billingDays || days(e.month))));

  return {
    breakdownDays,
    breakdownAmount,
    revised,
    gross,
    gstAmount: gst,
    tdsAmount: tds,

    netPayable: saved("netPayable", money(
      gross + gst - tds - e.debit - e.recoveries - e.penalties - e.other - (e.diesel || 0) - (e.induction || 0),
    )),

    pending: false,
  };
}

// ======================================================
// API ERROR HANDLER
// ======================================================

const wrap = (fn) => async (req, res, next) => {
  try {
    res.json({
      success: true,
      ...(await fn(req)),
    });
  } catch (e) {
    if (e.code === 11000) {
      e.status = 409;
    }

    if (e.name === "ValidationError" || e.name === "CastError") {
      e.status = 400;
    }

    next(e);
  }
};

// ======================================================
// MONTH TRANSACTION
// ======================================================

async function write(m, fn, allowLocked = false) {
  const session = await mongoose.startSession();

  try {
    let result;

    await session.withTransaction(async () => {
      const month = await Month.findOneAndUpdate(
        {
          month: m,
          ...(allowLocked ? {} : { locked: false }),
        },
        {
          $inc: { revision: 1 },
        },
        {
          new: true,
          session,
        },
      );

      if (!month) {
        fail(409, "Month missing or locked");
      }

      result = await fn(session, month);
    });

    return result;
  } finally {
    await session.endSession();
  }
}

// ======================================================
// FETCH VEHICLES FROM INTERCARTING
// READ ONLY - NO DATABASE MODIFICATION
// ======================================================

exports.customerBilling = wrap(async () => {
  const names = await source().distinct("customerName");
  const rules = await CustomerBilling.find().lean();
  const customers = new Map();
  for (const name of names) if (typeof name === "string" && name.trim()) customers.set(norm(name), {customerName:name.trim(),email:"",startDay:1,endDay:0,billingMonthBasis:defaultBillingMonthBasis(name),configured:false});
  for (const rule of rules) customers.set(rule.nameKey, {customerName:rule.customerName,email:rule.email || "",startDay:rule.startDay,endDay:rule.endDay,billingMonthBasis:rule.billingMonthBasis || defaultBillingMonthBasis(rule.customerName),configured:true});
  return {customers:[...customers.values()].sort((a,b)=>a.customerName.localeCompare(b.customerName))};
});
exports.saveCustomerBilling = wrap(async req => {
  const {customerName,startDay,endDay,billingMonthBasis} = req.body;
  if (typeof customerName !== "string" || !customerName.trim() || customerName.length>200 || !Number.isInteger(startDay) || startDay<1 || startDay>31 || !Number.isInteger(endDay) || endDay<0 || endDay>31 || !BASIS_VALUES.includes(billingMonthBasis)) fail(400,"Invalid customer billing period");
  const email = req.body.email;
  if (email !== undefined && (typeof email !== "string" || email.trim().length > 254 || (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())))) fail(400, "Enter a valid customer email");
  const nameKey=norm(customerName);
  const names=await source().distinct("customerName");
  const name=names.find(n=>typeof n === "string" && norm(n)===nameKey);
  if(!name) fail(400,"Select a customer from Intercarting");
  const customer=await CustomerBilling.findOneAndUpdate({nameKey},{$set:{customerName:name.trim(),startDay,endDay,billingMonthBasis,...(email !== undefined ? {email:email.trim()} : {})}},{upsert:true,new:true,runValidators:true});
  return {customer};
});

exports.vehicles = wrap(async (req) => {
  const vehicles = await source()
    .find({}, { projection })
    .sort({
      vendorName: 1,
      vehicleNumber: 1,
    })
    .toArray();

  return {
    vehicles: await Promise.all(vehicles.map(async (vehicle) => ({
      ...vehicle,

      // Convert only the API response.
      // Original Intercarting data remains unchanged.
      hireAmount: normalizeHireAmount(vehicle.hireAmount),
      ...(req.query.month ? await billing(monthKey(req.query.month),vehicle,null).catch(e=>({billingError:e.message})) : {}),
    }))),
  };
});

// ======================================================
// FETCH MONTHS
// ======================================================

exports.months = wrap(async () => ({
  months: await Month.find().sort({ month: -1 }).lean(),
}));

// Overview exposes saved totals and chart dimensions, never monthly-entry details.
exports.overview = wrap(async () => {
  const [months, entries, payments] = await Promise.all([
    Month.find().sort({ month: -1 }).lean(), Entry.find().lean(), Payment.find().lean(),
  ]);
  return { months: months.map(month => ({ month: month.month, locked: month.locked,
    entries: entries.filter(entry => entry.month === month.month).map(entry => {
      const values = calculate(entry);
      return { vendorName: entry.vendorName, siteName: entry.siteName,
        netPayable: values.netPayable, gstAmount: values.gstAmount, tdsAmount: values.tdsAmount };
    }),
    payments: payments.filter(payment => payment.month === month.month).map(payment => ({ vendorName: payment.vendorName, amount: payment.amount })),
  })) };
});

exports.backup = wrap(async () => {
  const [months, entries, payments] = await Promise.all([
    Month.find().sort({ month: -1 }).lean(),
    Entry.find().select(Object.keys(Entry.schema.paths).filter(key => key !== "__v").join(" ")).lean(),
    Payment.find().select(Object.keys(Payment.schema.paths).filter(key => key !== "__v").join(" ")).lean(),
  ]);
  return { months: months.map(month => ({ ...month,
    entries: entries.filter(entry => entry.month === month.month), payments: payments.filter(payment => payment.month === month.month),
  })) };
});

// ======================================================
// CREATE NEW MONTH
// ======================================================

exports.createMonth = wrap(async (req) => ({
  month: await Month.create({
    month: monthKey(req.body.month),
  }),
}));

// ======================================================
// FETCH MONTHLY ENTRIES
// ======================================================

exports.entries = wrap(async (req) => {
  const entries = await Entry.find({
    month: monthKey(req.params.month),
  }).lean();
  const missing = entries.filter((e) => !e.dieselScope?.trim());
  const ids = missing.map((e) => e.sourceVehicleId).filter(Boolean);
  const vehicles = ids.length
    ? await source()
        .find({ _id: { $in: ids } }, { projection: { dieselScope: 1 } })
        .toArray()
    : [];
  const scopes = new Map(vehicles.map((v) => [String(v._id), v.dieselScope]));
  return {
    entries: entries.map((e) => ({
      ...e,
      dieselScope:
        e.dieselScope?.trim() || scopes.get(String(e.sourceVehicleId)) || "",
      ...calculate(e),
    })),
  };
});

// ======================================================
// ADD SINGLE VEHICLE
// ======================================================

exports.addEntry = wrap(async (req) => {
  const m = monthKey(req.params.month);

  return write(m, async (session) => {
    const id = req.body.sourceVehicleId;

    if (!mongoose.isValidObjectId(id)) {
      fail(400, "Invalid vehicle ID");
    }

    // Read Intercarting vehicle details.
    const v = await source().findOne(
      {
        _id: new mongoose.Types.ObjectId(id),
      },
      {
        projection,
        session,
      },
    );

    if (!v) {
      fail(404, "Vehicle not found");
    }

    // Use manually confirmed rate if provided.
    // Otherwise fetch the existing Intercarting hire amount.
    const rate = req.body.hireAmount ?? normalizeHireAmount(v.hireAmount);

    if (typeof rate !== "number" || !Number.isFinite(rate) || rate < 0) {
      fail(400, "Confirm monthly hire amount");
    }

    if (req.body.confirmMonthlyRate !== true) {
      fail(400, "Confirm monthly rate and historical vehicle details");
    }

    // Default to full calendar month.
    const period = await billing(m,v,session);
    await noOverlap({...period,month:m,sourceVehicleId:v._id},session);
    const n = period.daysOnHire;

    if (!Number.isInteger(n) || n < 0 || n > period.billingDays) {
      fail(400, "Confirm days on hire for billing month");
    }

    const [entry] = await Entry.create(
      [
        {
          month: m,
          sourceVehicleId: v._id,

          vehicleNumber: v.vehicleNumber,
          vehicleType: v.vehicleType,
          vendorName: v.vendorName,
          customerName: v.customerName,
          siteName: v.siteName,
          dieselScope: v.dieselScope || "",

          period: v.period,
          vehicleInDate: v.vehicleInDate,
          vehicleOutDate: v.vehicleOutDate,

          hireAmount: rate,
          ...period,
          daysOnHire: n,

          // Keep blank until accounts team enters days.
          workingDays: null,
        },
      ],
      { session },
    );

    return { entry };
  });
});

// ======================================================
// UPDATE MONTHLY ENTRY
// ======================================================

exports.updateEntry = wrap(async (req) =>
  write(monthKey(req.params.month), async (session) => {
    const e = await Entry.findOne({
      _id: req.params.id,
      month: req.params.month,
    }).session(session);

    if (!e) {
      fail(404, "Entry not found");
    }

    const previousInputs = financialInputs(e);

    for (const k of ["workedFrom", "workedTo"]) {
      if (!Object.hasOwn(req.body, k)) continue;
      const value = req.body[k];
      if (value === null || value === "") { e[k] = null; continue; }
      if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) fail(400, "Invalid worked date");
      const d = new Date(value + "T00:00:00.000Z");
      if (!Number.isFinite(d.getTime()) || d.toISOString().slice(0, 10) !== value) fail(400, "Invalid worked date");
      e[k] = value;
    }
    if (e.workedFrom && e.workedTo && e.workedFrom > e.workedTo) fail(400, "To date cannot be earlier than From date");

    for (const k of [
      "hireAmount",
      "workingDays",
      "hamali",
      "diesel",
      "induction",
      "debit",
      "recoveries",
      "penalties",
      "other",
      "gst",
      "tds",
      "remarks",
    ]) {
      if (Object.hasOwn(req.body, k)) {
        if (k === "gst" && (typeof req.body[k] !== "number" || !Number.isFinite(req.body[k]) || (![0,5,18].includes(req.body[k]) && req.body[k] !== e.gst))) fail(400, "Select GST 0%, 5% or 18%; an unchanged historical rate may be retained");
        e[k] = req.body[k];
      }
    }

    if (financialInputs(e) !== previousInputs) {
    // Preserve saved billing dates; legacy entries retain their original calendar month.
    const billingFrom = e.billingFrom || e.month + "-01";
    const billingTo = e.billingTo || e.month + "-" + days(e.month);
    if (!dateOnly(billingFrom) || !dateOnly(billingTo) || billingFrom > billingTo) fail(400, "Invalid saved billing period");
    if (!dateOnly(e.workedFrom) || !dateOnly(e.workedTo) || e.workedFrom > e.workedTo || e.workedFrom < billingFrom || e.workedTo > billingTo) fail(400, "Select valid vehicle dates inside the saved billing period");
    // Derive from validated dates; never accept a submitted day count.
    e.daysOnHire = workedDays(e.workedFrom, e.workedTo);
    e.billingDays = count(billingFrom, billingTo);
    if (e.workingDays !== null && (!Number.isInteger(e.workingDays) || e.workingDays < 0 || e.workingDays > e.daysOnHire)) fail(400, "Correct Working Days: enter a whole number from 0 to Days on Hire");
    await noOverlap(e, session);
    e.set(calculate(e, true));
    }

    await e.save({ session });

    await checkBalance(e.month, e.vendorName, session);

    return {
      entry: {
        ...e.toObject(),
        ...calculate(e),
      },
    };
  }),
);

// ======================================================
// CHECK VENDOR PAYMENT BALANCE
// ======================================================

async function checkBalance(month, vendorName, session) {
  const entries = await Entry.find({
    month,
    vendorName,
  })
    .session(session)
    .lean();

  const payments = await Payment.find({
    month,
    vendorName,
  })
    .session(session)
    .lean();

  const payable = money(
    entries.reduce((s, e) => s + calculate(e).netPayable, 0),
  );

  const paid = money(payments.reduce((s, p) => s + p.amount, 0));

  if (paid > Math.max(0, payable)) {
    fail(409, "Payments exceed vendor payable");
  }
}

// ======================================================
// FETCH PAYMENTS
// ======================================================

exports.payments = wrap(async (req) => ({
  payments: await Payment.find({
    month: monthKey(req.params.month),
  })
    .sort({ date: -1 })
    .lean(),
}));

// ======================================================
// ADD PAYMENT
// ======================================================

exports.addPayment = wrap(async (req) =>
  write(
    monthKey(req.params.month),
    async (session) => {
      const { vendorName, amount, date, mode, reference, remarks } = req.body;

      if (
        typeof amount !== "number" ||
        !Number.isFinite(amount) ||
        amount <= 0 ||
        money(amount) !== amount ||
        !/^\d{4}-\d{2}-\d{2}$/.test(date || "") ||
        !reference?.trim() ||
        !vendorName?.trim()
      ) {
        fail(400, "Invalid payment details");
      }

      const vendorExists = await Entry.exists({
        month: req.params.month,
        vendorName,
      }).session(session);

      if (!vendorExists) {
        fail(404, "Vendor not in month");
      }

      const [payment] = await Payment.create(
        [
          {
            month: req.params.month,
            vendorName,
            amount,
            date,
            mode,
            reference: reference.trim(),
            remarks,
          },
        ],
        { session },
      );

      await checkBalance(req.params.month, vendorName, session);

      return { payment };
    },
    true,
  ),
);

// ======================================================
// LOCK / UNLOCK MONTH
// ======================================================

exports.lock = wrap(async (req) =>
  write(
    monthKey(req.params.month),
    async (session, month) => {
      if (typeof req.body.locked !== "boolean") {
        fail(400, "locked must be boolean");
      }

      if (
        req.body.locked &&
        (await Entry.exists({
          month: month.month,
          workingDays: null,
        }).session(session))
      ) {
        fail(409, "Complete working days first");
      }

      month.locked = req.body.locked;

      await month.save({ session });

      return { month };
    },
    true,
  ),
);

// ======================================================
// BULK IMPORT VEHICLES
// FETCH HIRE AMOUNT FROM INTERCARTING
// DEFAULT DAYS ON HIRE TO FULL MONTH
// ======================================================

exports.importEntries = wrap(async (req) => {
  const m = monthKey(req.params.month);
  const items = req.body.items;

  if (
    req.body.confirmMonthlyRate !== true ||
    !Array.isArray(items) ||
    !items.length ||
    items.length > 500
  ) {
    fail(400, "Confirm 1–500 vehicle records");
  }

  return write(m, async (session) => {
    const seen = new Set();
    const docs = [];

    // Total calendar days of selected month.
    const fullMonthDays = days(m);

    for (const item of items) {
      if (!item || typeof item !== "object") {
        fail(400, "Invalid vehicle record");
      }

      const id = item.sourceVehicleId;

      // Validate vehicle ID.
      if (typeof id !== "string" || !mongoose.isValidObjectId(id)) {
        fail(400, "Invalid vehicle ID");
      }

      const objectId = new mongoose.Types.ObjectId(id);

      const normalizedId = objectId.toString();

      if (seen.has(normalizedId)) {
        fail(400, "Duplicate vehicle selected");
      }

      seen.add(normalizedId);

      // READ ONLY: Fetch existing Intercarting data.
      const v = await source().findOne(
        {
          _id: objectId,
        },
        {
          projection,
          session,
        },
      );

      if (!v || !v.vendorName?.trim()) {
        fail(400, "Vehicle or vendor missing");
      }

      // ==========================================
      // AUTOMATIC MONTHLY HIRE AMOUNT
      // ==========================================

      const hireAmount = item.hireAmount ?? normalizeHireAmount(v.hireAmount);

      if (
        typeof hireAmount !== "number" ||
        !Number.isFinite(hireAmount) ||
        hireAmount < 0
      ) {
        fail(
          400,
          `Invalid or missing hire amount for ${v.vehicleNumber || id}`,
        );
      }

      // ==========================================
      // AUTOMATIC FULL MONTH DAYS
      // ==========================================

      const period = await billing(m,v,session);
      await noOverlap({...period,month:m,sourceVehicleId:v._id},session);
      const daysOnHire = period.daysOnHire;

      if (
        !Number.isInteger(daysOnHire) ||
        daysOnHire < 0 ||
        daysOnHire > period.billingDays
      ) {
        fail(400, `Invalid days on hire for ${v.vehicleNumber || id}`);
      }

      // Prevent duplicate monthly entries.
      const alreadyExists = await Entry.exists({
        month: m,
        sourceVehicleId: v._id,
      }).session(session);

      if (alreadyExists) {
        fail(
          409,
          `Vehicle ${v.vehicleNumber || id} already exists in this month`,
        );
      }

      // Save only in IC Accounts collection.
      docs.push({
        month: m,
        sourceVehicleId: v._id,

        vehicleNumber: v.vehicleNumber,
        vehicleType: v.vehicleType,
        vendorName: v.vendorName,
        customerName: v.customerName,
        siteName: v.siteName,
        dieselScope: v.dieselScope || "",

        period: v.period,
        vehicleInDate: v.vehicleInDate,
        vehicleOutDate: v.vehicleOutDate,

        hireAmount,
        ...period,
        daysOnHire,

        // Working days remain blank after import.
        workingDays: null,
      });
    }

    // Writes ONLY to icaccountentries.
    // Intercarting collection is never modified.
    await Entry.insertMany(docs, { session });

    return {
      imported: docs.length,
    };
  });
});
