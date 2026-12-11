import { createContext, useContext, useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import "./icaccountstoast.css";
import { isICAccountsSessionExpired } from "./icAccountsApi";
const ToastContext = createContext(null);
export function useICAccountsToast() {
  const notify = useContext(ToastContext);
  if (!notify) throw new Error("IC Accounts toast provider is missing");
  return notify;
}
export default function ICAccountsToastProvider({ children }) {
  const [toast, setToast] = useState(null);
  const notify = useCallback((type, message) => {
    if (isICAccountsSessionExpired() && type !== "expired") return;
    if (message) setToast({ type, message: String(message) });
  }, []);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3000);
    return () => clearTimeout(timer);
  }, [toast]);
  const meta = { expired: ["Session Expired", "!"], success: ["Success", "✓"], warning: ["Required", "!"], error: ["Action Failed", "×"] };
  return <ToastContext.Provider value={notify}>
    {children}
    {toast && createPortal(<div className={`ica-toast ica-toast-${toast.type === "expired" ? "warning" : toast.type}`} role={["error", "expired"].includes(toast.type) ? "alert" : "status"}>
      <span className="ica-toast-icon" aria-hidden="true">{meta[toast.type][1]}</span>
      <div className="ica-toast-content"><strong>{meta[toast.type][0]}</strong><span>{toast.message}</span></div>
      <button type="button" className="ica-toast-close" aria-label="Close notification" onClick={() => setToast(null)}>×</button>
    </div>, document.body)}
  </ToastContext.Provider>;
}
