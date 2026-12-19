import { hasActiveMainSession } from "../Protectedroute/MainloginProtectedRoute";
import { canEmployee, trackingModuleForPath } from "./administrationAccess";

// In-flight deduplication only. No persisted identity, permission or order cache.
const origin = import.meta.env.PROD
  ? ""
  : (import.meta.env.VITE_API_URL || "http://localhost:5000").replace(
      /\/+$/,
      "",
    );

export const employeeApiBase = origin + "/api/auth/employee";

let identity = null;
let pendingLogin = null;
let generation = 0;
let identityEpoch = 0;

const pending = new Map();
const mutations = new Set();

export function setVerifiedEmployee(employee) {
  if (
    identity?.id !== employee?.id ||
    JSON.stringify(identity?.effectivePermissions) !==
      JSON.stringify(employee?.effectivePermissions)
  ) {
    identityEpoch++;
    generation++;
    pending.clear();
    mutations.clear();
  }

  identity = employee;
}

export function clearEmployeeRequests() {
  identity = null;
  pendingLogin = null;
  identityEpoch++;
  generation++;
  pending.clear();
  mutations.clear();
}

export function seedEmployeeLogin(data) {
  pendingLogin = data;
}

export function takeEmployeeLogin() {
  const data = pendingLogin;
  pendingLogin = null;
  return data;
}

export function getVerifiedEmployee() {
  return identity;
}

export async function employeeFetch(url, options = {}) {
  const method = (options.method || "GET").toUpperCase();
  const scope = identityEpoch;

  const key = `${generation}:${method}:${new Headers(options.headers).get("X-Employee-Module") || ""}:${url}`;

  const share = method === "GET" || url === employeeApiBase + "/activity";

  let promise = share ? pending.get(key) : null;

  if (!promise) {
    if (method !== "GET" && !url.endsWith("/activity")) {
      generation++;
      pending.clear();
    }

    promise = fetch(url, {
      ...options,
      credentials: "include",
      cache: "no-store",
      signal: AbortSignal.timeout(30000),
    });

    if (share) {
      pending.set(key, promise);

      promise
        .finally(() => {
          if (pending.get(key) === promise) {
            pending.delete(key);
          }
        })
        .catch(() => {});
    }
  }

  const response = await promise;

  if (scope !== identityEpoch)
    throw new DOMException("Employee session changed.", "AbortError");

  options.signal?.throwIfAborted();

  if (response.status === 401 && typeof window !== "undefined")
    window.dispatchEvent(new Event("employee-session-expired"));

  if (response.status === 403) {
    const error = await response
      .clone()
      .json()
      .catch(() => ({}));

    if (scope !== identityEpoch)
      throw new DOMException("Employee session changed.", "AbortError");

    if (
      error.code === "PASSWORD_CHANGE_REQUIRED" &&
      typeof window !== "undefined"
    )
      window.dispatchEvent(new Event("employee-password-required"));
    else if (typeof window !== "undefined")
      window.dispatchEvent(new Event("employee-permissions-denied"));
  }

  return response.clone();
}

// Production fix:
// Route authenticated employee triporders requests
// through the existing Vercel same-origin API proxy.
// Administrator and localhost requests remain unchanged.

export function employeeModuleFetch(module, url, options = {}) {
  if (!identity) {
    // Ignore stale secondary login tokens for our own trip-order API only.
    if (hasActiveMainSession()) {
      const parsed = new URL(url, window.location.origin);
      const configured = new URL(import.meta.env.VITE_API_URL || "http://localhost:5000", window.location.origin);
      const isTripAPI = (parsed.origin === window.location.origin || parsed.origin === configured.origin) &&
        (parsed.pathname === "/api/triporders" || parsed.pathname.startsWith("/api/triporders/"));
      if (isTripAPI) {
        const headers = new Headers(options.headers);
        headers.set("Authorization", `Bearer ${localStorage.getItem("token")}`);
        return fetch(url, { ...options, headers });
      }
    }
    return fetch(url, options);
  }

  let requestUrl = url;

  if (import.meta.env.PROD) {
    const parsed = new URL(url, window.location.origin);

    if (
      parsed.pathname === "/api/triporders" ||
      parsed.pathname.startsWith("/api/triporders/")
    ) {
      requestUrl = parsed.pathname + parsed.search;
    }
  }

  const headers = new Headers(options.headers);

  headers.set("X-Employee-Module", module);

  return employeeFetch(requestUrl, {
    ...options,
    headers,
  });
}

export function trackingModuleFetch(pathname, url, options = {}) {
  let requestUrl = url;

  if (getVerifiedEmployee() && import.meta.env.PROD) {
    const parsed = new URL(url, window.location.origin);

    if (
      parsed.pathname === "/api/triporders" ||
      parsed.pathname.startsWith("/api/triporders/")
    ) {
      requestUrl = parsed.pathname + parsed.search;
    }
  }

  return employeeModuleFetch(
    trackingModuleForPath(pathname),
    requestUrl,
    options,
  );
}

export function trackingDocumentFetch(url, options = {}) {
  const headers = new Headers(options.headers);
  const token = localStorage.getItem("token");

  if (token?.trim()) headers.set("Authorization", `Bearer ${token}`);

  return employeeModuleFetch("tracking.documents", url, {
    ...options,
    headers,
  });
}

export async function employeeSessionRequest(path, body) {
  const response = await employeeFetch(
    employeeApiBase + path,
    body === undefined
      ? {}
      : {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(body),
        },
  );

  const data = await response.json();

  if (!response.ok)
    throw Object.assign(
      new Error(data.message || "Unable to verify your session."),
      {
        status: response.status,
        code: data.code,
      },
    );

  return data;
}

// The original Key Account components use centralized
// employee or administrator authentication.

export async function keyAccountFetch(url, options = {}) {
  if (identity) {
    const parsed = new URL(url, window.location.origin);

    if (!parsed.pathname.startsWith("/api/triporders"))
      throw new Error("Unsupported Key Account endpoint.");

    const endpoint =
      employeeApiBase +
      "/key-account/orders" +
      parsed.pathname.slice("/api/triporders".length) +
      parsed.search;

    const method = (options.method || "GET").toUpperCase(),
      key = `${identityEpoch}:${identity.id}:${method}:${endpoint}`;

    if (method === "GET") return employeeFetch(endpoint, options);

    if (mutations.has(key))
      throw new Error("A request is already in progress. Please wait.");

    mutations.add(key);

    try {
      return await employeeFetch(endpoint, options);
    } finally {
      mutations.delete(key);
    }
  }

  const token = hasActiveMainSession() ? localStorage.getItem("token") : null;

  if (!token?.trim()) throw new Error("Please sign in through Main Login.");

  const headers = new Headers(options.headers);

  headers.set("Authorization", `Bearer ${token}`);

  const response = await fetch(url, {
    ...options,
    headers,
    signal: options.signal
      ? AbortSignal.any([options.signal, AbortSignal.timeout(30000)])
      : AbortSignal.timeout(30000),
  });

  return response;
}

export const keyAccountActor = () =>
  identity?.employeeName || localStorage.getItem("username") || "Administrator";

export const canKeyAccount = (permission) =>
  identity
    ? canEmployee(identity, "orderManagement." + permission)
    : hasActiveMainSession();

export const canViewLifecycleStep = (key) =>
  canKeyAccount("lifecycle.view") &&
  (key === "po-document"
    ? canKeyAccount("documents.view")
    : key === "invoice-payment"
      ? canKeyAccount("invoices.view") || canKeyAccount("payments.view")
      : true);
