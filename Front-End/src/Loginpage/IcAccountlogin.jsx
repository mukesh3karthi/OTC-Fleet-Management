import { useState, useEffect, useRef } from "react";
import { Lock, User, Eye, EyeOff } from "lucide-react";
import { icAccountsApi } from "../icaccounts/icAccountsApi";
import "./icaccountlogin.css";
export default function ICAccountsLogin({ onClose, onLoginSuccess }) {
  const [username, U] = useState(""),
    [password, P] = useState(""),
    [show, S] = useState(false),
    [error, E] = useState(""),
    [loading, L] = useState(false);
  const busy = useRef(false);
  useEffect(() => {
    const fn = (e) => {
      if (e.key === "Escape" && !busy.current) onClose();
    };
    window.addEventListener("keydown", fn);
    return () => window.removeEventListener("keydown", fn);
  }, [onClose]);
  async function submit(e) {
    e.preventDefault();
    if (busy.current) return;
    busy.current = true;
    L(true);
    E("");
    try {
      const { data } = await icAccountsApi.post("/auth/login", {
        username: username.trim(),
        password,
      });
      if (!data.success) throw Error();
      P("");
      await onLoginSuccess();
    } catch (e) {
      E(
        e.response?.status === 401
          ? "Invalid username or password."
          : e.response?.status === 403
            ? "Sign-in permission denied. Please contact your administrator."
            : "Unable to login or verify session. Check backend connection.",
      );
    } finally {
      busy.current = false;
      L(false);
    }
  }
  return (
    <div
      className="ica-login-overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy.current) onClose();
      }}
    >
      <div
        className="ica-login-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ica-login-title"
      >
        <div className="ica-login-topbar" />
        <button
          className="ica-login-close"
          type="button"
          onClick={onClose}
          disabled={loading}
          aria-label="Close login"
        >
          ×
        </button>
        <div className="ica-login-icon">
          <Lock size={26} />
        </div>
        <p className="ica-login-eyebrow">Secure access</p>
        <h2 id="ica-login-title" className="ica-login-title">
          IC Accounts Login
        </h2>
        <p className="ica-login-subtitle">
          Sign in with your IC Accounts credentials.
        </p>
        <form onSubmit={submit} aria-busy={loading}>
          <div className="ica-login-field">
            <label htmlFor="ica-username">Username</label>
            <div className="ica-login-input-wrap">
              <User className="ica-login-input-icon" size={18} />
              <input
                id="ica-username"
                autoComplete="username"
                autoFocus
                required
                maxLength={128}
                disabled={loading}
                value={username}
                onChange={(e) => {
                  U(e.target.value);
                  E("");
                }}
                placeholder="Enter username"
              />
            </div>
          </div>
          <div className="ica-login-field">
            <label htmlFor="ica-password">Password</label>
            <div className="ica-login-input-wrap">
              <Lock className="ica-login-input-icon" size={18} />
              <input
                id="ica-password"
                type={show ? "text" : "password"}
                autoComplete="current-password"
                required
                maxLength={1024}
                disabled={loading}
                value={password}
                onChange={(e) => {
                  P(e.target.value);
                  E("");
                }}
                placeholder="Enter password"
              />
              <button
                type="button"
                className="ica-login-eye"
                onClick={() => S(!show)}
                aria-label={show ? "Hide password" : "Show password"}
                aria-pressed={show}
              >
                {show ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </div>
          {error && (
            <p className="ica-login-error" role="alert">
              {error}
            </p>
          )}
          <button className="ica-login-submit" disabled={loading}>
            <Lock size={16} />
            {loading ? "Signing in..." : "Login"}
          </button>
        </form>
        <div className="ica-login-divider" />
        <p className="ica-login-footer">Authorized personnel only</p>
      </div>
    </div>
  );
}
