import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { FaEye, FaEyeSlash } from "react-icons/fa";
import { AdministrationPageHeader } from "./Administration";
import { ICButtonBusy, WorkspaceLoader } from "../icaccounts/ICAccountsSkeleton";
import "./employee.css";

const apiOrigin = import.meta.env.PROD
  ? ""
  : (import.meta.env.VITE_API_URL || "http://localhost:5000").replace(/\/+$/, "");
const apiBase = apiOrigin + "/api/auth/admin";
const emptyPasswords = () => ({
  currentPassword: "",
  newPassword: "",
  confirmNewPassword: "",
});
const passwordFields = [
  ["currentPassword", "Current Password"],
  ["newPassword", "New Password"],
  ["confirmNewPassword", "Confirm New Password"],
];

// Main administrator bearer authentication only; never call the employee session API.
async function adminRequest(path, options = {}) {
  const token = localStorage.getItem("token");
  if (!token?.trim())
    throw Object.assign(new Error("Please sign in again."), { status: 401 });
  const headers = new Headers(options.headers);
  headers.set("Authorization", "Bearer " + token);
  if (options.body) headers.set("Content-Type", "application/json");
  const timeout = AbortSignal.timeout(60000);
  const response = await fetch(apiBase + path, {
    ...options,
    headers,
    credentials: "omit",
    cache: "no-store",
    signal: options.signal ? AbortSignal.any([options.signal, timeout]) : timeout,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.success !== true) {
    throw Object.assign(
      new Error(data.message || "Unable to complete the request. Please try again."),
      { status: response.status },
    );
  }
  return data;
}

export default function AdminProfile() {
  const navigate = useNavigate();
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [passwords, setPasswords] = useState(emptyPasswords);
  const [visiblePasswords, setVisiblePasswords] = useState({});
  const [retry, setRetry] = useState(0);
  const submitting = useRef(false);
  const mounted = useRef(false);

  const signOut = useCallback((passwordChanged = false) => {
    // Match the administrator sign-out behavior in the existing Navbar.
    localStorage.removeItem("token");
    localStorage.removeItem("username");
    sessionStorage.clear();
    navigate("/", {
      replace: true,
      state: passwordChanged ? { adminPasswordChanged: true } : undefined,
    });
  }, [navigate]);

  useEffect(() => {
    mounted.current = true;
    const controller = new AbortController();
    setLoading(true);
    setError("");
    adminRequest("/profile", { signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted) return;
        if (data.user?.role !== "admin" || typeof data.user.username !== "string")
          return signOut();
        setProfile(data.user);
      })
      .catch((failure) => {
        if (controller.signal.aborted) return;
        if (failure.status === 401 || failure.status === 403) return signOut();
        setError(failure.message || "Unable to load your profile.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => {
      mounted.current = false;
      controller.abort();
    };
  }, [retry, signOut]);

  const changePassword = async (event) => {
    event.preventDefault();
    if (submitting.current || !profile) return;
    setError("");
    const { currentPassword, newPassword, confirmNewPassword } = passwords;
    if (
      !currentPassword || newPassword.length < 12 || newPassword.length > 128 ||
      !newPassword.trim() || newPassword === currentPassword || newPassword !== confirmNewPassword
    ) {
      setError("Use a different password of 12–128 characters and confirm it exactly.");
      return;
    }
    submitting.current = true;
    setBusy(true);
    // Avoid clearing a fresh login if the request finishes after navigating away.
    const submittedToken = localStorage.getItem("token");
    try {
      await adminRequest("/change-password", {
        method: "POST",
        body: JSON.stringify({ currentPassword, newPassword, confirmNewPassword }),
      });
      if (localStorage.getItem("token") === submittedToken) signOut(true);
    } catch (failure) {
      if ([401, 403, 409].includes(failure.status)) {
        if (localStorage.getItem("token") === submittedToken) signOut();
      } else if (mounted.current) {
        setError(failure.status
          ? failure.message
          : "Unable to confirm the password change. Try signing in with your new password before retrying.");
      }
    } finally {
      submitting.current = false;
      if (mounted.current) {
        setBusy(false);
        setPasswords(emptyPasswords());
        setVisiblePasswords({});
      }
    }
  };

  return (
    <section className="content administration-page employee-page employee-profile-page employee-session">
      <AdministrationPageHeader
        title="My Profile"
        description="Manage your personal information and account security."
      >
        <button
          type="button"
          className="employee-button"
          onClick={() => signOut()}
          disabled={busy}
        >
          Sign Out
        </button>
      </AdministrationPageHeader>

      {loading ? (
        <WorkspaceLoader message="Verifying your administrator profile..." />
      ) : !profile ? (
        <section className="employee-session-panel">
          <p role="alert" className="employee-error">{error || "Unable to load your profile."}</p>
          <button type="button" className="employee-button" onClick={() => setRetry((value) => value + 1)}>
            Retry
          </button>
        </section>
      ) : (
        <>
          {error && <p role="alert" className="employee-error">{error}</p>}
          <section className="employee-session-panel employee-profile-card">
            <div className="employee-profile-avatar" aria-hidden="true">
              {profile.username.trim().charAt(0).toUpperCase()}
            </div>
            <div className="employee-profile-details">
              <h2>{profile.username}</h2>
              <p>Administrator</p>
              <dl>
                <div>
                  <dt>Username</dt>
                  <dd>{profile.username}</dd>
                </div>
                <div>
                  <dt>Account Type</dt>
                  <dd>Administrator</dd>
                </div>
                <div>
                  <dt>Account Status</dt>
                  <dd><span className="employee-status active">Active</span></dd>
                </div>
              </dl>
            </div>
          </section>

          <form
            id="change-password"
            className="employee-session-panel employee-profile-security"
            onSubmit={changePassword}
          >
            <h2>Change Password</h2>
            <p className="employee-help">
              Use 12–128 characters. After changing your password, you will need to sign in again.
            </p>
            <div className="employee-fields">
              {passwordFields.map(([key, label]) => (
                <label className="employee-field" key={key}>
                  {label}
                  <span className="employee-password-input">
                    <input
                      type={visiblePasswords[key] ? "text" : "password"}
                      required
                      maxLength={key === "currentPassword" ? 1024 : 128}
                      minLength={key === "currentPassword" ? 1 : 12}
                      autoComplete={key === "currentPassword" ? "current-password" : "new-password"}
                      value={passwords[key]}
                      disabled={busy}
                      onChange={(event) => setPasswords((previous) => ({
                        ...previous,
                        [key]: event.target.value,
                      }))}
                    />
                    <button
                      type="button"
                      className="employee-password-toggle"
                      aria-label={`${visiblePasswords[key] ? "Hide" : "Show"} ${label.toLowerCase()}`}
                      aria-pressed={Boolean(visiblePasswords[key])}
                      disabled={busy}
                      onClick={() => setVisiblePasswords((previous) => ({
                        ...previous,
                        [key]: !previous[key],
                      }))}
                    >
                      {visiblePasswords[key] ? <FaEyeSlash aria-hidden="true" /> : <FaEye aria-hidden="true" />}
                    </button>
                  </span>
                </label>
              ))}
            </div>
            <button type="submit" className="employee-button primary" disabled={busy}>
              {busy ? <ICButtonBusy label="Saving changes..." /> : "Change Password"}
            </button>
          </form>
        </>
      )}
    </section>
  );
}
