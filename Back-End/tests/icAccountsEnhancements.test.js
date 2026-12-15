"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const { registry, validatePermissions } = require("../models/administration/Role");
const documents = require("../controllers/icaccounts/icAccountDocumentsController");

test("registry exposes implemented IC sections and explicit sensitive actions without implicit grants", () => {
  const all = registry.flatMap(m => m.actions.map(a => `${m.key}.${a.key}`));
  assert.equal(new Set(all).size, all.length);
  assert.equal(all.length, 108);
  const assignable = registry.flatMap(m => m.key === "accessManagement.roles" ? [] : m.actions.filter(a => a.assignable !== false));
  assert.equal(assignable.length, 101);
  assert.equal(registry.filter(m => m.key.startsWith("icAccounts")).reduce((n,m) => n + m.actions.length, 0), 25);
  const view = registry.filter(m => m.key === "icAccounts" || m.parent === "icAccounts").map(m => `${m.key}.view`);
  assert.deepEqual(validatePermissions(view), [...view].sort());
  assert.ok(!validatePermissions(view).some(k => /lockMonth|download|edit|resetPassword/.test(k)));
  assert.throws(() => validatePermissions(["icAccounts.view", "icAccounts.customerBilling.edit"]));
  for (const [key, action] of [["icAccounts.monthlyEntry","lockMonth"],["icAccounts.monthlyEntry","unlockMonth"],["icAccounts.customerBilling","edit"],["icAccounts.backupNotes","download"],["accessManagement.employees","generateCredentials"],["accessManagement.employees","resetPassword"]])
    assert.equal(registry.find(m => m.key === key).actions.find(a => a.key === action).sensitive, true);
});

test("financial preview and backend retain cents, original tax bases and saved historical amounts", () => {
  const source = fs.readFileSync(path.join(__dirname,"../controllers/icaccounts/icAccountsController.js"),"utf8");
  const backend = vm.runInNewContext(source.slice(source.indexOf("const money ="),source.indexOf("// API ERROR HANDLER")).replace(/const source[\s\S]*/, "") + "\ncalculate", { days: () => 31 });
  const frontendSource = fs.readFileSync(path.join(__dirname,"../../Front-End/src/icaccounts/MonthlyEntry.jsx"),"utf8");
  const frontend = vm.runInNewContext(frontendSource.slice(frontendSource.indexOf("function calc(r)"),frontendSource.indexOf("function changeDate")) + "\ncalc", {
    calculationInputs: () => "changed", dateDays: () => 31, cycle: () => 31,
    roundMoney: n => Math.round((n + Number.EPSILON)*100)/100,
    roundICAccountsMoney: n => Math.round((n + Number.EPSILON)*100)/100,
    deductions: r => r.diesel+r.induction+r.debitNote+r.recoveries+r.penalties+r.otherDed,
  });
  const e = { month:"2026-12", hireAmount:105000.25, workingDays:27, daysOnHire:31, billingDays:31,
    additional:0,hamali:1000.50,diesel:1000.25,induction:500.75,debit:100.10,recoveries:20.20,penalties:10.10,other:5.05,gst:18,tds:1 };
  const before = JSON.stringify(e), b = backend(e,true);
  const f = frontend({...e,basic:e.hireAmount,hamali:e.hamali,onHire:31,gstPct:e.gst,tdsPct:e.tds,debitNote:e.debit,otherDed:e.other});
  for (const [bk,fk] of [["revised","hire"],["gross","gross"],["gstAmount","gst"],["tdsAmount","tds"],["netPayable","net"],["breakdownAmount","bdAmount"]]) assert.equal(b[bk],f[fk],bk);
  assert.equal(b.revised,91451.83); assert.equal(b.gstAmount,16461.33); assert.equal(b.tdsAmount,904.51);
  assert.equal(JSON.stringify(e),before);
  const historical = {...e,revised:91452,gross:90452,gstAmount:16461,tdsAmount:905,netPayable:104408,breakdownAmount:13548,breakdownDays:4};
  const read = backend(historical);
  for (const key of ["revised","gross","gstAmount","tdsAmount","netPayable","breakdownAmount"]) assert.equal(read[key],historical[key]);
  assert.equal(backend({...historical,remarks:"Remarks only"}).netPayable,104408);
});

test("supporting documents reject spoofed, active, oversized and unsupported uploads", () => {
  const valid = documents.validateFile({originalname:"invoice.pdf",buffer:Buffer.from("%PDF-1.7\n%%EOF")});
  assert.equal(valid.mimeType,"application/pdf"); assert.equal(valid.originalName,"invoice.pdf");
  assert.equal(documents.TYPES.length,7);
  for (const file of [
    {originalname:"invoice.pdf",buffer:Buffer.from("executable")},
    {originalname:"invoice.pdf",buffer:Buffer.from("%PDF- /JavaScript (evil)")},
    {originalname:"invoice.exe",buffer:Buffer.from("%PDF-1.7")},
    {originalname:"invoice.docx",buffer:Buffer.from("P")},
    {originalname:"invoice.png",buffer:Buffer.alloc(documents.MAX_SIZE+1)},
  ]) assert.throws(() => documents.validateFile(file), error => [400,413].includes(error.status));
  assert.equal(documents.validateFile({originalname:"../../invoice.pdf",buffer:Buffer.from("%PDF-1.7")}).originalName,"invoice.pdf");
});
