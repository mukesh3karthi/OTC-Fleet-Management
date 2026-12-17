import {
  Wallet,
  CircleCheck,
  Hourglass,
  TriangleAlert,
  Percent,
  Scissors,
} from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
  PieChart,
  Pie,
  Cell,
} from "recharts";
import { vendorTotals, money } from "./icAccountsData";
import "./icdashboard.css";
import ICAccountsSkeleton from "./ICAccountsSkeleton";

const sum = (rows, key) => rows.reduce((s, r) => s + (Number(r[key]) || 0), 0);
export function Ranking({ title, rows, action }) {
  const max = Math.max(0, ...rows.map(([, value]) => Number(value) || 0));
  return (
    <section className="ica-panel">
      <div className="ica-panel-heading">
        <h2>{title}</h2>
        {action}
      </div>
      <div className="ica-ranking">
        {!rows.length && (
          <p className="ica-no-data">
            No calculated records for this selection.
          </p>
        )}
        {rows.map(([name, value], i) => (
          <div className="ica-rank" key={name}>
            <span title={name}>{name}</span>
            <div className="ica-track">
              <i
                style={{
                  width: `${max ? Math.max(0, (value / max) * 100) : 0}%`,
                  background: [
                    "#0aa398",
                    "#36b9b0",
                    "#38a9d5",
                    "#9380d8",
                    "#e590a3",
                  ][i % 5],
                }}
              />
            </div>
            <strong>{money(value)}</strong>
          </div>
        ))}
      </div>
    </section>
  );
}
export default function ICDashboard({ current, all, vendorRows, loading }) {
  if (loading) return <ICAccountsSkeleton page="Dashboard" />;
  const entries = current?.entries || [];
  const vendors = vendorRows || [];
  const trend = (all || [])
    .map((m) => {
      const r = vendorTotals(m.entries, m.payments);
      return {
        month: m.month,
        paid: sum(r, "paid"),
        outstanding: sum(r, "balance"),
      };
    })
    .reverse();
  const net = sum(vendors, "net"),
    paid = sum(vendors, "paid"),
    balance = sum(vendors, "balance");
  const stats = [
    ["Net vendor payable", net, Wallet, "#087e78"],
    ["Paid this month", paid, CircleCheck, "#23865f"],
    ["Outstanding · month", balance, Hourglass, "#b78628"],
    [
      "Outstanding · all months",
      sum(trend, "outstanding"),
      TriangleAlert,
      "#b65c45",
    ],
    ["GST payable", sum(entries, "gstAmount"), Percent, "#327ca5"],
    ["TDS deducted", sum(entries, "tdsAmount"), Scissors, "#7767a6"],
  ];
  const completed = entries.filter(
    (e) =>
      e.workingDays !== null &&
      e.workingDays !== undefined &&
      e.workingDays !== "",
  ).length;
  const progress = entries.length
    ? Math.round((completed / entries.length) * 100)
    : 0;
  const paymentProgress =
    net > 0 ? Math.max(0, Math.min(100, Math.round((paid / net) * 100))) : 0;
  const paymentData = [
    { name: "Paid", value: Math.max(0, paid) },
    { name: "Outstanding", value: Math.max(0, balance) },
  ];
  const ranked = [...vendors].sort((a, b) => b.balance - a.balance);
  return (
    <div className="ica-vendor-dashboard">
      <div className="ica-vd-banner">
        <div>
          <small>INTERCARTING · VENDOR ACCOUNTS</small>
          <h2>Vendor Accounts Overview</h2>
        </div>
      </div>
      <div className="ica-stats">
        {stats.map(([label, value, Icon, color]) => (
          <article
            className="ica-stat"
            key={label}
            style={{ "--stat-color": color }}
          >
            <div>
              <span>{label}</span>
              <Icon size={20} />
            </div>
            <strong>{money(value)}</strong>
          </article>
        ))}
      </div>
      <div className="ica-charts">
        <section className="ica-panel">
          <div className="ica-panel-heading">
            <h2>Month-wise vendor payable vs paid</h2>
          </div>
          <div className="ica-chart">
            {!trend.some((r) => r.paid || r.outstanding) ? (
              <p className="ica-no-data">
                Add monthly entries and confirm working days to view financial
                totals.
              </p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={trend}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="month" />
                  <YAxis
                    width={65}
                    tickFormatter={(v) =>
                      Math.abs(v) >= 100000 ? `${(v / 100000).toFixed(1)}L` : v
                    }
                  />
                  <Tooltip formatter={money} />
                  <Legend />
                  <Bar name="Paid" dataKey="paid" stackId="a" fill="#0aa398" />
                  <Bar
                    name="Outstanding"
                    dataKey="outstanding"
                    stackId="a"
                    fill="#ecc16c"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>
        <section className="ica-panel">
          <div className="ica-panel-heading">
            <h2>Vendor payment status</h2>
          </div>
          <div className="ica-vd-payment">
            <div className="ica-vd-donut">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={
                      paymentData.some((d) => d.value > 0)
                        ? paymentData
                        : [{ name: "No balance", value: 1 }]
                    }
                    dataKey="value"
                    innerRadius="70%"
                    outerRadius="92%"
                    stroke="none"
                  >
                    {(paymentData.some((d) => d.value > 0)
                      ? ["#0aa398", "#ecc16c"]
                      : ["#e5edef"]
                    ).map((color, i) => (
                      <Cell key={i} fill={color} />
                    ))}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
              <div>
                <strong>{paymentProgress}%</strong>
                <small>Paid</small>
              </div>
            </div>
            <div className="ica-vd-payment-values">
              <span>
                Paid <strong>{money(paid)}</strong>
              </span>
              <span>
                Outstanding <strong>{money(balance)}</strong>
              </span>
            </div>
          </div>
        </section>
      </div>
      <section className="ica-panel ica-vd-progress">
        <div className="ica-panel-heading">
          <h2>Monthly hire entry status</h2>
          <strong>{progress}% completed</strong>
        </div>
        <div className="ica-vd-progress-body">
          <div className="ica-track">
            <i style={{ width: `${progress}%`, background: "#0aa398" }} />
          </div>
          <div className="ica-vd-counts">
            {[
              ["Vendors", vendors.length],
              ["Vehicle entries", entries.length],
              ["Completed", completed],
              ["Pending", entries.length - completed],
            ].map(([label, value]) => (
              <div key={label}>
                <small>{label}</small>
                <strong>{value}</strong>
              </div>
            ))}
          </div>
        </div>
      </section>
      <section className="ica-panel ica-vd-summary">
        <div className="ica-panel-heading">
          <h2>Vendor-wise payment summary</h2>
        </div>
        <div className="ica-vd-table-wrap">
          <table>
            <thead>
              <tr>
                {["Vendor", "Net payable", "Paid", "Outstanding", "Status"].map(
                  (h) => (
                    <th key={h}>{h}</th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {ranked.map((r) => (
                <tr key={r.vendor}>
                  <td>{r.vendor}</td>
                  <td>{money(r.net)}</td>
                  <td>{money(r.paid)}</td>
                  <td>{money(r.balance)}</td>
                  <td>
                    <span
                      className="ica-vd-status"
                      data-status={r.balance > 0 ? "pending" : "settled"}
                    >
                      {r.balance > 0
                        ? r.paid > 0
                          ? "Part paid"
                          : "Unpaid"
                        : r.net > 0
                          ? "Settled"
                          : "No payable"}
                    </span>
                  </td>
                </tr>
              ))}
              {!ranked.length && (
                <tr>
                  <td colSpan={5}>No vendor records for this selection.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
      <Ranking
        title="Outstanding by vendor · selected month"
        rows={ranked
          .filter((r) => r.balance > 0)
          .map((r) => [r.vendor, r.balance])}
      />
    </div>
  );
}
