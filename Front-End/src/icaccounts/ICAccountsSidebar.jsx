import { NavLink } from "react-router-dom";
import { LayoutDashboard, NotebookPen, CreditCard, BookOpen, Truck, History, Download, LogOut, UserRoundPlus } from "lucide-react";
import "./icaccountssidebar.css";
const menu = [
 ["Dashboard", "", LayoutDashboard], ["Monthly Entry", "monthly-entry", NotebookPen],
 ["Payments", "payments", CreditCard], ["Vendor Onboarding", "vendor-onboarding", UserRoundPlus],
 ["Vendor Ledger", "vendor-ledger", BookOpen], ["Vehicle Master", "vehicle-master", Truck],
 ["Month-wise History", "history", History], ["Backup & Notes", "backup-notes", Download],
];
export default function ICAccountsSidebar({ setCollapsed }) {
 return <aside className="ica-sidebar"><nav aria-label="IC Accounts"><p>ACCOUNTS</p>
 {menu.map(([label,path,Icon]) => <NavLink key={label} title={label} aria-label={label} onClick={() => { if(window.innerWidth <= 560) setCollapsed(true); }} to={`/intercartingdash/ic-accounts${path ? `/${path}` : ""}`} end className={({isActive}) => isActive ? "ica-link selected" : "ica-link"}><Icon size={18}/><span>{label}</span></NavLink>)}
 </nav><button type="button" className="ica-link ica-logout" onClick={() => window.dispatchEvent(new Event("ica-request-logout"))}><LogOut size={18}/><span>IC Accounts logout</span></button></aside>;
}
