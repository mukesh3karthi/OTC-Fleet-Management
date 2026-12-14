import {
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Navigate, Outlet, useLocation, useNavigate } from "react-router-dom";
import Navbar from "../component/Navbar";
import Sidebar from "../component/Sidebar";
import {
  EmployeeAccessContext,
  EmployeeSessionContext,
  canViewEmployeeOrders,
  canViewEmployeeOrderDashboard,
  canViewEmployeeIntercarting,
  canEmployeeAccessPath,
} from "./administrationAccess";
import {
  clearEmployeeRequests,
  employeeSessionRequest,
  setVerifiedEmployee,
  takeEmployeeLogin,
} from "./employeeSessionApi";
import { hasActiveMainSession } from "../Protectedroute/MainloginProtectedRoute";
import { AdministrationPageHeader } from "./Administration";
import {
  ICButtonBusy,
  WorkspaceLoader,
} from "../icaccounts/ICAccountsSkeleton";
import "../css/dashboard.css";
import "./employee.css";

// One provider survives internal navigation; the backend still verifies EVERY API.
export function EmployeeProvider({ children }) {
  const routerNavigate = useNavigate();
  const navigation = useRef(routerNavigate);
  useEffect(() => {
    navigation.current = routerNavigate;
  }, [routerNavigate]);
  // BrowserRouter may recreate its navigation callback when the URL changes.
  // Keep authentication callbacks stable without retaining an old route closure.
  const navigate = useCallback((...args) => navigation.current(...args), []);
  const { pathname } = useLocation();
  const active = pathname !== "/" && !hasActiveMainSession();
  const [data, setData] = useState(null),
    [error, setError] = useState("");
  const serial = useRef(0),
    lastVerified = useRef(0),
    lastActivity = useRef(0);
  const current = useRef(null);
  const clear = useCallback(() => {
    serial.current++;
    current.current = null;
    setData(null);
    clearEmployeeRequests();
  }, []);
  const accept = useCallback(
    (value) => {
      if (!value.success || !value.employee)
        throw new Error("Invalid employee session response.");
      const end = Math.min(
        Date.parse(value.expiresAt),
        Date.parse(value.idleExpiresAt),
      );
      if (!Number.isFinite(end) || end <= Date.now())
        throw Object.assign(new Error("Session expired."), { status: 401 });
      current.current = value;
      lastVerified.current = Date.now();
      setVerifiedEmployee(value.employee);
      setData(value);
      setError("");
      if (value.employee.mustChangePassword)
        navigate("/employee/change-password", { replace: true });
    },
    [navigate],
  );
  const fail = useCallback(
    (failure) => {
      clear();
      if (failure.status === 401) return navigate("/", { replace: true });
      setError(
        failure.name === "TimeoutError"
          ? "Session verification timed out. Please retry."
          : "Unable to verify your session. Check your connection and retry.",
      );
    },
    [clear, navigate],
  );
  const refresh = useCallback(
    async (force = false) => {
      if (
        !force &&
        current.current &&
        Date.now() - lastVerified.current < 15000
      )
        return;
      const request = ++serial.current;
      try {
        const value = await employeeSessionRequest("/session");
        if (request === serial.current) accept(value);
      } catch (failure) {
        if (request === serial.current) fail(failure);
      }
    },
    [accept, fail],
  );
  useEffect(() => {
    let disposed = false;
    const requestSerial = serial;
    Promise.resolve().then(() => {
      if (disposed) return;
      if (active) {
        const login = takeEmployeeLogin();
        if (login) {
          try {
            accept(login);
            lastActivity.current = Date.now();
          } catch (failure) {
            fail(failure);
          }
        } else refresh(true);
      } else {
        clear();
        lastVerified.current = 0;
        lastActivity.current = 0;
      }
    });
    return () => {
      disposed = true;
      requestSerial.current++;
    };
  }, [active, refresh, clear, accept, fail]);
  useEffect(() => {
    if (!active || !data) return;
    const end = Math.min(
      Date.parse(data.expiresAt),
      Date.parse(data.idleExpiresAt),
    );
    const expired = () => {
      clear();
      navigate("/", { replace: true });
    };
    const timer = window.setTimeout(expired, Math.max(0, end - Date.now()));
    const interval = window.setInterval(() => refresh(true), 60000);
    const focus = () => refresh();
    const visible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    const passwordRequired = () => {
      clear();
      navigate("/employee/change-password", { replace: true });
      refresh(true);
    };
    const permissionsDenied = () => {
      refresh(true);
    };
    const activity = async (event) => {
      if (!event.isTrusted || Date.now() - lastActivity.current < 60000) return;
      lastActivity.current = Date.now();
      const request = ++serial.current;
      try {
        const value = await employeeSessionRequest("/activity", {});
        if (request === serial.current) accept(value);
      } catch (failure) {
        if (request === serial.current) fail(failure);
      }
    };
    const events = ["pointerdown", "keydown", "touchstart", "scroll"];
    events.forEach((event) =>
      window.addEventListener(event, activity, { passive: true }),
    );
    window.addEventListener("focus", focus);
    window.addEventListener("pageshow", focus);
    window.addEventListener("employee-session-expired", expired);
    window.addEventListener("employee-password-required", passwordRequired);
    window.addEventListener("employee-permissions-denied", permissionsDenied);
    document.addEventListener("visibilitychange", visible);
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(interval);
      events.forEach((event) => window.removeEventListener(event, activity));
      window.removeEventListener("focus", focus);
      window.removeEventListener("pageshow", focus);
      window.removeEventListener("employee-session-expired", expired);
      window.removeEventListener(
        "employee-password-required",
        passwordRequired,
      );
      window.removeEventListener(
        "employee-permissions-denied",
        permissionsDenied,
      );
      document.removeEventListener("visibilitychange", visible);
    };
  }, [active, data, accept, clear, fail, navigate, refresh]);
  const logout = useCallback(async () => {
    await employeeSessionRequest("/logout", {});
    clear();
    navigate("/", { replace: true });
  }, [clear, navigate]);
  const employee = active ? data?.employee || null : null;
  // Re-synchronize the API identity before descendant passive effects run.
  // React context can survive a development hot reload of the API module.
  useLayoutEffect(() => {
    if (employee) setVerifiedEmployee(employee);
  });
  return (
    <EmployeeSessionContext.Provider
      value={{ employee, error, refresh, logout, clear }}
    >
      <EmployeeAccessContext.Provider value={employee}>
        {children}
      </EmployeeAccessContext.Provider>
    </EmployeeSessionContext.Provider>
  );
}

export default function EmployeeSession({ children, standalone = false }) {
  const {
    employee,
    error: sessionError,
    refresh,
    logout: signOut,
    clear,
  } = useContext(EmployeeSessionContext);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const changing = pathname === "/employee/change-password";
  const operational =
    pathname.startsWith("/trip-dashboard") ||
    pathname === "/dashboard" ||
    pathname.startsWith("/intercartingdash") ||
    pathname.startsWith("/tracking") ||
    pathname.startsWith("/trip-details") ||
    pathname.startsWith("/vehicle-details") ||
    pathname.startsWith("/crane-vehicles") ||
    pathname.startsWith("/crane-tracking") ||
    pathname.startsWith("/project-movement") ||
    pathname.startsWith("/ownvehicledetaildash") ||
    pathname.startsWith("/assets") ||
    pathname.startsWith("/vehicle-documents") ||
    pathname.startsWith("/vehicle-maintenance") ||
    pathname.startsWith("/driver-management") ||
    pathname.startsWith("/human-resources") ||
    pathname.startsWith("/access-management");
  const ordersPath =
    /^\/trip-dashboard\/key-account(?:\/orders\/[a-f0-9]{24})?\/?$/i.test(
      pathname,
    );
  const dashboardPath =
    pathname === "/dashboard" || pathname === "/trip-dashboard";
  const availableOperationalModules = [
    canViewEmployeeIntercarting(employee) && "Intercarting",
    canViewEmployeeOrderDashboard(employee) && "Order Management",
    canEmployeeAccessPath(employee, "/trip-dashboard/traffic-management") &&
      "Traffic Management",
    canEmployeeAccessPath(employee, "/trip-dashboard/approval-management") &&
      "Management Approval",
    canEmployeeAccessPath(employee, "/tracking") && "Tracking",
    canEmployeeAccessPath(employee, "/ownvehicledetaildash") && "Own Vehicle",
    canEmployeeAccessPath(employee, "/vehicle-documents") &&
      "Vehicle Documents",
    canEmployeeAccessPath(employee, "/vehicle-maintenance") &&
      "Vehicle Maintenance",
    canEmployeeAccessPath(employee, "/driver-management") &&
      "Driver Management",
  ].filter(Boolean);
  const [collapsed, setCollapsed] = useState(() => window.innerWidth <= 560);
  useEffect(() => {
    const resize = () => { if (window.innerWidth <= 560) setCollapsed(true); };
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);
  useEffect(() => {
    if (window.innerWidth > 560 || collapsed) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previous; };
  }, [collapsed]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const [passwords, setPasswords] = useState({
    currentPassword: "",
    newPassword: "",
    confirmNewPassword: "",
  });
  const logout = async () => {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    try {
      await signOut();
    } catch {
      setError("Unable to sign out. Please retry.");
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };
  const changePassword = async (event) => {
    event.preventDefault();
    if (submitting.current) return;
    if (passwords.newPassword !== passwords.confirmNewPassword)
      return setError("New passwords do not match.");
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      await employeeSessionRequest("/change-password", passwords);
      clear();
      setPasswords({
        currentPassword: "",
        newPassword: "",
        confirmNewPassword: "",
      });
      navigate("/", {
        replace: true,
        state: { employeePasswordChanged: true },
      });
    } catch (failure) {
      if (failure.status === 401 || failure.status === 409) {
        clear();
        return navigate("/", { replace: true });
      }
      setError(failure.message || "Unable to change password. Please retry.");
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };
  if (!employee)
    return (
      <WorkspaceLoader
        fullPage
        message="Verifying your session..."
        error={sessionError}
        retry={() => refresh(true)}
      />
    );
  if (employee.mustChangePassword && !changing)
    return <Navigate to="/employee/change-password" replace />;
  if (
    operational &&
    !(
      (ordersPath && canViewEmployeeOrders(employee)) ||
      canEmployeeAccessPath(employee, pathname)
    )
  )
    return <Navigate to="/employee/welcome" replace />;
  if (standalone) return children;
  return (
    <div className="employee-session dashboard-layout">
      <Navbar
        employee={employee}
        onEmployeeLogout={logout}
        collapsed={collapsed}
        toggleSidebar={() => setCollapsed((value) => !value)}
      />
      <div className="dashboard-body">
        <Sidebar
          employee={employee}
          onEmployeeLogout={logout}
          collapsed={collapsed}
          setCollapsed={setCollapsed}
        />
        <main
          className={`dashboard-main-content ${operational ? "" : "administration-page employee-page"} ${collapsed ? "sidebar-collapsed" : ""}`}
        >
          {operational ? (
            <Suspense
              fallback={
                <WorkspaceLoader
                  variant={dashboardPath ? "dashboard" : "orders"}
                  message={
                    dashboardPath
                      ? "Loading dashboard..."
                      : "Loading your orders..."
                  }
                />
              }
            >
              <Outlet />
            </Suspense>
          ) : (
            <>
              <AdministrationPageHeader
                title={changing ? "Change Password" : "Employee Welcome"}
                description="OTC GROUPS · EMPLOYEE PORTAL"
              >
                <button
                  className="employee-button"
                  onClick={logout}
                  disabled={busy}
                >
                  Sign Out
                </button>
              </AdministrationPageHeader>
              {error && (
                <p role="alert" className="employee-error">
                  {error}
                </p>
              )}
              {changing ? (
                <form
                  className="employee-session-panel"
                  onSubmit={changePassword}
                >
                  <p className="employee-help">
                    {employee.mustChangePassword
                      ? "Change your temporary password to continue."
                      : "Change your employee password."}{" "}
                    Use 12–128 characters. After changing your password, sign in
                    again.
                  </p>
                  <div className="employee-fields">
                    {[
                      ["currentPassword", "Current Password"],
                      ["newPassword", "New Password"],
                      ["confirmNewPassword", "Confirm New Password"],
                    ].map(([key, label]) => (
                      <label className="employee-field wide" key={key}>
                        {label}
                        <input
                          type="password"
                          required
                          maxLength={128}
                          minLength={key === "currentPassword" ? 1 : 12}
                          autoComplete={
                            key === "currentPassword"
                              ? "current-password"
                              : "new-password"
                          }
                          value={passwords[key]}
                          disabled={busy}
                          onChange={(event) =>
                            setPasswords((previous) => ({
                              ...previous,
                              [key]: event.target.value,
                            }))
                          }
                        />
                      </label>
                    ))}
                  </div>
                  <button className="employee-button primary" disabled={busy}>
                    {busy ? (
                      <ICButtonBusy label="Saving changes..." />
                    ) : (
                      "Change Password"
                    )}
                  </button>
                </form>
              ) : (
                <section className="employee-session-panel">
                  <h2>Welcome, {employee.employeeName}</h2>
                  <p>
                    {employee.employeeCode} · {employee.designation}
                  </p>
                  <p>
                    Assigned role: {employee.roleName} ({employee.roleStatus})
                  </p>
                  <p className="employee-help">
                    {availableOperationalModules.length
                      ? `${availableOperationalModules.join(" and ")} ${availableOperationalModules.length > 1 ? "are" : "is"} available according to your assigned role permissions.`
                      : "No implemented operational module is authorized for your account."}
                  </p>
                  <button
                    className="employee-button"
                    onClick={() => navigate("/employee/change-password")}
                  >
                    Change Password
                  </button>
                </section>
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
