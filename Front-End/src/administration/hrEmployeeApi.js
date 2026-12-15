import axios from "axios";
import {
  employeeApiBase,
  employeeFetch,
  getVerifiedEmployee,
} from "./employeeSessionApi";

const origin = (import.meta.env.VITE_API_URL || "http://localhost:5000").replace(
  /\/+$/,
  "",
);
const administratorApi = axios.create({
  baseURL: origin + "/api/human-resources/employees",
  timeout: 60000,
});

async function request(method, path, data, config = {}) {
  if (!getVerifiedEmployee()) {
    const headers = {
      Authorization: "Bearer " + (localStorage.getItem("token") || ""),
      ...config.headers,
    };
    return administratorApi.request({
      ...config,
      method,
      url: path,
      data,
      headers,
    });
  }

  const url = new URL(
    employeeApiBase + "/human-resources/employees" + path,
    window.location.origin,
  );
  for (const [key, value] of Object.entries(config.params || {})) {
    if (value !== "" && value != null) url.searchParams.set(key, String(value));
  }
  const headers = new Headers(config.headers);
  headers.set("X-Employee-Module", "humanResources.employeeManagement");
  const options = { method, headers, signal: config.signal };
  if (data !== undefined) {
    if (data instanceof FormData) options.body = data;
    else {
      headers.set("Content-Type", "application/json");
      options.body = JSON.stringify(data);
    }
  }
  const response = await employeeFetch(url.toString(), options);
  if (!response.ok) {
    const payload = await response.clone().json().catch(() => ({}));
    throw Object.assign(
      new Error(payload.message || "Unable to complete the HR request."),
      { response: { data: payload, status: response.status } },
    );
  }
  return {
    status: response.status,
    data:
      config.responseType === "blob"
        ? await response.blob()
        : await response.json(),
  };
}

export const hrEmployeeApi = {
  get: (path, config) => request("GET", path, undefined, config),
  post: (path, data, config) => request("POST", path, data, config),
  put: (path, data, config) => request("PUT", path, data, config),
};
