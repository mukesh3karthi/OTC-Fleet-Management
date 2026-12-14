import { NavLink, useNavigate } from "react-router-dom";
import { useContext } from "react";
import { EmployeeAccessContext, canEmployeeAccessPath } from "../administration/administrationAccess";
import { LayoutDashboard, NotebookPen, CreditCard, BookOpen, Truck, History, Download, LogOut, UserRoundPlus } from "lucide-react";
import "./icaccountssidebar.css";
const menu = [
 ["Dashboard", "", LayoutDashboard], ["Monthly Entry", "monthly-entry", NotebookPen],
 ["Payments", "payments", CreditCard], ["Vendor Onboarding", "vendor-onboarding", UserRoundPlus],
 ["Vendor Ledger", "vendor-ledger", BookOpen], ["Vehicle Master", "vehicle-master", Truck],
 ["Month-wise History", "history", History], ["Backup & Notes", "backup-notes", Download],
];
export default function ICAccountsSidebar({ setCollapsed }) {
 const employee = useContext(EmployeeAccessContext);
 const navigate = useNavigate();
 return <aside className="ica-sidebar"><nav aria-label="IC Accounts"><p>ACCOUNTS</p>
 {menu.filter(([,path]) => !employee || canEmployeeAccessPath(employee, `/intercartingdash/ic-accounts${path ? `/${path}` : ""}`)).map(([label,path,Icon]) => <NavLink key={label} title={label} aria-label={label} onClick={() => { if(window.innerWidth <= 560) setCollapsed(true); }} to={`/intercartingdash/ic-accounts${path ? `/${path}` : ""}`} end className={({isActive}) => isActive ? "ica-link selected" : "ica-link"}><Icon size={18}/><span>{label}</span></NavLink>)}
 </nav><button type="button" className="ica-link ica-logout" onClick={() => employee ? navigate(canEmployeeAccessPath(employee, "/intercartingdash") ? "/intercartingdash" : "/employee/welcome") : window.dispatchEvent(new Event("ica-request-logout"))}><LogOut size={18}/><span>{employee ? "Back to employee portal" : "IC Accounts logout"}</span></button></aside>;
}
