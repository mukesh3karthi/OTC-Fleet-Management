import axios from "axios";
import { useCallback, useEffect, useRef, useState } from "react";
import { getVerifiedEmployee, employeeApiBase } from "../administration/employeeSessionApi";
export const icAccountsApi = axios.create({
  baseURL: import.meta.env.PROD ? "/api/ic-accounts" : (import.meta.env.VITE_API_URL || "http://localhost:5000").replace(/\/+$/, "") + "/api/ic-accounts",
  withCredentials: true, timeout: 15000,
  headers: { "X-IC-Accounts": "1", "Content-Type": "application/json" },
});
let authGeneration = 0;
const accountIdentity = () => {
  const employee = getVerifiedEmployee();
  return employee ? JSON.stringify([employee.id, employee.effectivePermissions]) : "module-session";
};
let cacheIdentity = accountIdentity();
function syncAccountIdentity() {
  const current = accountIdentity();
  if (current !== cacheIdentity) { clearAccountsRequests(); cacheIdentity = current; }
}
let sessionExpired = false;
let sessionVerified = false;
const SESSION_MARKER = "icAccountsSessionVerified";
// Only a normal reload may restore this document's verified Accounts session.
if (performance.getEntriesByType("navigation")[0]?.type !== "reload") {
  sessionStorage.removeItem(SESSION_MARKER);
}
let leavingRequest = null;
export function endICAccountsSession() {
  clearICAccountsSession();
  if (!leavingRequest) {
    leavingRequest = fetch(icAccountsApi.defaults.baseURL + "/auth/logout", {
      method: "POST", credentials: "include", keepalive: true,
      headers: { "X-IC-Accounts": "1", "Content-Type": "application/json" },
      body: "{}",
    }).then(response => {
      if (!response.ok && response.status !== 401) throw new Error("Unable to end Accounts session.");
    }).finally(() => { leavingRequest = null; });
  }
  return leavingRequest;
}
export const isICAccountsSessionExpired = () => !getVerifiedEmployee() && sessionExpired;
export const hadICAccountsSession = () => sessionStorage.getItem(SESSION_MARKER) === "true";
export function clearICAccountsSession() {
  sessionVerified = false;
  authGeneration++;
  sessionExpired = true;
  sessionStorage.removeItem(SESSION_MARKER);
  clearAccountsRequests();
}
export function markICAccountsAuthenticated() {
  // Effect replay may verify the same cookie again while data is loading.
  // Only a real authentication transition should invalidate its requests.
  if (sessionVerified && !sessionExpired) return;
  sessionVerified = true;
  authGeneration++;
  sessionExpired = false;
  sessionStorage.setItem(SESSION_MARKER, "true");
  clearAccountsRequests();
}
export function expireICAccountsSession() {
  if (sessionExpired) return;
  clearICAccountsSession();
  window.dispatchEvent(new Event("ica-session-expired"));
}
icAccountsApi.interceptors.request.use(config => {
  if (getVerifiedEmployee()) {
    config.baseURL = employeeApiBase + "/ic-accounts";
    config.icaEmployee = true;
    config.icaEmployeeIdentity = accountIdentity();
    return config;
  }
  config.icaAuthGeneration = authGeneration;
  if (sessionExpired && !config.url?.startsWith("/auth/")) throw new axios.CanceledError("IC Accounts session is no longer active");
  return config;
});
const pendingRequests = new Map();
const cachedResponses = new Map();
const listeners = new Set();
let epoch = 0;
const TTL = 60000;
export const isAccountsRequestCanceled = error => axios.isCancel(error) || error?.code === "ERR_CANCELED";
export const peekAccountsData = url => { syncAccountIdentity(); return cachedResponses.get(url)?.response; };
export function getAccountsData(url, { force = false } = {}) {
  syncAccountIdentity();
  if (pendingRequests.has(url)) return pendingRequests.get(url);
  const cached = cachedResponses.get(url);
  if (!force && cached && Date.now() - cached.at < TTL) return Promise.resolve(cached.response);
  const started = epoch;
  const request = icAccountsApi.get(url).then(response => {
    if (started === epoch) cachedResponses.set(url, { response, at: Date.now() });
    return response;
  }).finally(() => { if (pendingRequests.get(url) === request) pendingRequests.delete(url); });
  pendingRequests.set(url, request);
  return request;
}
export function invalidateAccountsData(prefixes, { notify = true } = {}) {
  epoch++;
  const matches = url => prefixes.some(prefix => url === prefix || (prefix !== "/months" && (url.startsWith(prefix + "/") || url.startsWith(prefix + "?"))));
  for (const url of cachedResponses.keys()) if (matches(url)) cachedResponses.delete(url);
  for (const url of pendingRequests.keys()) if (matches(url)) pendingRequests.delete(url);
  if (notify) for (const listener of listeners) listener(matches);
}
export function clearAccountsRequests() {
  epoch++;
  pendingRequests.clear();
  cachedResponses.clear();
}
export function useAccountsResource(url, { enabled = true } = {}) {
  const [data, setData] = useState(() => enabled ? peekAccountsData(url)?.data ?? null : null);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const sequence = useRef(0);
  const retry = useCallback((force = true) => {
    if (!enabled) return Promise.resolve();
    const ticket = ++sequence.current;
    const cached = cachedResponses.get(url);
    setRefreshing(force || !cached || Date.now() - cached.at >= TTL);
    return getAccountsData(url, { force }).then(response => {
      if (ticket === sequence.current) { setData(response.data); setError(""); }
    }).catch(e => {
      if (ticket === sequence.current && !isAccountsRequestCanceled(e) && e.response?.status !== 401) setError(e.response?.data?.message || (e.code === "ERR_NETWORK" ? "Network connection failed. Please retry." : "Unable to load records. Please retry."));
    }).finally(() => { if (ticket === sequence.current) setRefreshing(false); });
  }, [url, enabled]);
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const counter = sequence;
    Promise.resolve().then(() => { if (!cancelled) retry(false); });
    const listener = matches => { if (matches(url)) retry(false); };
    listeners.add(listener);
    return () => { cancelled = true; counter.current++; listeners.delete(listener); };
  }, [url, retry, enabled]);
  return { data, error: refreshing && data === null ? "" : error, refreshing: refreshing && data !== null, loading: enabled && data === null && (!error || refreshing), retry, setData };
}
icAccountsApi.interceptors.response.use(response => {
  if (response.config?.icaEmployeeIdentity && response.config.icaEmployeeIdentity !== accountIdentity())
    throw new axios.CanceledError("Employee account access changed");
  if (response.config?.icaAuthGeneration !== undefined && response.config.icaAuthGeneration !== authGeneration) throw new axios.CanceledError("Discarded response from an earlier IC Accounts session");
  const method = response.config?.method?.toLowerCase();
  const url = response.config?.url || "";
  if (method && method !== "get" && !url.startsWith("/auth/")) {
    if (url.startsWith("/vendors")) invalidateAccountsData(["/vendors"], { notify: false });
    else if (url === "/customer-billing") invalidateAccountsData(["/customer-billing", "/vehicles"]);
    else if (url.startsWith("/months")) {
      const match = url.match(/^\/months\/(\d{4}-\d{2})\/(entries|payments|lock)/);
      invalidateAccountsData(["/overview", "/months", ...(match ? [`/months/${match[1]}/${match[2]}`] : [])]);
      // Month metadata changes on mutations; preserve unrelated cached month records.
      cachedResponses.delete("/months");
    }
  }
  return response;
}, e => {
  const config = e.config || {};
  if (config.icaEmployee) {
    if (e.response?.status === 401) window.dispatchEvent(new Event("employee-session-expired"));
    if (e.response?.status === 403) window.dispatchEvent(new Event("employee-permissions-denied"));
    return Promise.reject(e);
  }
  const stale = config.icaAuthGeneration !== undefined && config.icaAuthGeneration !== authGeneration;
  const url = config.url || "";
  if (!stale && e.response?.status === 401 && !["/auth/login", "/auth/logout"].includes(url) && !config.icaSessionProbe) expireICAccountsSession();
  return Promise.reject(e);
});
