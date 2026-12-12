import { useEffect, useLayoutEffect, useState, useCallback, useRef } from "react";
import { flushSync } from "react-dom";
import { useNavigate } from "react-router-dom";
import ICAccountsLogin from "../Loginpage/IcAccountlogin";
import { hasActiveMainSession } from "./MainloginProtectedRoute";
import { useICAccountsToast } from "../icaccounts/ICAccountsToast";
import {
  icAccountsApi, clearAccountsRequests, clearICAccountsSession,
  expireICAccountsSession, hadICAccountsSession, markICAccountsAuthenticated, endICAccountsSession,
} from "../icaccounts/icAccountsApi";

const EXPIRED_MESSAGE = "Session Expired. Please sign in again to continue.";
function returnPath() {
  if (!hasActiveMainSession()) return "/";
  // This is an expiry check only; IC Accounts still requires server verification.
  try {
    const payload = JSON.parse(atob(localStorage.getItem("token").split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    if (!Number.isFinite(payload.exp) || payload.exp * 1000 <= Date.now()) return "/";
  } catch { return "/"; }
  return "/intercartingdash";
}
export default function ICAccountsGate({ children }) {
  const [state, setState] = useState("checking");
  const [error, setError] = useState("");
  const navigate = useNavigate();
  const notify = useICAccountsToast();
  const navigateRef = useRef(navigate);
  useEffect(()=>{navigateRef.current=navigate;},[navigate]);
  const active = useRef(false);
  const generation = useRef(0);
  const pending = useRef(null);
  const exiting = useRef(false);
  const loggingOut = useRef(false);
  const leave = useCallback(() => navigateRef.current(returnPath(), {replace:true,state:{preserveIntercartingSession:true}}),[]);

  const expire = useCallback(() => {
    if (exiting.current || loggingOut.current) return;
    exiting.current = true;
    generation.current++;
    active.current = false;
    pending.current = null;
    clearICAccountsSession();
    flushSync(()=>setState("redirecting"));
    notify("expired", EXPIRED_MESSAGE);
    leave();
  }, [leave, notify]);

  const verify = useCallback(async (afterLogin = false) => {
    if (loggingOut.current || exiting.current) return;
    if (pending.current) return pending.current;
    const id = generation.current;
    const previouslyVerified = active.current || hadICAccountsSession();
    const request = (async () => {
      try {
        if (!afterLogin && !previouslyVerified) {
          await endICAccountsSession();
          if (id !== generation.current || exiting.current) return;
          setError("");
          setState("login");
          return;
        }
        const {data} = await icAccountsApi.get("/auth/session", {icaSessionProbe:true});
        if (!data.success) throw new Error("Unable to verify the Accounts session.");
        if (id !== generation.current || exiting.current) return;
        if (!active.current || afterLogin) markICAccountsAuthenticated();
        active.current = true;
        setError("");
        setState("ready");
      } catch(e) {
        if (id !== generation.current || exiting.current) return;
        if (e.response?.status === 401) {
          if (previouslyVerified || afterLogin) {
            expireICAccountsSession();
            expire();
          } else {
            clearAccountsRequests();
            setError("");
            setState("login");
          }
        } else {
          const denied = e.response?.status === 403;
          setError(denied ? "Permission denied. You do not have access to IC Accounts." : "Unable to verify your Accounts session. Check your connection and retry.");
          setState(active.current && !denied ? "ready" : "error");
        }
        if (afterLogin) throw e;
      }
    })();
    pending.current = request;
    try { await request; }
    finally { if (pending.current === request) pending.current = null; }
  }, [expire]);
  const handleLoginSuccess = useCallback(() => verify(true),[verify]);

  const logout = useCallback(async () => {
    if (loggingOut.current || exiting.current) return;
    loggingOut.current = true;
    generation.current++;
    active.current = false;
    pending.current = null;
    clearAccountsRequests();
    setState("checking");
    try {
      await icAccountsApi.post("/auth/logout", {});
      clearICAccountsSession();
      leave();
    } catch(e) {
      if(e.response?.status === 401) { clearICAccountsSession(); leave(); }
      else { loggingOut.current=false; setError("Unable to end Accounts session. Please retry."); setState("logout-error"); }
    }
  }, [leave]);

  useLayoutEffect(() => () => {
    // Internal tabs and StrictMode effect replay are not module exits.
    if (!/^\/intercartingdash\/ic-accounts(?:\/|$)/.test(window.location.pathname)) {
      exiting.current = true;
      generation.current++;
      active.current = false;
      if (!loggingOut.current) endICAccountsSession().catch(() => {});
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    const lifecycleGeneration = generation;
    // Check the HttpOnly cookie on entry/refresh before displaying any financial data.
    Promise.resolve().then(() => { if(mounted) verify(); });
    const resume = () => {
      if(document.visibilityState === "visible" && active.current && !loggingOut.current) verify();
    };
    const conceal = () => {
      generation.current++;
      active.current=false;
      pending.current=null;
      clearAccountsRequests();
      flushSync(()=>setState("checking"));
    };
    const pageHide = event => {
      conceal();
      // BFCache is a departure; normal reloads retain the verified marker.
      if (event.persisted) endICAccountsSession().catch(() => {});
    };
    const pageShow = event => { if(event.persisted) { conceal(); verify(); } };
    const historyNavigation = () => {
      if (!/^\/intercartingdash\/ic-accounts(?:\/|$)/.test(window.location.pathname)) {
        conceal();
        exiting.current = true;
        if (!loggingOut.current) endICAccountsSession().catch(() => {});
      }
    };
    const documentNavigation = event => {
      // A file download keeps this document open; it is not an Accounts exit.
      if (event.downloadRequest != null) return;
      if (!event.destination.sameDocument && event.navigationType !== "reload") {
        conceal();
        endICAccountsSession().catch(() => {});
      }
    };
    const timer=window.setInterval(resume,30000);
    window.addEventListener("pageshow",pageShow);
    window.addEventListener("pagehide",pageHide);
    window.addEventListener("popstate",historyNavigation);
    window.addEventListener("focus",resume);
    document.addEventListener("visibilitychange",resume);
    window.addEventListener("ica-session-expired",expire);
    window.addEventListener("ica-request-logout",logout);
    window.navigation?.addEventListener("navigate",documentNavigation);
    return () => {
      mounted=false;
      lifecycleGeneration.current++;
      active.current=false;
      pending.current=null;
      clearAccountsRequests();
      window.clearInterval(timer);
      window.removeEventListener("pageshow",pageShow);
      window.removeEventListener("pagehide",pageHide);
      window.removeEventListener("popstate",historyNavigation);
      window.removeEventListener("focus",resume);
      document.removeEventListener("visibilitychange",resume);
      window.removeEventListener("ica-session-expired",expire);
      window.removeEventListener("ica-request-logout",logout);
      window.navigation?.removeEventListener("navigate",documentNavigation);
    };
  },[verify,expire,logout]);

  if(state === "checking" || state === "redirecting") return <div className="ica-auth-loading" role="status"><div className="ica-auth-spinner"/><span>Securing your Accounts session...</span></div>;
  if(state === "error" || state === "logout-error") return <div className="ica-auth-loading" role="alert"><p>{error}</p><button onClick={()=>state === "logout-error" ? logout() : verify()}>Retry{state === "logout-error" ? " logout" : " verification"}</button><button onClick={leave}>Back to Intercarting</button></div>;
  if(state === "login") return <ICAccountsLogin onClose={leave} onLoginSuccess={handleLoginSuccess}/>;
  return <>{error && <div className="ica-refresh-status" role="alert">{error} <button onClick={()=>verify()}>Retry</button></div>}{children}</>;
}
