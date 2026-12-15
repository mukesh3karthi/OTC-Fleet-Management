export const roundICAccountsMoney=n=>Math.round((Number(n||0) + Number.EPSILON) * 100) / 100;
export const money=n=>"₹"+roundICAccountsMoney(n).toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2});
export const vendorTotals=(entries,payments)=>{const m=new Map();for(const e of entries){const v=e.vendorName;const r=m.get(v)||{vendor:v,vehicles:0,net:0,paid:0};r.vehicles++;r.net+=e.netPayable||0;m.set(v,r);}for(const p of payments){const r=m.get(p.vendorName)||{vendor:p.vendorName,vehicles:0,net:0,paid:0};r.paid+=p.amount;m.set(p.vendorName,r);}return [...m.values()].map(r=>({...r,net:roundICAccountsMoney(r.net),paid:roundICAccountsMoney(r.paid),balance:roundICAccountsMoney(r.net-r.paid)}));};

export async function downloadAccountsExcel({ title, headers, rows, totals, filename }) {
  const { default: ExcelJS } = await import("exceljs");
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Accounts");
  sheet.addRow([title]);
  sheet.mergeCells(1, 1, 1, headers.length);
  sheet.addRow(headers);
  rows.forEach(row => sheet.addRow(row));
  if (totals) sheet.addRow(totals);
  sheet.columns.forEach((column, index) => { column.width = index === 0 ? 32 : 20; });
  sheet.eachRow((row, index) => {
    row.height = index < 3 ? 26 : 22;
    row.eachCell(cell => {
      cell.font = { name: "Arial", size: 11, bold: index < 3 || (totals && index === sheet.rowCount), color: {argb: index < 3 ? "FFFFFFFF" : "FF07364A"} };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: {argb: index < 3 ? "FF0B5260" : totals && index === sheet.rowCount ? "FFE4F2F1" : "FFFFFFFF"} };
      cell.alignment = {vertical: "middle", horizontal: typeof cell.value === "number" ? "right" : "left"};
      if (index > 2 && typeof cell.value === "number") {
        if (headers[cell.col - 1] !== "Vehicles") cell.value = roundICAccountsMoney(cell.value);
        cell.numFmt = headers[cell.col - 1] === "Vehicles" ? "0" : '[$-en-IN]#,##0.00;[Red](#,##0.00);0.00';
      }
    });
  });
  const buffer = await workbook.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buffer], {type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}));
  const link = document.createElement("a");
  link.href = url; link.download = filename; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Read-only month-end fleet view. Never infer operational dates from updatedAt.
export function getMonthVehicles(vehicles, month) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month || "")) return {rows:[],total:0,active:0,released:0,missing:[{vehicle:"Account month",reason:"Select a valid account month."}]};
  const [year, number] = month.split("-").map(Number);
  const from = month + "-01";
  const to = month + "-" + new Date(Date.UTC(year, number, 0)).getUTCDate();
  const dateOnly = raw => {
    if (!raw) return null;
    if (raw instanceof Date && !Number.isFinite(raw.getTime())) return null;
    const text = raw instanceof Date ? raw.toISOString() : String(raw).trim();
    if (!/^\d{4}-\d{2}-\d{2}(?:$|T)/.test(text)) return null;
    const date = text.slice(0,10), parsed = new Date(date + "T00:00:00Z");
    return Number.isFinite(+parsed) && parsed.toISOString().slice(0,10) === date ? date : null;
  };
  const normalize = value => String(value || "").trim().toLowerCase();
  const groups = new Map(), missing = [], rows = [];
  for (const vehicle of vehicles) {
    const key = String(vehicle._id || vehicle.id || "") || normalize(vehicle.vehicleNumber).replace(/\s+/g, "");
    if (!key) { missing.push({vehicle:"Unidentified vehicle",reason:"Missing vehicle number and record identifier."}); continue; }
    const group = groups.get(key) || [];
    group.push(vehicle); groups.set(key, group);
  }
  for (const group of groups.values()) {
    const vehicle = group[0];
    const releaseValue = vehicle.vehicleOutDate || vehicle.releasedAt;
    const placement = dateOnly(vehicle.vehicleInDate), release = dateOnly(releaseValue);
    // Definite exclusions do not require an invented placement or release date.
    const fingerprints = new Set(group.map(v => JSON.stringify([v.vehicleInDate || "", v.vehicleOutDate || v.releasedAt || "", !v.vehicleOutDate && !v.releasedAt && normalize(v.status) === "released", normalize(v.vendorName), normalize(v.customerName), normalize(v.siteName)])));
    if (fingerprints.size === 1 && !(placement && release && release < placement) && (placement > to || (release && release < from))) continue;
    let reason = "";
    if (fingerprints.size > 1) reason = "Conflicting duplicate Intercarting records; historical dates or assignments cannot be confirmed.";
    else if (!placement) reason = vehicle.vehicleInDate ? "Invalid placement date." : "Missing placement date.";
    else if (releaseValue && !release) reason = "Invalid release date.";
    else if (!release && normalize(vehicle.status) === "released") reason = "Released vehicle has no release date; historical overlap cannot be confirmed.";
    else if (release && release < placement) reason = "Release date is earlier than placement date.";
    if (reason) { missing.push({vehicle:vehicle.vehicleNumber || String(vehicle._id || vehicle.id),reason}); continue; }
    if (placement <= to && (!release || release >= from)) {
      const status = release && release <= to ? "Released" : "Active";
      rows.push({...vehicle, status, liveStatus:vehicle.status});
    }
  }
  return {rows,total:rows.length,active:rows.filter(v=>v.status === "Active").length,released:rows.filter(v=>v.status === "Released").length,missing,from,to};
}
