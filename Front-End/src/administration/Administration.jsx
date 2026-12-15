import { useContext, useEffect, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import {
  FaArrowLeft,
  FaChevronDown,
  FaDatabase,
  FaShieldAlt,
  FaUsers,
} from "react-icons/fa";
import Navbar from "../component/Navbar";
import { hasActiveMainSession } from "../Protectedroute/MainloginProtectedRoute";
import "../css/dashboard.css";
import "../css/sidebar.css";
import "./administration.css";
import {
  AdministrationContext,
  requestAccess,
  useAdministrationAccess,
  hrGroups,
  accessPages,
  EmployeeAccessContext,
  EmployeeSessionContext,
  canEmployeeAccessPath,
  canEmployee,
} from "./administrationAccess";
import { ICState } from "../icaccounts/ICAccountsSkeleton";
import "../icaccounts/icaccounts.css";

export function AdministrationProvider({ children }) {
  // Re-read the credential on navigation without re-verifying an unchanged token.
  useLocation();
  const token = localStorage.getItem("token") || "";
  const [result, setResult] = useState(null);
  useEffect(() => {
    if (!token || !hasActiveMainSession()) return;
    let cancelled = false;
    let timer;
    let expiresAt = 0;
    const expire = () => {
      if (expiresAt && expiresAt <= Date.now())
        setResult({ token, authorization: null });
    };
    requestAccess(token)
      .then(({ data }) => {
        if (cancelled) return;
        const valid =
          data.success === true &&
          data.user?.role === "admin" &&
          Number.isFinite(data.expiresAt) &&
          data.expiresAt > Date.now();
        setResult({ token, authorization: valid ? data : null });
        if (valid) {
          expiresAt = data.expiresAt;
          timer = window.setTimeout(expire, expiresAt - Date.now());
        }
      })
      .catch(() => {
        if (!cancelled) setResult({ token, authorization: null });
      });
    window.addEventListener("focus", expire);
    document.addEventListener("visibilitychange", expire);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      window.removeEventListener("focus", expire);
      document.removeEventListener("visibilitychange", expire);
    };
  }, [token]);
  const current = result?.token === token && hasActiveMainSession();
  return (
    <AdministrationContext.Provider
      value={{
        permissions: current ? result.authorization?.permissions : null,
        pending: Boolean(
          token && hasActiveMainSession() && result?.token !== token,
        ),
      }}
    >
      {children}
    </AdministrationContext.Provider>
  );
}

export function AdministrationGate({ module, children }) {
  const { canAccess, pending } = useAdministrationAccess();
  if (pending)
    return (
      <section className="content administration-placeholder" role="status">
        Verifying administration access...
      </section>
    );
  if (!canAccess(module))
    return (
      <section className="content administration-placeholder" role="alert">
        <h1>Access restricted</h1>
        <p>
          Your account does not have verified access to this administration
          module.
        </p>
        <NavLink className="administration-back" to="/dashboard">
          Back to Dashboard
        </NavLink>
      </section>
    );
  return children;
}

function Submenu({ pages, base, onNavigate }) {
  return (
    <div className="sidebar-submenu">
      {pages.map(([path, title]) => (
        <NavLink
          key={path}
          to={base + "/" + path}
          end
          className={({ isActive }) =>
            "sidebar-submenu-link" + (isActive ? " active" : "")
          }
          onClick={onNavigate}
        >
          <span className="sidebar-submenu-connector" aria-hidden="true" />
          <span className="sidebar-submenu-icon" aria-hidden="true">
            <FaDatabase />
          </span>
          <span className="sidebar-submenu-text">{title}</span>
        </NavLink>
      ))}
    </div>
  );
}

function MenuGroup({
  title,
  Icon,
  pages,
  base,
  collapsed,
  setCollapsed,
  onNavigate,
}) {
  const { pathname } = useLocation();
  const active =
    pages.some(([page]) => pathname === base + "/" + page) || pathname === base;
  const [menu, setMenu] = useState({ pathname, expanded: active });
  const expanded = menu.pathname !== pathname && active ? true : menu.expanded;
  return (
    <div className="sidebar-menu-group administration-menu-group">
      <button
        type="button"
        className={"sidebar-link" + (active ? " active" : "")}
        title={title}
        aria-expanded={!collapsed && expanded}
        aria-controls={base.slice(1) + "-" + pages[0][0]}
        onClick={() => {
          if (collapsed) setCollapsed(false);
          setMenu({ pathname, expanded: collapsed || !expanded });
        }}
      >
        <span className="sidebar-icon" aria-hidden="true">
          <Icon />
        </span>
        <span className="sidebar-text">{title}</span>
        <FaChevronDown
          className={"administration-chevron" + (expanded ? " expanded" : "")}
          aria-hidden="true"
        />
      </button>
      {!collapsed && expanded && (
        <div id={base.slice(1) + "-" + pages[0][0]}>
          <Submenu pages={pages} base={base} onNavigate={onNavigate} />
        </div>
      )}
    </div>
  );
}

export function AdministrationNavigation({ collapsed, setCollapsed }) {
  const { canAccess } = useAdministrationAccess();
  const employee = useContext(EmployeeAccessContext);
  const employeeAccessPages = accessPages.filter(([path]) => !employee || canEmployeeAccessPath(employee, "/access-management/" + path));
  const hr = employee ? (canEmployee(employee, "humanResources.view") || hrGroups.some(group => group.pages.some(([path]) => canEmployeeAccessPath(employee, "/human-resources/" + path)))) : canAccess("humanResources"),
    access = employee ? employeeAccessPages.length > 0 : canAccess("accessManagement");
  const closeMobile = () => {
    if (window.innerWidth <= 560) setCollapsed(true);
  };
  if (!hr && !access) return null;
  return (
    <div className="sidebar-section">
      {!collapsed && (
        <div className="sidebar-section-title">Administration</div>
      )}
      <div className="sidebar-section-menu">
        {hr && (
          <NavLink
            to="/human-resources"
            className={({ isActive }) =>
              "sidebar-link" + (isActive ? " active" : "")
            }
            title="Human Resources"
            onClick={closeMobile}
          >
            <span className="sidebar-icon" aria-hidden="true">
              <FaUsers />
            </span>
            <span className="sidebar-text">Human Resources</span>
          </NavLink>
        )}
        {access && (
          <MenuGroup
            title="Access Management"
            Icon={FaShieldAlt}
            pages={employeeAccessPages}
            base="/access-management"
            collapsed={collapsed}
            setCollapsed={setCollapsed}
            onNavigate={closeMobile}
          />
        )}
      </div>
    </div>
  );
}

export function HumanResourcesLayout() {
  const employee = useContext(EmployeeAccessContext);
  const session = useContext(EmployeeSessionContext);
  const [collapsed, setCollapsed] = useState(() => window.innerWidth <= 560);
  useEffect(() => {
    const resize = () => {
      if (window.innerWidth <= 560) setCollapsed(true);
    };
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);
  useEffect(() => {
    if (window.innerWidth > 560 || collapsed) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [collapsed]);
  const closeMobile = () => {
    if (window.innerWidth <= 560) setCollapsed(true);
  };
  return (
    <div className="dashboard-layout administration-hr-shell">
      <Navbar
        employee={employee}
        onEmployeeLogout={session?.logout}
        collapsed={collapsed}
        toggleSidebar={() => setCollapsed((value) => !value)}
      />
      <div className="dashboard-body">
        {!collapsed && (
          <div
            className="sidebar-mobile-overlay"
            onClick={closeMobile}
            aria-hidden="true"
          />
        )}
        <aside
          className={
            "sidebar administration-hr-sidebar" +
            (collapsed ? " collapsed" : "")
          }
        >
          <nav className="sidebar-menu" aria-label="Human Resources">
            <div className="sidebar-section">
              {!collapsed && (
                <div className="sidebar-section-title">Human Resources</div>
              )}
              <div className="sidebar-section-menu">
                {hrGroups.filter(group => !employee || group.pages.some(([path]) => canEmployeeAccessPath(employee, "/human-resources/" + path))).map((group) => (
                  <MenuGroup
                    key={group.title}
                    title={group.title}
                    Icon={group.icon}
                    pages={group.pages.filter(([path]) => !employee || canEmployeeAccessPath(employee, "/human-resources/" + path))}
                    base="/human-resources"
                    collapsed={collapsed}
                    setCollapsed={setCollapsed}
                    onNavigate={closeMobile}
                  />
                ))}
              </div>
            </div>
          </nav>
          <div className="sidebar-footer">
            <NavLink
              to={employee ? "/employee/welcome" : "/dashboard"}
              className="sidebar-link"
              title="Back to Dashboard"
            >
              <span className="sidebar-icon" aria-hidden="true">
                <FaArrowLeft />
              </span>
              <span className="sidebar-text">Back to Dashboard</span>
            </NavLink>
          </div>
        </aside>
        <main
          className={
            "dashboard-main-content" + (collapsed ? " sidebar-collapsed" : "")
          }
        >
          <Outlet />
        </main>
      </div>
    </div>
  );
}

export function AdministrationPageHeader({
  title,
  description = "ADMINISTRATION · ACCESS MANAGEMENT",
  children,
}) {
  return (
    <header className="administration-page-header">
      <div>
        <small>{description}</small>
        <h1>{title}</h1>
      </div>
      {children && (
        <div className="administration-page-actions">{children}</div>
      )}
    </header>
  );
}

export function AdministrationPlaceholder({ title, section }) {
  return (
    <section className="content administration-page administration-placeholder">
      <AdministrationPageHeader
        title={title}
        description={
          section.startsWith("Human Resources")
            ? "ADMINISTRATION · " + section
            : "ADMINISTRATION · ACCESS MANAGEMENT"
        }
      />
      <div className="administration-panel">
        <ICState message="This section is ready for a future implementation step. No employee records or transactions are available here yet." />
      </div>
    </section>
  );
}
