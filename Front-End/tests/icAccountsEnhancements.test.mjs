import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import React from "react";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { createServer } from "vite";

test("all eight existing Accounts sidebar pages and nested billing tab follow individual permissions", async () => {
  const server = await createServer({server:{middlewareMode:true,hmr:false},appType:"custom"});
  const saved = {window:globalThis.window,localStorage:globalThis.localStorage,sessionStorage:globalThis.sessionStorage};
  try {
    globalThis.window={innerWidth:1200,location:{origin:"http://fixture.test"}};
    globalThis.localStorage=globalThis.sessionStorage={getItem(){return null;}};
    const access=await server.ssrLoadModule("/src/administration/administrationAccess.js");
    const {default:Sidebar}=await server.ssrLoadModule("/src/icaccounts/ICAccountsSidebar.jsx");
    const employee={id:"fixture",permissionSource:"individual",accountStatus:"Active",mustChangePassword:false,effectivePermissions:["icAccounts.view"]};
    const pages={monthlyEntry:"monthly-entry",payments:"payments",vendorOnboarding:"vendor-onboarding",vendorLedger:"vendor-ledger",vehicleMaster:"vehicle-master",history:"history",backupNotes:"backup-notes"};
    const render=identity=>renderToString(React.createElement(MemoryRouter,null,React.createElement(access.EmployeeAccessContext.Provider,{value:identity},React.createElement(Sidebar,{setCollapsed(){}}))));
    assert.equal((render(employee).match(/class="ica-link(?: selected)?"/g)||[]).length,1);
    employee.effectivePermissions.push(...Object.keys(pages).map(k=>`icAccounts.${k}.view`));
    for(const page of Object.values(pages))assert.ok(render(employee).includes(`href="/intercartingdash/ic-accounts/${page}"`));
    for(const [key,page] of Object.entries(pages)) {
      const only={...employee,effectivePermissions:["icAccounts.view",`icAccounts.${key}.view`]};
      assert.equal(access.canEmployeeAccessPath(only,`/intercartingdash/ic-accounts/${page}`),true);
      assert.equal(access.canEmployeeAction(only,`icAccounts.${key}`,"edit"),false);
    }
    const billing={...employee,effectivePermissions:["icAccounts.view","icAccounts.customerBilling.view"]};
    assert.equal(access.canEmployeeAccessPath(billing,"/intercartingdash/ic-accounts/vendor-onboarding"),true);
    assert.equal(access.canEmployeeAccessPath(billing,"/intercartingdash/ic-accounts/payments"),false);
    assert.equal((render(null).match(/class="ica-link(?: selected)?"/g)||[]).length,8);
  } finally {Object.assign(globalThis,saved);await server.close();}
});

test("queued documents mutate only on Save and retry failed uploads without repeating successes or removals", async () => {
  const source=fs.readFileSync(new URL("../src/icaccounts/SupportingDocuments.jsx",import.meta.url),"utf8");
  const body=source.slice(source.indexOf("  useImperativeHandle(ref"),source.indexOf("  async function fileAction"));
  let pending=[{id:"a",file:new Blob(["a"]),documentType:"Other Document"},{id:"b",file:new Blob(["b"]),documentType:"Other Document"}];
  let removals=new Set(["old"]), documents=[{id:"old"}], handle, fail=true;
  const calls=[];
  const context={ref:{},base:"/fixture",canEdit:true,locked:false,gate:{current:false},FormData,
    pending,removals, setPending:fn=>{pending=fn(pending);context.pending=pending;},setRemovals:fn=>{removals=fn(removals);context.removals=removals;},setDocuments:fn=>documents=fn(documents),setWorking(){},setError(){},message:e=>e.message,
    useImperativeHandle:(ref,create)=>{handle=create();},icAccountsApi:{post:async(url,data)=>{if(url.endsWith("/remove")){calls.push("remove");return{};}const id=data.get("uploadId");calls.push(id);if(id==="b"&&fail)throw Error("temporary network failure");return{data:{document:{id}}};}}};
  const refresh=()=>vm.runInNewContext(body,context);
  refresh();assert.deepEqual(calls,[],"opening or cancelling does not submit files");
  await assert.rejects(handle.flush(),/Some documents failed/);
  assert.deepEqual(calls,["a","b"]);assert.deepEqual(pending.map(p=>p.id),["b"]);assert.equal(removals.size,1);
  fail=false;refresh();await handle.flush();
  assert.deepEqual(calls,["a","b","b","remove"]);assert.equal(pending.length,0);assert.equal(removals.size,0);assert.deepEqual(Array.from(documents,d=>d.id),["a","b"]);
  context.locked=true;context.pending=[{id:"c"}];refresh();await assert.rejects(handle.flush(),/not available/);assert.equal(calls.length,4);
});

test("currency formatting, ledger totals and numeric Excel cells retain cents and integer counts", async () => {
  const data=await import("../src/icaccounts/icAccountsData.js");
  assert.equal(data.money(1250000.75),"₹12,50,000.75");assert.equal(data.money(0),"₹0.00");
  const totals=data.vendorTotals([{vendorName:"A",netPayable:1000.10},{vendorName:"A",netPayable:0.20}],[{vendorName:"A",amount:250.15}]);
  assert.deepEqual(totals,[{vendor:"A",vehicles:2,net:1000.30,paid:250.15,balance:750.15}]);
  const {default:ExcelJS}=await import("exceljs");
  const saved={document:globalThis.document,setTimeout:globalThis.setTimeout,create:URL.createObjectURL,revoke:URL.revokeObjectURL};let blob;
  globalThis.document={createElement:()=>({click(){}})};globalThis.setTimeout=()=>0;URL.createObjectURL=b=>{blob=b;return "blob:fixture";};URL.revokeObjectURL=()=>{};
  try {
    await data.downloadAccountsExcel({title:"Ledger",headers:["Vendor","Vehicles","Net","Paid","Balance"],rows:[["A",2,1000.30,250.15,750.15]],totals:["Total",2,1000.30,250.15,750.15],filename:"test.xlsx"});
    const book=new ExcelJS.Workbook();await book.xlsx.load(await blob.arrayBuffer());const sheet=book.worksheets[0];
    assert.equal(sheet.getCell("B3").numFmt,"0");assert.equal(sheet.getCell("C3").value,1000.30);assert.match(sheet.getCell("C3").numFmt,/0\.00/);assert.equal(sheet.getCell("E4").value,750.15);
  } finally {globalThis.document=saved.document;globalThis.setTimeout=saved.setTimeout;URL.createObjectURL=saved.create;URL.revokeObjectURL=saved.revoke;}
});

test("monthly hire export retains two-decimal financial values", async () => {
  const {exportMonthlyHire}=await import("../src/icaccounts/exportMonthlyHire.js");
  const {default:ExcelJS}=await import("exceljs");
  const saved={document:globalThis.document,setTimeout:globalThis.setTimeout,create:URL.createObjectURL,revoke:URL.revokeObjectURL};let blob;
  globalThis.document={body:{appendChild(){}},createElement:()=>({click(){},remove(){}})};globalThis.setTimeout=()=>0;URL.createObjectURL=value=>{blob=value;return "blob:fixture";};URL.revokeObjectURL=()=>{};
  try {
    await exportMonthlyHire([{
      vendor:"A",vehicle:"T-1",type:"Truck",basic:1000.105,workedFrom:"2026-12-01",workedTo:"2026-12-10",
      onHire:10,workingDays:8,bdAmount:12.345,hire:80.105,hamali:2.105,gross:78.005,gst:14.049,tds:1.005,net:90.044,
    }],"2026-12");
    const book=new ExcelJS.Workbook();await book.xlsx.load(await blob.arrayBuffer());const sheet=book.worksheets[0];
    for(const [cell,value] of [["E4",1000.11],["K4",12.35],["M4",80.11],["N4",2.11],["O4",78.01],["P4",14.05],["Q4",1.01],["R4",90.04]]) {
      assert.equal(sheet.getCell(cell).value,value,cell);
      assert.match(sheet.getCell(cell).numFmt,/0\.00/,cell);
    }
  } finally {globalThis.document=saved.document;globalThis.setTimeout=saved.setTimeout;URL.createObjectURL=saved.create;URL.revokeObjectURL=saved.revoke;}
});
