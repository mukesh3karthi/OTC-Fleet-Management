import axios from "axios";
import { hasActiveMainSession } from "../Protectedroute/MainloginProtectedRoute";
import { useCallback, useEffect, useRef, useState } from "react";
import { getVerifiedEmployee, employeeApiBase } from "../administration/employeeSessionApi";
const adminAccountsBase = import.meta.env.PROD ? "/api/ic-accounts" : (import.meta.env.VITE_API_URL || "http://localhost:5000").replace(/\/+$/, "") + "/api/ic-accounts";
export const icAccountsApi = axios.create({
  baseURL: adminAccountsBase,
  withCredentials: true, timeout: 15000,
  headers: { "X-IC-Accounts": "1", "Content-Type": "application/json" },
});
// Cache and in-flight responses belong to one verified login identity.
const accountIdentity = () => {
  const employee = getVerifiedEmployee();
  if (employee) return JSON.stringify(["employee", employee.id, employee.effectivePermissions]);
  return hasActiveMainSession() ? "admin:" + localStorage.getItem("token") : null;
};
let cacheIdentity = accountIdentity();
let expiredIdentity = null;
function syncAccountIdentity() {
  const current = accountIdentity();
  if (current !== cacheIdentity) {
    clearAccountsRequests();
    cacheIdentity = current;
    expiredIdentity = null;
  }
  return current;
}
export const isICAccountsSessionExpired = () => {
  const identity = syncAccountIdentity();
  return !identity || identity === expiredIdentity;
};

icAccountsApi.interceptors.request.use(config => {
  if (typeof config.url !== "string" || !/^\/(?![/\\])/.test(config.url) || config.url.includes("\\"))
    throw new axios.CanceledError("Invalid Accounts API endpoint");
  const identity = syncAccountIdentity();
  if (!identity || identity === expiredIdentity)
    throw new axios.CanceledError("Your login session is no longer active");
  config.icaIdentity = identity;
  if (getVerifiedEmployee()) {
    config.baseURL = employeeApiBase + "/ic-accounts";
    config.icaEmployee = true;
    config.headers.delete("Authorization");
  } else {
    // Main JWT is the ONLY credential accepted by the administrator Accounts API.
    config.baseURL = adminAccountsBase;
    config.headers.set("Authorization", `Bearer ${localStorage.getItem("token")}`);
    config.withCredentials = false;
  }
  return config;
});
const pendingRequests = new Map();
const cachedResponses = new Map();
const listeners = new Set();
let epoch = 0;
const TTL = 60000;
export const isAccountsRequestCanceled = error => axios.isCancel(error) || error?.code === "ERR_CANCELED";
export const peekAccountsData = url => { const identity = syncAccountIdentity(); return identity && identity !== expiredIdentity ? cachedResponses.get(url)?.response : undefined; };
export function getAccountsData(url, { force = false } = {}) {
  const identity = syncAccountIdentity();
  if (!identity || identity === expiredIdentity) return Promise.reject(new axios.CanceledError("Your login session is no longer active"));
  if (pendingRequests.has(url)) return pendingRequests.get(url);
  const cached = cachedResponses.get(url);
  if (!force && cached && Date.now() - cached.at < TTL) return Promise.resolve(cached.response);
  const started = epoch;
  const request = icAccountsApi.get(url).then(response => {
    if (started === epoch && response.config.icaIdentity === accountIdentity()) cachedResponses.set(url, { response, at: Date.now() });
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
  if (response.config?.icaIdentity !== accountIdentity())
    throw new axios.CanceledError("Discarded response from an earlier login session");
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
  const identity = accountIdentity();
  // A delayed error from an old request must not sign out a new user.
  if (!config.icaIdentity || config.icaIdentity !== identity) return Promise.reject(e);
  if (config.icaEmployee) {
    if (e.response?.status === 401) window.dispatchEvent(new Event("employee-session-expired"));
    if (e.response?.status === 403) {
      window.dispatchEvent(new Event(e.response?.data?.code === "PASSWORD_CHANGE_REQUIRED"
        ? "employee-password-required" : "employee-permissions-denied"));
    }
  } else if (e.response?.status === 401) {
    expiredIdentity = identity;
    clearAccountsRequests();
    window.dispatchEvent(new Event("main-session-expired"));
  }
  return Promise.reject(e);
});
