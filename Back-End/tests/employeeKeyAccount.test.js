"use strict";
// Real Express routes, authentication and business controllers; in-memory model IO only.
// Never connect to MongoDB or write production records.
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const mongoose = require("mongoose");
const express = require("express");
const bcrypt = require("bcryptjs");
const { Employee, EmployeeCredential } = require("../models/administration/Employee");
const { Role } = require("../models/administration/Role");
const { EmployeePermission } = require("../models/administration/EmployeePermission");
const TripOrder = require("../models/Triporder");
const Vehicle = require("../models/Intercarting");
const CustomerBilling = require("../models/icaccounts/ICCustomerBilling");
const KeyAccountUser = require("../models/KeyAccountUser");
process.env.ADMIN_USERNAME = "fixture-admin";
process.env.ADMIN_PASSWORD = "fixture-admin-password";
process.env.JWT_SECRET = "isolated-test-secret-never-used-in-production";
const permissions = require("../models/administration/Role").registry.filter(module => module.key === "dashboard" || module.key.startsWith("orderManagement")).flatMap(module => module.actions.map(action => module.key + "." + action.key));
const employee = { _id: new mongoose.Types.ObjectId(), employeeCode: "OTL-RSV023", employeeName: "Employee A", designation: "Account Executive", assignedRole: new mongoose.Types.ObjectId().toString() };
const employeeB = { _id: new mongoose.Types.ObjectId(), employeeCode: "OTL-RSV024", employeeName: "Employee B", designation: "Engineer", assignedRole: null };
const employees = [employee, employeeB];
const salt = "1".repeat(32);
const passwordHash = "scrypt$32768$8$3$" + salt + "$" + crypto.scryptSync("Fixture-password-123", salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }).toString("hex");
const credential = { employeeId: employee._id, generatedAt: new Date(), generationVersion: 1, mustChangePassword: false, accountStatus: "Active", passwordHash };
const credentialB = { ...credential, employeeId: employeeB._id };
const credentials = [credential, credentialB];
const role = { name: "Dashboard Viewer", status: "Active", permissions: [...permissions] };
const legacy = { _id: new mongoose.Types.ObjectId(), name: "Legacy Fixture", username: "fixture-kam", role: "keyaccount", active: true, passwordHash: bcrypt.hashSync("Fixture-legacy-password", 4) };
const sessions = new Map(), orders = [], vehicles = [], directPermissions = [];
let roleFailure = false, sequence = 0;
const equal = (a, b) => String(a) === String(b);
const matches = (doc, filter) => Object.entries(filter).every(([key, value]) => key === "$and" ? value.every(part => matches(doc, part)) : value && value.$ne !== undefined ? !equal(doc[key], value.$ne) : equal(doc[key], value));
function query(get) {
  let projection = "";
  const value = () => typeof get === "function" ? get() : get;
  return { select(fields) { projection = fields; return this; }, collation() { return this; }, populate() { return this; }, sort() { return this; },
    then(resolve, reject) { return Promise.resolve(value()).then(resolve, reject); },
    async lean() {
      const copy = item => {
        if (!item) return item;
        const plain = item.toObject ? item.toObject() : { ...item };
        if (!projection || projection.startsWith("+")) return plain;
        const projected = { _id: plain._id };
        const project = (target, source, path) => {
          const [key, ...rest] = path;
          if (source == null || !(key in source)) return;
          if (!rest.length) { target[key] = source[key]; return; }
          if (Array.isArray(source[key])) {
            target[key] ||= source[key].map(() => ({}));
            source[key].forEach((entry, index) => project(target[key][index], entry, rest));
          } else { target[key] ||= {}; project(target[key], source[key], rest); }
        };
        for (const path of projection.split(" ")) project(projected, plain, path.split("."));
        return projected;
      };
      const result = value(); return Array.isArray(result) ? result.map(copy) : copy(result);
    } };
}
Employee.findOne = filter => query(() => employees.find(row => row.employeeCode === filter.employeeCode));
Employee.findById = id => query(() => employees.find(row => equal(row._id, id)));
EmployeeCredential.findOne = filter => query(() => credentials.find(row => equal(row.employeeId, filter.employeeId)));
Role.findById = () => query(() => { if (roleFailure) throw new Error("fixture role storage failure"); return role; });
EmployeePermission.findOne = filter => query(() => directPermissions.find(row => equal(row.employeeId, filter.employeeId)));
KeyAccountUser.findOne = filter => query(() => (!filter.username || filter.username === legacy.username) && (!filter._id || equal(filter._id, legacy._id)) && legacy.active ? legacy : null);
TripOrder.find = filter => query(() => orders.filter(order => matches(order, filter)));
Vehicle.find = () => query(() => vehicles);
CustomerBilling.find = () => query([]);
const detached = source => {
  if (!source) return null;
  const doc = new TripOrder(source.toObject()); doc.isNew = false;
  doc.save = async () => { await doc.validate(); const index = orders.findIndex(row => equal(row._id, doc._id)); orders[index] = doc; return doc; };
  return doc;
};
TripOrder.findOne = filter => query(() => detached(orders.find(order => matches(order, filter))));
TripOrder.findById = id => query(() => detached(orders.find(order => equal(order._id, id))));
TripOrder.exists = async filter => orders.some(order => matches(order, filter)) ? { _id: "fixture" } : null;
TripOrder.create = async data => { const doc = new TripOrder(data); await doc.validate(); doc.isNew = false; doc.save = async () => { await doc.validate(); return doc; }; orders.push(doc); return doc; };
require("../utils/allocateTripId").allocateTripId = async () => `2026-${++sequence}`;
const auth = require("../controllers/administration/employeeAuthController");
const Session = mongoose.models.EmployeeSession;
Session.create = async session => { sessions.set(session._id, session); return session; };
Session.findOne = filter => query(() => { const session = sessions.get(filter._id); return session && session.expiresAt > filter.expiresAt.$gt && session.lastActivity > filter.lastActivity.$gt ? session : null; });
Session.updateOne = async (filter, update) => { const session = sessions.get(filter._id); if (session) Object.assign(session, update.$set || update.$max); return { modifiedCount: session ? 1 : 0 }; };
const app = express();
app.use(express.json());
app.locals.employeeOriginCheck = (origin, callback) => callback(null, origin === "http://localhost:5173");
app.use("/api/auth", require("../routes/authRoutes"));
app.use("/api/intercarting", require("../routes/intercarting"));
app.use("/api/ownvehicles", require("../routes/ownvehicleRoutes"));
app.use("/api/triporders", require("../middleware/tripAccess"), (req, res) => {
  const isIntercartingOrders =
    req.get("X-Employee-Module") === "intercarting.orders";
  res.json({
    success: true,
    filter: req.tripAccessFilter,
    ...(isIntercartingOrders && {
      movementFilter: String(req.tripAccessFilter.movementType),
      data: [{
        _id: "fixture-order",
        tripId: "2026-1",
        movementType: "Intercarting",
        customer: "Fixture customer",
        contactPerson: "Fixture contact",
        siteLocation: "Fixture site",
        totalVehicles: 2,
        vehicleRequirements: [{ quantity: 2, vehicleNumber: "PRIVATE" }],
        placementDate: "2026-12-01",
        stage: "Tracking",
        status: "Active",
        orderApproval: { status: "Approved", notes: "PRIVATE" },
        orderPlaced: { status: "Completed", notes: "PRIVATE" },
        assignedKam: "Fixture employee",
        finalRate: 999999,
        passwordHash: "PRIVATE",
      }],
    }),
  });
});
app.use("/api/administration/employee-permissions", require("../routes/administration/employeePermissionRoutes"));
app.use("/api/human-resources/employees", require("../routes/humanResourcesEmployeeRoutes"));
app.use(auth.error);
module.exports = { app, employee, employeeB, credential, credentialB, role, legacy, sessions, permissions, orders, vehicles, directPermissions };
if (require.main === module) {
  const { test } = require("node:test");
  test("employee ownership and original Key Account workflow", async t => {
    const server = app.listen(0, "127.0.0.1"); await new Promise(resolve => server.once("listening", resolve)); t.after(() => server.close());
    const base = `http://127.0.0.1:${server.address().port}`;
    let cookie = "";
    const call = async (path, method = "GET", body, extra = {}) => {
      const response = await fetch(base + path, { method, headers: { Cookie: cookie, Origin: "http://localhost:5173", "Content-Type": "application/json", ...extra }, ...(body ? { body: JSON.stringify(body) } : {}) });
      const text = await response.text(); let data; try { data = JSON.parse(text); } catch { data = text; }
      return { status: response.status, data, cookie: response.headers.get("set-cookie"), cache: response.headers.get("cache-control") };
    };
    const endpoint = "/api/auth/employee/key-account/orders", dashboard = "/api/auth/employee/key-account/dashboard/orders";
    const login = async identity => { const response = await call("/api/auth/login", "POST", { username: identity.employeeCode, password: "Fixture-password-123" }); assert.equal(response.status, 200); cookie = response.cookie.split(";")[0]; return response; };
    const payload = { customer: "Fixture customer", movementType: "Line Movement", origin: "A", destination: "B", totalVehicles: 1, vehicleRequirements: [{ vehicleType: "Trailer", quantity: 1 }] };
    let cookieA, cookieB, ownId, otherId;
    await t.test("administrator Main Login remains valid and obsolete legacy authentication is retired", async () => {
      const admin = await call("/api/auth/login", "POST", { username: process.env.ADMIN_USERNAME, password: process.env.ADMIN_PASSWORD }); assert.equal(admin.status, 200);
      assert.equal((await call("/api/triporders", "GET", null, { Authorization: "Bearer " + admin.data.token })).status, 200);
      const jwt = require("jsonwebtoken"), oldToken = jwt.sign({ role: "keyaccount" }, process.env.JWT_SECRET, { subject: String(legacy._id), audience: "keyaccount", issuer: "otc-fleet", expiresIn: "1h" });
      assert.equal((await call("/api/auth/kam/login", "POST", { username: legacy.username, password: "Fixture-legacy-password" })).status, 404);
      assert.equal((await call("/api/triporders", "GET", null, { Authorization: "Bearer " + oldToken })).status, 403);
    });
    await t.test("Add permission permits creation across designations; no-role employees are denied", async () => {
      const a = await login(employee); cookieA = cookie; assert.equal(a.data.employee.roleStatus, "Active"); assert.deepEqual(a.data.employee.effectivePermissions, require("../models/administration/Role").validatePermissions(permissions, { legacy: true })); assert.equal(a.data.token, undefined);
      const createdA = await call(endpoint, "POST", { ...payload, createdBy: employeeB._id, createdByModel: "KeyAccountUser", assignedKam: "forged" }); assert.equal(createdA.status, 201, JSON.stringify(createdA.data)); ownId = createdA.data.data._id;
      assert.equal(createdA.data.data.createdBy, String(employee._id)); assert.equal(createdA.data.data.createdByModel, "Employee"); assert.equal(createdA.data.data.assignedKam, employee.employeeName);
      const restricted = await login(employeeB); assert.deepEqual(restricted.data.employee.effectivePermissions, []); assert.equal((await call(endpoint)).status, 403); employeeB.assignedRole = employee.assignedRole; await login(employeeB); cookieB = cookie;
      const createdB = await call(endpoint, "POST", payload); assert.equal(createdB.status, 201, JSON.stringify(createdB.data)); otherId = createdB.data.data._id;
      assert.equal(createdB.data.data.createdBy, String(employeeB._id)); cookie = cookieA;
    });
    await t.test("own orders only; historical and another employee's orders are excluded", async () => {
      await TripOrder.create({ ...payload, vehicleRequirements: [{ requirementId: "HISTORICAL", vehicleType: "Trailer", quantity: 1 }], tripId: "LEGACY-FIXTURE", createdBy: employee._id });
      const response = await call(endpoint); assert.equal(response.status, 200); assert.equal(response.data.data.length, 1); assert.equal(response.data.data[0]._id, ownId); assert.match(response.cache, /no-store/);
      assert.equal((await call(`${endpoint}/${ownId}`)).status, 200);
      assert.equal((await call(`${endpoint}/${otherId}`)).status, 404);
      cookie = cookieB; assert.equal((await call(`${endpoint}/${ownId}`)).status, 404); cookie = cookieA;
    });
    await t.test("every own-order endpoint rejects cross-employee requests before controller execution", async () => {
      const actions = [["GET", ""], ["PUT", ""], ["PUT", "/order-finalization"], ["PUT", "/lifecycle-corrections"], ["PUT", "/order-placed"], ["PUT", "/po-document"], ["PUT", "/invoice-payment"], ["POST", "/invoice-payment/payments"], ["POST", "/project-vehicle-allocation-requests"], ["POST", "/crane-documents"], ["GET", "/po-document/file"], ["GET", "/invoice-payment/invoiceDocument/file"], ["GET", "/crane-document/file"]];
      for (const [method, suffix] of actions) assert.equal((await call(`${endpoint}/${otherId}${suffix}`, method, method === "GET" ? null : {})).status, 404, `${method} ${suffix}`);
    });
    await t.test("view-only roles cannot mutate, download documents, export or access finance", async () => {
      role.permissions = ["orderManagement.view", "orderManagement.orders.view", "orderManagement.lifecycle.view"];
      assert.equal((await call(endpoint)).status, 200);
      const response = await call(endpoint + "/" + ownId); assert.equal(response.status, 200); assert.equal(response.data.data.invoicePayment, undefined); assert.equal(response.data.data.poDocument, undefined);
      for (const [method, suffix] of [["PUT", ""], ["PUT", "/lifecycle-corrections"], ["PUT", "/order-finalization"], ["PUT", "/po-document"], ["PUT", "/invoice-payment"], ["POST", "/invoice-payment/payments"], ["POST", "/project-vehicle-allocation-requests"], ["GET", "/po-document/file"], ["GET", "?purpose=export"]]) assert.equal((await call(endpoint + "/" + ownId + suffix, method, method === "GET" ? null : {})).status, 403, suffix);
      assert.equal((await call(endpoint, "POST", payload)).status, 403);
      role.permissions = [...permissions];
    });
    await t.test("Discussion and Confirm Rate are independently enforced, including per-vehicle amounts", async () => {
      role.permissions = permissions.filter(key => key !== "orderManagement.orders.discussion");
      assert.equal((await call(endpoint + "/" + ownId + "/order-finalization", "PUT", { clientConfirmationNotes: "unauthorized discussion" })).status, 403);
      role.permissions = permissions.filter(key => key !== "orderManagement.orders.confirmRate");
      assert.equal((await call(endpoint + "/" + ownId + "/order-finalization", "PUT", { finalRate: 500 })).status, 403);
      const own = orders.find(order => equal(order._id, ownId));
      assert.equal((await call(endpoint + "/" + ownId + "/order-finalization", "PUT", { vehicleFinalAmounts: [{ requirementId: own.vehicleRequirements[0].requirementId, amount: 500 }] })).status, 403);
      role.permissions = [...permissions];
    });
    await t.test("Crane, Intercarting, Line Movement and Project Movement creation use verified employee ownership", async () => {
      for (const movementType of ["Intercarting", "Line Movement", "Project Movement"]) {
        const response = await call(endpoint, "POST", { ...payload, movementType }); assert.equal(response.status, 201, JSON.stringify(response.data)); assert.equal(response.data.data.createdByEmployeeCode, employee.employeeCode); assert.equal(response.data.data.createdByEmployeeName, employee.employeeName);
      }
      const form = new FormData(); form.append("data", JSON.stringify({ ...payload, movementType: "Crane", createdBy: employeeB._id })); form.append("document", new Blob(["isolated fixture document"], { type: "application/pdf" }), "fixture.pdf");
      const response = await fetch(base + endpoint + "/crane", { method: "POST", headers: { Cookie: cookie, Origin: "http://localhost:5173" }, body: form }); const data = await response.json(); assert.equal(response.status, 201, JSON.stringify(data)); assert.equal(data.data.createdBy, String(employee._id)); assert.ok(!JSON.stringify(data).includes("fileData"));
    });
    await t.test("own edits, discussion and rate validation use the original controllers", async () => {
      assert.equal((await call(`${endpoint}/${ownId}`, "PUT", { ...payload, customer: "Updated own customer", tripId: "2026-1", createdBy: employeeB._id })).status, 200);
      assert.equal((await call(`${endpoint}/${ownId}/lifecycle-corrections`, "PUT", { remark: "Customer discussion", updatedBy: "forged" })).status, 200);
      const response = await call(`${endpoint}/${ownId}/order-finalization`, "PUT", { quotedRate: 100, finalRate: 120, requestApproval: true }); assert.equal(response.status, 409); assert.match(response.data.message, /Management/);
      const own = orders.find(order => equal(order._id, ownId)); assert.equal(String(own.createdBy), String(employee._id)); assert.equal(own.orderApproval.status, "Pending");
    });
    await t.test("document, invoice, payment and vehicle requests preserve existing validation", async () => {
      for (const suffix of ["/po-document", "/invoice-payment"]) { const response = await call(`${endpoint}/${ownId}${suffix}`, "PUT", {}); assert.ok([400, 409].includes(response.status), JSON.stringify(response)); }
      for (const suffix of ["/invoice-payment/payments", "/project-vehicle-allocation-requests"]) { const response = await call(`${endpoint}/${ownId}${suffix}`, "POST", {}); assert.ok([400, 409].includes(response.status), JSON.stringify(response)); }
    });
    await t.test("authorized PO upload/download and invoice/payment operations retain original financial controls", async () => {
      const form = new FormData(); for (const [key, value] of Object.entries({ poNumber: "FIXTURE-PO", poDate: "2026-12-14", poValidityPeriod: "2027-12-14", billingGstin: "33ABCDE1234F1Z5", poAmount: "100", gstPercentage: "18" })) form.append(key, value);
      form.append("document", new Blob(["isolated fixture PO"], { type: "application/pdf" }), "fixture-po.pdf");
      const upload = await fetch(base + endpoint + "/" + ownId + "/po-document", { method: "PUT", headers: { Cookie: cookie, Origin: "http://localhost:5173" }, body: form }); const saved = await upload.json(); assert.equal(upload.status, 200, JSON.stringify(saved));
      assert.equal((await call(endpoint + "/" + ownId + "/po-document/file")).status, 200);
      role.permissions = permissions.filter(key => key !== "orderManagement.documents.download"); assert.equal((await call(endpoint + "/" + ownId + "/po-document/file")).status, 403); role.permissions = [...permissions];
      const invoice = await call(endpoint + "/" + ownId + "/invoice-payment", "PUT", { invoiceNumber: "FIXTURE-INV", invoiceDate: "2026-12-14", amount: "100", gstPercentage: "18" }); assert.equal(invoice.status, 200, JSON.stringify(invoice.data));
      const invoiceId = invoice.data.data.invoicePayment.invoices[0]._id;
      const payment = await call(endpoint + "/" + ownId + "/invoice-payment/payments", "POST", { invoiceId, amount: "20", paymentDate: "2026-12-14" }); assert.equal(payment.status, 200, JSON.stringify(payment.data));
      const excessive = await call(endpoint + "/" + ownId + "/invoice-payment/payments", "POST", { invoiceId, amount: "10000", paymentDate: "2026-12-14" }); assert.equal(excessive.status, 400);
    });
    await t.test("departmental actions and whole-order deletion are always denied", async () => {
      for (const [method, suffix] of [["PUT", "/order-approval"], ["PUT", "/enquiry-amounts"], ["POST", "/quotations"], ["PUT", "/confirm-quotation"], ["POST", "/traffic-allocated-vehicles"], ["POST", "/allocated-vehicles"], ["PUT", "/route-locations"], ["DELETE", ""], ["PUT", "/project-vehicle-allocation-requests/request/decision"], ["PUT", "/project-vehicle-allocation-requests/request/quotation"]]) assert.equal((await call(`${endpoint}/${ownId}${suffix}`, method, {})).status, 403, suffix);
      assert.equal((await call("/api/triporders")).status, 403);
    });
    await t.test("Dashboard View is company-wide, read-only and does not grant Key Account ownership", async () => {
      assert.equal((await call(dashboard)).data.data.length, orders.length);
      assert.equal((await call(dashboard)).data.data[0].invoicePayment, undefined);
      cookie = cookieB; const roleB = employeeB.assignedRole; employeeB.assignedRole = null; assert.equal((await call(dashboard)).status, 403); employeeB.assignedRole = roleB; cookie = cookieA;
      assert.equal((await call(`${endpoint}/${otherId}`, "PUT", payload)).status, 404);
      role.status = "Inactive"; assert.equal((await call(dashboard)).status, 403); assert.equal((await call(endpoint)).status, 403); role.status = "Active";
      const saved = employee.assignedRole; employee.assignedRole = null; assert.equal((await call(endpoint)).status, 403); assert.equal((await call(dashboard)).status, 403); employee.assignedRole = saved;
    });
    await t.test("common Order Management View is independent from Main Dashboard and personal permissions", async () => {
      role.permissions = ["orderManagement.view"];
      const response = await call(dashboard + "?scope=orderManagement");
      assert.equal(response.status, 200); assert.equal(response.data.data.length, orders.length);
      assert.equal((await call(dashboard)).status, 403);
      assert.equal((await call(endpoint)).status, 403);
      assert.equal((await call(endpoint, "POST", payload)).status, 403);
      assert.equal((await call(dashboard + "?scope=orderManagement", "POST", {})).status, 403);
      assert.equal((await call(dashboard + "?scope=unknown")).status, 400);
      assert.equal(response.data.data.find(order => order._id === ownId).dashboardInvoiceFullyPaid, false);
      for (const order of response.data.data) for (const key of ["invoicePayment", "poDocument", "craneDocuments", "contactNumber", "email"]) assert.equal(order[key], undefined);
      const paid = await TripOrder.create({ ...payload, tripId: "PAID-OVERVIEW", createdBy: employeeB._id, createdByModel: "Employee", email: "private@example.test", vehicleRequirements: [{ requirementId: "paid", vehicleType: "Trailer", quantity: 1 }], invoicePayment: { invoiceNumber: "PRIVATE-INVOICE", invoiceDate: "2026-12-14", totalAmount: 100, receivedAmount: 100 } });
      const overview = (await call(dashboard + "?scope=orderManagement")).data.data.find(order => order._id === String(paid._id));
      assert.equal(overview.dashboardInvoiceFullyPaid, true); assert.equal(overview.invoicePayment, undefined); assert.equal(overview.email, undefined);
      role.permissions = ["dashboard.view"];
      assert.equal((await call(dashboard)).status, 200); assert.equal((await call(dashboard + "?scope=orderManagement")).status, 403);
      role.permissions = [...permissions];
    });
    await t.test("Intercarting View grants only sanitized vehicle dashboard data and revokes immediately", async () => {
      const endpoint = "/api/auth/employee/intercarting/vehicles";
      vehicles.push(new Vehicle({
        _id: new mongoose.Types.ObjectId(),
        id: 1,
        vehicleNumber: "FIXTURE-1",
        status: "Active",
        activeStatus: true,
        siteName: "Fixture Site",
        vehicleType: "Truck",
        vendorName: "Fixture Vendor",
        dieselScope: "Company",
        vehicleInDate: "2026-06-01",
        vehicleOutDate: "",
        transportProvider: "Market",
        hireAmount: "sensitive",
        customerName: "sensitive",
        dailyKmLogs: { "2026-06-01": 100 },
      }));
      role.permissions = ["dashboard.view"];
      assert.equal((await call(endpoint)).status, 403);
      role.permissions = ["dashboard.view", "intercarting.view"];
      const response = await call(endpoint);
      assert.equal(response.status, 200);
      assert.equal(response.data.vehicles[0].vehicleNumber, "FIXTURE-1");
      for (const key of ["hireAmount", "customerName", "dailyKmLogs"])
        assert.equal(response.data.vehicles[0][key], undefined);
      assert.equal((await call("/api/intercarting")).status, 200);
      for (const [method, path] of [
        ["POST", "/api/intercarting"],
        ["PUT", "/api/intercarting/1"],
        ["DELETE", "/api/intercarting/1"],
        ["PUT", "/api/intercarting/daily-log/bulk"],
        ["PUT", "/api/intercarting/issues/1/close"],
      ])
        assert.equal(
          (await call(path, method, method === "GET" ? null : {})).status,
          403,
          `${method} ${path}`,
        );
      role.permissions = ["dashboard.view"];
      assert.equal((await call(endpoint)).status, 403);
      assert.equal((await call("/api/intercarting")).status, 403);
      role.permissions = [...permissions];
      vehicles.length = 0;
    });
    await t.test("Traffic, approval and tracking enforce their own action permissions and revocation", async () => {
      const moduleHeaders = module => ({ "X-Employee-Module": module });
      role.permissions = [
        "dashboard.view",
        "trafficManagement.view",
        "trafficManagement.add",
        "trafficManagement.edit",
        "managementApproval.view",
        "managementApproval.approve",
        "tracking.view",
        "tracking.add",
        "tracking.edit",
        "tracking.upload",
        "tracking.download",
      ];
      assert.equal((await call("/api/triporders", "GET", null, moduleHeaders("tracking"))).status, 200);
      assert.equal((await call("/api/triporders", "GET", null, moduleHeaders("trafficManagement"))).status, 200);
      assert.equal((await call("/api/triporders", "GET", null, moduleHeaders("managementApproval"))).status, 200);
      assert.equal((await call("/api/triporders")).status, 403);
      assert.equal((await call("/api/triporders/2026-1/allocated-vehicles", "POST", {}, moduleHeaders("tracking"))).status, 200);
      assert.equal((await call("/api/triporders/2026-1/allocated-vehicles/1/lr", "PUT", {}, moduleHeaders("tracking"))).status, 200);
      assert.equal((await call("/api/triporders/2026-1/allocated-vehicles/1/lr/file", "GET", null, moduleHeaders("tracking"))).status, 200);
      assert.equal((await call("/api/triporders/2026-1/quotations", "POST", {}, moduleHeaders("trafficManagement"))).status, 200);
      assert.equal((await call("/api/triporders/2026-1/order-approval", "PUT", { status: "Rejected" }, moduleHeaders("managementApproval"))).status, 403);
      role.permissions.push("managementApproval.reject");
      assert.equal((await call("/api/triporders/2026-1/order-approval", "PUT", { status: "Rejected" }, moduleHeaders("managementApproval"))).status, 200);
      role.permissions = ["dashboard.view", "tracking.view"];
      assert.equal((await call("/api/triporders/2026-1/allocated-vehicles", "POST", {}, moduleHeaders("tracking"))).status, 403);
      assert.equal((await call("/api/triporders", "GET", null, moduleHeaders("trafficManagement"))).status, 403);
      role.permissions = [...permissions];
    });
    await t.test("Own Vehicle and Vehicle Documents use separate view and write permissions", async () => {
      role.permissions = ["dashboard.view"];
      assert.equal((await call("/api/ownvehicles")).status, 403);
      role.permissions = ["dashboard.view", "ownVehicle.view"];
      assert.equal((await call("/api/ownvehicles/1", "PUT", {})).status, 403);
      assert.equal((await call("/api/ownvehicles/1", "DELETE")).status, 403);
      assert.equal((await call("/api/ownvehicles", "POST", {})).status, 403);
      role.permissions = ["dashboard.view", "vehicleDocuments.view"];
      assert.equal((await call("/api/ownvehicles/download/private.pdf")).status, 403);
      assert.equal((await call("/api/ownvehicles/1/documents", "PUT", {})).status, 403);
      role.permissions = [...permissions];
    });
    await t.test("completed and approved-order workflow restrictions still apply", async () => {
      const own = orders.find(order => equal(order._id, ownId)); own.orderApproval.status = "Approved";
      assert.equal((await call(`${endpoint}/${ownId}`, "PUT", payload)).status, 409);
      assert.equal((await call(`${endpoint}/${ownId}/order-finalization`, "PUT", {})).status, 409);
      own.stage = "Trip Complete"; assert.equal((await call(`${endpoint}/${ownId}/lifecycle-corrections`, "PUT", { customer: "forbidden" })).status, 409); own.stage = "Order Finalization";
    });
    await t.test("inactive, expired, forged and password-change sessions fail closed", async () => {
      credential.mustChangePassword = true; const required = await call(endpoint); assert.equal(required.status, 403); assert.equal(required.data.code, "PASSWORD_CHANGE_REQUIRED"); credential.mustChangePassword = false;
      credential.accountStatus = "Inactive"; assert.equal((await call(endpoint)).status, 401); credential.accountStatus = "Active";
      credential.generationVersion++; assert.equal((await call(endpoint)).status, 401); credential.generationVersion--;
      const saved = cookie; cookie = "otc_employee=" + "f".repeat(64); assert.equal((await call(endpoint)).status, 401); cookie = ""; assert.equal((await call(endpoint)).status, 401); cookie = saved;
      const session = [...sessions.values()][0], expiry = session.expiresAt; session.expiresAt = new Date(0); assert.equal((await call(endpoint)).status, 401); session.expiresAt = expiry;
    });
    await t.test("role failures deny verification; CSRF and content type checks remain enforced", async () => {
      roleFailure = true; assert.equal((await call(endpoint)).status, 500); roleFailure = false;
      assert.equal((await call(endpoint, "POST", payload, { Origin: "https://untrusted.example" })).status, 403);
      assert.equal((await call(endpoint, "POST", payload, { "Content-Type": "text/plain" })).status, 403);
    });
    await t.test("creator population resolves employees and falls back for untouched legacy records", () => {
      const ref = TripOrder.schema.path("createdBy").options.ref;
      assert.equal(ref.call({ createdByModel: "Employee" }), "Employee"); assert.equal(ref.call({}), "KeyAccountUser");
      assert.equal(TripOrder.schema.path("createdByModel").options.immutable, true); assert.equal(TripOrder.schema.path("createdByModel").options.default, undefined);
    });
    await t.test("sign out invalidates the server session and refresh cannot restore access", async () => {
      assert.equal((await call("/api/auth/employee/logout", "POST", {})).status, 200);
      assert.equal((await call("/api/auth/employee/session")).status, 401); assert.equal((await call(endpoint)).status, 401);
    });
  });
}
