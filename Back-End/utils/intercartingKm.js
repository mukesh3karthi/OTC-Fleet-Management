"use strict";

// Distance records are authoritative. Opening KM is a baseline, not a daily
// activity record. A missing distance and an explicitly recorded 0 differ.
const objectMap = (value) => value instanceof Map
  ? Object.fromEntries(value)
  : value && typeof value === "object" && !Array.isArray(value)
    ? { ...value } : {};
const reading = (v) => (typeof v === "number" || (typeof v === "string" && v.trim() !== "")) && Number.isFinite(Number(v)) && Number(v) >= 0;
const dateKey = (v) => String(v || "").slice(0, 10);
const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0,10) === v;
const keyOf = (p) => p.billingFrom + "_" + p.billingTo;
const periodOfKey = (key) => {
  const [billingFrom,billingTo,...rest] = String(key).split("_");
  return !rest.length && isDate(billingFrom || "") && isDate(billingTo || "") && billingFrom <= billingTo
    ? {billingFrom,billingTo} : null;
};
const calendarPeriod = (p) => {
  const month=p.billingFrom.slice(0,7);
  const last=new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5)),0)).getUTCDate();
  return p.billingFrom===month+"-01" && p.billingTo===month+"-"+last;
};
const within = (d,p) => d >= p.billingFrom && d <= p.billingTo;
const nextMonthDate = (d,delta) => {
  const [y,m] = d.split("-").map(Number);
  return new Date(Date.UTC(y,m-1+delta,1)).toISOString().slice(0,10);
};

// Find the period containing the actual log date, even with custom month labels.
// Keep the existing SUZLON effective-date switch supplied by the billing helper.
function containingPeriod(customer, date, config, calculate) {
  const current=calculate(customer,date,config);
  if (within(date,current)) return current;
  if (String(customer || "").trim().toLowerCase()==="suzlon") return current;
  for (const offset of [-1,1]) {
    const candidate=calculate(customer,nextMonthDate(date,offset),config);
    if (within(date,candidate)) return candidate;
  }
  // Preserve existing configuration for non-contiguous customer cycles.
  return current;
}

function createState(vehicle, periodFor) {
  const s={
    vehicle,periodFor,
    daily:objectMap(vehicle.dailyKmLogs),
    starts:objectMap(vehicle.dailyStartingKmLogs),
    closes:objectMap(vehicle.dailyClosingKmLogs),
    recorded:objectMap(vehicle.dailyKmRecordedLogs),
    openings:objectMap(vehicle.billingPeriodOpenKmLogs),
    legacyOpenings:objectMap(vehicle.monthlyOpenKmLogs),
    manual:objectMap(vehicle.billingPeriodManualOpeningLogs),
    status:objectMap(vehicle.dailyVehicleStatusLogs),
    attendance:objectMap(vehicle.dailyAttendanceLogs),
    last:dateKey(vehicle.dailyLogDate),
    first:dateKey(vehicle.vehicleInDate),
    end:dateKey(vehicle.vehicleOutDate),
  };
  // Older single-date records may have no date maps. Only use the raw
  // latest scalar when there is actual KM evidence, never model defaults.
  if (isDate(s.last)) {
    if (!reading(s.daily[s.last]) && (Number(vehicle.todayKm)>0 ||
      Number(vehicle.startingKm)>0 || Number(vehicle.closingKm)>0)) {
      if (reading(vehicle.todayKm)) s.daily[s.last]=Number(vehicle.todayKm);
      if (!reading(s.starts[s.last]) && reading(vehicle.startingKm)) s.starts[s.last]=Number(vehicle.startingKm);
      if (!reading(s.closes[s.last]) && reading(vehicle.closingKm)) s.closes[s.last]=Number(vehicle.closingKm);
    }
  }
  return s;
}
const activeOn = (s,d) => (!isDate(s.first) || d>=s.first) && (!isDate(s.end) || d<=s.end);
const datesOf = (s) => [...new Set([s.last,...Object.keys(s.daily),...Object.keys(s.starts),...Object.keys(s.closes),...Object.keys(s.recorded),...Object.keys(s.status),...Object.keys(s.attendance)])].filter(d=>isDate(d)&&activeOn(s,d)).sort();

function explicitOpening(s,p){
  const key=keyOf(p), month=p.billingFrom.slice(0,7);
  if(reading(s.openings[key])) return Number(s.openings[key]);
  if(calendarPeriod(p) && reading(s.legacyOpenings[month])) return Number(s.legacyOpenings[month]);
  // Legacy scalar belongs only to the matching calendar period.
  if(calendarPeriod(p) && isDate(s.last) && keyOf(s.periodFor(s.last))===key &&
    !Object.keys(s.openings).length && !Object.keys(s.legacyOpenings).length && reading(s.vehicle.monthOpenKm))
    return Number(s.vehicle.monthOpenKm);
  return "";
}

function confirmed(s,d,opening) {
  if (!reading(s.daily[d])) return false;
  if (s.recorded[d]===true) return true;
  if (s.recorded[d]===false) return false;
  const km=Number(s.daily[d]);
  if(km>0) return true;
  // Legacy automatic zeros before any valid baseline were not distance
  // entries. Keep the old raw maps intact and classify them separately.
  const realReading=Number(s.starts[d])>0 || Number(s.closes[d])>0;
  if(realReading) return true;
  return opening===0 && reading(s.starts[d]) && reading(s.closes[d]);
}

function periodsFor(s, selected) {
  const map=new Map();
  const add=p=>{ if(p && p.billingFrom && p.billingTo) map.set(keyOf(p),p); };
  for(const key of Object.keys(s.openings)) {
    const p=periodOfKey(key);
    if(p && keyOf(s.periodFor(p.billingFrom))===key) add(p);
  }
  for(const month of Object.keys(s.legacyOpenings)){
    const d=month+"-01";
    if(isDate(d)){const p=s.periodFor(d);if(calendarPeriod(p)) add(p);}
  }
  for(const d of datesOf(s)) add(s.periodFor(d));
  if(selected) add(selected);
  return [...map.values()].sort((a,b)=>a.billingFrom.localeCompare(b.billingFrom)||a.billingTo.localeCompare(b.billingTo));
}

function groupDays(s, periods, extraDate="") {
  const groups=new Map(periods.map(p=>[keyOf(p),[]]));
  for(const d of [...new Set([...datesOf(s),extraDate])].filter(d=>isDate(d)&&activeOn(s,d)).sort()) {
    const key=keyOf(s.periodFor(d));
    if(groups.has(key)) groups.get(key).push(d);
  }
  return groups;
}
function sumKm(s,days,opening,until="9999-12-31") {
  return days.reduce((total,d)=>d<=until && confirmed(s,d,opening)?total+Number(s.daily[d]):total,0);
}
function lastActualClosing(s,days,opening){
  for (const d of [...days].reverse()){
    const v=s.closes[d];
    if(confirmed(s,d,opening)&&reading(v)&&(Number(v)>0||opening===0)) return Number(v);
  }
  return "";
}

// Existing period openings take priority on reads; new/edited distances and
// opening corrections rebase subsequent unanchored periods atomically.
function timeline(s, selected, extraDate="") {
  const periods=periodsFor(s,selected), groups=groupDays(s,periods,extraDate);
  let carry="";
  const result=new Map();
  for(const p of periods){
    const key=keyOf(p),days=groups.get(key)||[];
    const saved=explicitOpening(s,p);
    const opening=saved!==""?saved:carry;
    const total=sumKm(s,days,opening);
    const end=opening!==""?opening+total:lastActualClosing(s,days,opening);
    result.set(key,{period:p,days,opening,total,end});
    if(end!=="") carry=end;
  }
  return result;
}

function dateView(s,date, plan=timeline(s,s.periodFor(date),date)) {
  const p=s.periodFor(date), entry=plan.get(keyOf(p));
  const opening=entry?.opening ?? "";
  if(!activeOn(s,date)) return {monthOpenKm:"",startingKm:"",closingKm:"",todayKm:"",monthlyKm:""};
  const recorded=confirmed(s,date,opening);
  if(opening==="") return {
    monthOpenKm:"",
    startingKm:recorded&&reading(s.starts[date])?Number(s.starts[date]):"",
    closingKm:recorded&&reading(s.closes[date])?Number(s.closes[date]):"",
    todayKm:recorded?Number(s.daily[date]):"",monthlyKm:""
  };
  const earlier=(entry?.days||[]).filter(d=>d<date);
  const start=opening+sumKm(s,earlier,opening);
  const daily=recorded?Number(s.daily[date]):"";
  const close=start+(recorded?daily:0);
  // Carry the period's accumulated KM forward on unentered dates, but
  // leave the monthly figure blank until the first confirmed entry.
  const hasPeriodKm=recorded || earlier.some(d=>confirmed(s,d,opening));
  return {monthOpenKm:opening,startingKm:start,closingKm:close,todayKm:daily,monthlyKm:hasPeriodKm?close-opening:""};
}
function visibleDistanceLogs(s,plan){
  const result={};
  for(const d of datesOf(s)){
    const entry=plan.get(keyOf(s.periodFor(d)));
    if(confirmed(s,d,entry?.opening??"")) result[d]=Number(s.daily[d]);
  }
  return result;
}
function readKm(vehicle,date,periodFor){
  const s=createState(vehicle,periodFor);
  const p=periodFor(date),plan=timeline(s,p,date);
  const openingMap={...s.openings};
  for(const [key,entry] of plan) if(entry.opening!=="") openingMap[key]=entry.opening;
  const view=dateView(s,date,plan);
  return {...view,dailyKmLogs:visibleDistanceLogs(s,plan),billingPeriodOpenKmLogs:openingMap};
}

// Persist only real saved dates. Gaps can show derived odometer values
// without inventing a saved daily distance. Historical pre-baseline zero
// entries are marked unrecorded, not deleted.
function applyKmUpdate(vehicle,row,date,periodFor){
  const s=createState(vehicle,periodFor), target=periodFor(date), targetKey=keyOf(target);
  if(!activeOn(s,date)) throw new Error("Select a date within the vehicle allocation.");
  const before=timeline(s,target,date);
  const previous=before.get(targetKey)?.opening??"";
  // Capture scalar-only legacy opening before adding a period map, so
  // later reads of earlier dates are not changed by the migration.
  for(const [key,entry] of before){
    if(entry.opening!=="" && !reading(s.openings[key]) &&
      explicitOpening(s,entry.period)!=="") s.openings[key]=entry.opening;
  }
  // Freeze classification before rebasing, especially legacy auto-zero
  // days. Do not overwrite stored actual distances.
  for(const d of datesOf(s)) if(reading(s.daily[d]) && s.recorded[d]===undefined)
    s.recorded[d]=confirmed(s,d,before.get(keyOf(periodFor(d)))?.opening??"");

  const supplied=row.monthOpenKm;
  if(supplied!=="" && supplied!==null && supplied!==undefined && !reading(supplied))
    throw new Error("Enter a valid non-negative Month Open KM.");
  let opening=previous;
  const explicitlyCorrecting=row.monthOpenKmCorrection===true;
  if(explicitlyCorrecting && !reading(supplied)) throw new Error("Enter a valid Month Open KM.");
  if(reading(supplied) && (explicitlyCorrecting || previous==="")){
    opening=Number(supplied);
    if(previous==="" || opening!==previous) s.manual[targetKey]=true;
  }
  // If the very first baseline is entered late, make it available from
  // arrival, even if a billing-period boundary occurred in the meantime.
  // Never backfill over existing verified openings or actual distances.
  if (previous==="" && opening!=="" && isDate(s.first) &&
      s.first<target.billingFrom &&
      ![...before.values()].some(e=>e.opening!=="" || e.days.some(d=>confirmed(s,d,e.opening)))) {
    const cursor=new Date(s.first);
    const firstKey=keyOf(periodFor(s.first));
    // These earlier empty periods and the selected period share one initial
    // baseline; the selected period is not an independent verified reset.
    s.manual[firstKey]=true;
    delete s.manual[targetKey];
    while (cursor.toISOString().slice(0,10)<target.billingFrom) {
      const day=cursor.toISOString().slice(0,10);
      const p=periodFor(day), key=keyOf(p);
      if (key!==targetKey) {
        s.openings[key]=opening;
        if(calendarPeriod(p)) s.legacyOpenings[p.billingFrom.slice(0,7)]=opening;
      }
      cursor.setUTCDate(cursor.getUTCDate()+1);
    }
    // Materialize baseline readings only on older dates already saved.
    for (const d of datesOf(s)) {
      if (d>=target.billingFrom || keyOf(periodFor(d))===targetKey) continue;
      s.starts[d]=opening;
      s.closes[d]=opening;
    }
  }
  // A blank input preserves an already recorded day; it cannot delete
  // distance history. A newly entered numeric zero is a confirmed record.
  const wasRecorded=confirmed(s,date,previous);
  const oldDistance=wasRecorded?Number(s.daily[date]):0;
  const input=row.todayKm;
  if(input!=="" && input!==null && input!==undefined && !reading(input))
    throw new Error("Enter a valid non-negative Today KM.");
  if(reading(input)){
    if(opening==="") throw new Error("Enter Month Open KM before Today KM.");
    s.daily[date]=Number(input);
    s.recorded[date]=true;
  }else if(!confirmed(s,date,previous)){
    s.recorded[date]=false;
  }
  const needsCarry=opening!==previous || (reading(input) && Number(input)!==oldDistance);
  if(opening!=="") s.openings[targetKey]=opening;
  const periods=periodsFor(s,target),groups=groupDays(s,periods,date);
  let carry=opening;
  let started=false;
  for(const p of periods){
    const key=keyOf(p);
    if(key===targetKey) started=true;
    if(!started) continue;
    if(key!==targetKey && (!needsCarry || s.manual[key]===true)) break; // independent verified baseline
    if(carry==="") break;
    s.openings[key]=carry;
    if(calendarPeriod(p)) s.legacyOpenings[p.billingFrom.slice(0,7)]=carry;
    let running=carry;
    for(const d of groups.get(key)||[]){
      s.starts[d]=running;
      if(confirmed(s,d,carry)) running+=Number(s.daily[d]);
      s.closes[d]=running;
    }
    carry=running;
  }
  const latest=isDate(s.last)&&s.last>date?s.last:date;
  const finalPlan=timeline(s,periodFor(latest),latest);
  const latestView=dateView(s,latest,finalPlan);
  return {
    dailyKmLogs:s.daily,
    dailyStartingKmLogs:s.starts,
    dailyClosingKmLogs:s.closes,
    dailyKmRecordedLogs:s.recorded,
    billingPeriodOpenKmLogs:s.openings,
    monthlyOpenKmLogs:s.legacyOpenings,
    billingPeriodManualOpeningLogs:s.manual,
    monthOpenKm:latestView.monthOpenKm,
    startingKm:latestView.startingKm===""?null:latestView.startingKm,
    closingKm:latestView.closingKm===""?null:latestView.closingKm,
    todayKm:latestView.todayKm===""?null:latestView.todayKm,
    monthlyKm:latestView.monthlyKm===""?null:latestView.monthlyKm,
  };
}
module.exports={containingPeriod,reading,readKm,applyKmUpdate};
