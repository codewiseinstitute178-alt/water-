import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Users, UserCheck, UserRound, Droplets, Truck, CalendarDays, Wallet, AlertTriangle,
  TrendingUp, ArrowUpRight, Plus, MessageCircle, ReceiptText, Package, Clock, Sparkles, CheckCircle2
} from 'lucide-react';
import {
  ResponsiveContainer, AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip,
  BarChart, Bar, PieChart, Pie, Cell
} from 'recharts';
import { api } from '../api';
import { useAuth } from '../context/AuthContext';
import { StatCard, Avatar, Badge, PageLoader, EmptyState } from '../components/ui';
import { fmtMoney, fmtNumber, fmtDate, greeting } from '../utils';

const METHOD_COLORS = ['#0B5FFF', '#06B6D4', '#22C55E', '#F59E0B', '#8B5CF6'];

export default function Dashboard() {
  const { admin } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api('/dashboard').then(setData).catch((e) => setError(e.message));
  }, []);

  if (error) return <EmptyState icon={AlertTriangle} title="Could not load dashboard" message={error} />;
  if (!data) return <PageLoader />;

  const { stats, inventory, supplyChart, revenueChart, methods, recentDeliveries, topCustomers, topAgents } = data;
  const paidMethods = methods.filter((m) => m.amount > 0);

  const showSetup = stats.totalBottles === 0 && stats.totalReceived === 0;
  const setupSteps = [
    { icon: Package, title: 'Add bottle stock', text: 'Set how many full, empty and damaged bottles you have.', to: '/inventory', done: inventory.full > 0 },
    { icon: Users, title: 'Add your customers', text: 'Create accounts with area, bottle price and quantity.', to: '/customers', done: stats.totalCustomers > 0 },
    { icon: Truck, title: 'Record a delivery', text: 'Log bottles delivered and empties returned.', to: '/deliveries', done: stats.totalBottles > 0 },
    { icon: Wallet, title: 'Record a payment', text: 'Collect via cash, bank, Easypaisa or JazzCash.', to: '/payments', done: stats.totalReceived > 0 }
  ];
  const setupDone = setupSteps.filter((s) => s.done).length;

  return (
    <div className="page page-dashboard">
      <div className="page-head">
        <div>
          <span className="eyebrow light"><span className="live-dot" /> {greeting()}, {admin?.name?.split(' ')[0]}</span>
          <h2 className="page-title">Business overview</h2>
          <p className="page-sub">
            {new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
            <span className="sep">·</span>{data.currentMonthLabel} performance
          </p>
        </div>
        <div className="head-actions">
          <Link to="/deliveries" className="btn btn-primary"><Plus size={16} /> New delivery</Link>
          <Link to="/payments" className="btn btn-soft"><ReceiptText size={16} /> Record payment</Link>
          <Link to="/whatsapp" className="btn btn-ghost"><MessageCircle size={16} /> WhatsApp</Link>
        </div>
      </div>

      {showSetup && (
        <section className="setup-card">
          <div className="setup-top">
            <div>
              <span className="eyebrow"><Sparkles size={14} /> Getting started</span>
              <h3>Set up your water business in 4 quick steps</h3>
              <p>Add your stock, customers and first transactions — every page of the dashboard updates automatically.</p>
            </div>
            <div className="setup-progress">
              <strong>{setupDone}<span>/{setupSteps.length}</span></strong>
              <span>steps completed</span>
            </div>
          </div>
          <div className="setup-bar"><div className="setup-bar-fill" style={{ width: `${(setupDone / setupSteps.length) * 100}%` }} /></div>
          <div className="setup-grid">
            {setupSteps.map(({ icon: Icon, title, text, to, done }) => (
              <Link key={title} to={to} className={`setup-step ${done ? 'done' : ''}`}>
                <span className="setup-step-icon">{done ? <CheckCircle2 size={18} /> : <Icon size={18} />}</span>
                <div>
                  <strong>{title}</strong>
                  <p>{text}</p>
                </div>
                <ArrowUpRight size={15} className="setup-step-go" />
              </Link>
            ))}
          </div>
        </section>
      )}

      {inventory.lowStock && !showSetup && (
        <div className="alert-banner warning">
          <span className="alert-icon"><AlertTriangle size={18} /></span>
          <div>
            <strong>Low bottle stock</strong>
            <p>Only {fmtNumber(inventory.full)} full bottles remain. Minimum threshold is {fmtNumber(inventory.threshold)}.</p>
          </div>
          <Link to="/inventory" className="btn btn-sm btn-warning">Restock now</Link>
        </div>
      )}

      <div className="stats-grid">
        <StatCard icon={Users} label="Total customers" value={fmtNumber(stats.totalCustomers)} sub={`${stats.activeCustomers} active accounts`} tone="blue" />
        <StatCard icon={UserCheck} label="Active customers" value={fmtNumber(stats.activeCustomers)} sub={`${stats.totalCustomers - stats.activeCustomers} inactive`} tone="green" />
        <StatCard icon={Droplets} label="Total bottles supplied" value={fmtNumber(stats.totalBottles)} sub="All delivered bottles" tone="cyan" />
        <StatCard icon={Truck} label="Today's deliveries" value={fmtNumber(stats.todayBottles)} sub={`${stats.deliveriesToday} delivery records`} tone="indigo" />
        <StatCard icon={CalendarDays} label="Monthly deliveries" value={fmtNumber(stats.monthBottles)} sub={data.currentMonthLabel} tone="teal" />
        <StatCard icon={Wallet} label="Total payments received" value={fmtMoney(stats.totalReceived)} sub={`${fmtMoney(stats.todayCollections)} today`} tone="green" />
        <StatCard icon={AlertTriangle} label="Pending payments" value={fmtMoney(stats.pendingPayments)} sub={`${stats.customersWithDues} customers with dues`} tone="amber" />
        <StatCard icon={TrendingUp} label="Monthly revenue" value={fmtMoney(stats.monthRevenue)} sub={`${fmtMoney(stats.todayCollections)} collected today`} tone="blue" />
      </div>

      <div className="charts-grid">
        <div className="card chart-card span-2">
          <div className="card-head">
            <div>
              <h3>Bottle supply trend</h3>
              <p>Delivered bottles over the last 7 days</p>
            </div>
            <span className="chip"><Droplets size={14} /> {fmtNumber(supplyChart.reduce((a, b) => a + b.bottles, 0))} bottles</span>
          </div>
          {supplyChart.every((d) => !d.bottles) ? (
            <div className="chart-empty">
              <span className="chart-empty-icon"><Droplets size={22} /></span>
              <strong>No deliveries yet</strong>
              <p>Record your first delivery to see the 7-day bottle supply trend.</p>
              <Link to="/deliveries" className="btn btn-soft btn-sm">Record delivery</Link>
            </div>
          ) : (
          <div className="chart-body">
            <ResponsiveContainer width="100%" height={260}>
              <AreaChart data={supplyChart} margin={{ top: 10, right: 10, left: -18, bottom: 0 }}>
                <defs>
                  <linearGradient id="supplyFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#0B5FFF" stopOpacity={0.28} />
                    <stop offset="100%" stopColor="#0B5FFF" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="4 4" stroke="#E8EFF9" vertical={false} />
                <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: '#94A3B8', fontSize: 12 }} dy={8} />
                <YAxis tickLine={false} axisLine={false} tick={{ fill: '#94A3B8', fontSize: 12 }} />
                <Tooltip contentStyle={{ borderRadius: 12, border: '1px solid #E3EAF6', boxShadow: '0 8px 24px rgba(15,23,42,.08)' }} formatter={(v, n, p) => [`${v} bottles`, p.payload.label]} />
                <Area type="monotone" dataKey="bottles" stroke="#0B5FFF" strokeWidth={2.5} fill="url(#supplyFill)" dot={{ r: 3, fill: '#0B5FFF', strokeWidth: 2, stroke: '#fff' }} activeDot={{ r: 5 }} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          )}
        </div>

        <div className="card chart-card">
          <div className="card-head">
            <div>
              <h3>Payment methods</h3>
              <p>Collection split</p>
            </div>
          </div>
          {paidMethods.length === 0 ? (
            <EmptyState icon={Wallet} title="No payments yet" message="Collections will appear here." />
          ) : (
            <div className="pie-wrap">
              <ResponsiveContainer width="100%" height={190}>
                <PieChart>
                  <Pie data={paidMethods} dataKey="amount" nameKey="method" innerRadius={54} outerRadius={78} paddingAngle={4} stroke="none">
                    {paidMethods.map((m, i) => <Cell key={m.method} fill={METHOD_COLORS[i % METHOD_COLORS.length]} />)}
                  </Pie>
                  <Tooltip formatter={(v) => fmtMoney(v)} contentStyle={{ borderRadius: 12, border: '1px solid #E3EAF6' }} />
                </PieChart>
              </ResponsiveContainer>
              <div className="pie-legend">
                {paidMethods.map((m, i) => (
                  <div key={m.method}>
                    <span className="legend-dot" style={{ background: METHOD_COLORS[i % METHOD_COLORS.length] }} />
                    <span className="legend-name">{m.method}</span>
                    <strong>{fmtMoney(m.amount)}</strong>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="dashboard-row">
        <div className="card chart-card">
          <div className="card-head">
            <div>
              <h3>Revenue</h3>
              <p>Payments collected over 6 months</p>
            </div>
            <span className="chip subtle"><TrendingUp size={14} /> {fmtMoney(stats.totalReceived)} total</span>
          </div>
          {revenueChart.every((r) => !r.revenue) ? (
            <div className="chart-empty">
              <span className="chart-empty-icon green"><TrendingUp size={22} /></span>
              <strong>No collections yet</strong>
              <p>Payments you record will appear here as a monthly revenue trend.</p>
              <Link to="/payments" className="btn btn-soft btn-sm">Record payment</Link>
            </div>
          ) : (
          <div className="chart-body">
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={revenueChart} margin={{ top: 10, right: 4, left: -20, bottom: 0 }} barSize={26}>
                <CartesianGrid strokeDasharray="4 4" stroke="#E8EFF9" vertical={false} />
                <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: '#94A3B8', fontSize: 12 }} dy={8} />
                <YAxis tickLine={false} axisLine={false} tick={{ fill: '#94A3B8', fontSize: 12 }} tickFormatter={(v) => (v >= 1000 ? `${v / 1000}k` : v)} />
                <Tooltip formatter={(v) => [fmtMoney(v), 'Revenue']} contentStyle={{ borderRadius: 12, border: '1px solid #E3EAF6' }} cursor={{ fill: 'rgba(11,95,255,.04)' }} />
                <Bar dataKey="revenue" fill="#0B5FFF" radius={[7, 7, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          )}
        </div>

        <div className="card">
          <div className="card-head">
            <div>
              <h3>Top customers</h3>
              <p>By bottles supplied</p>
            </div>
            <Link to="/customers" className="link-btn">View all <ArrowUpRight size={14} /></Link>
          </div>
          <div className="top-list">
            {topCustomers.map((c, i) => (
              <div className="top-item" key={c.id}>
                <span className="rank">{String(i + 1).padStart(2, '0')}</span>
                <Avatar name={c.name} size="sm" />
                <div className="top-info">
                  <strong>{c.name}</strong>
                  <span>{c.code} · {c.area || 'No area'}</span>
                </div>
                <div className="top-meta">
                  <strong>{fmtNumber(c.bottles)}</strong>
                  <span>bottles</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-head">
          <div>
            <h3>Delivery agent performance</h3>
            <p>Bottles delivered by each agent in {data.currentMonthLabel}</p>
          </div>
          <Link to="/employees" className="link-btn">Manage agents <ArrowUpRight size={14} /></Link>
        </div>
        {topAgents.length === 0 ? (
          <EmptyState icon={UserRound} title="No agents yet" message="Add delivery agents to assign customers and deliveries." action={<Link className="btn btn-primary btn-sm" to="/employees">Add agent</Link>} />
        ) : (
          <div className="table-wrap">
            <table className="table table-compact">
              <thead><tr><th>Agent</th><th>Area</th><th>Deliveries</th><th>Bottles</th><th>Revenue</th></tr></thead>
              <tbody>
                {topAgents.map((a) => (
                  <tr key={a.id}>
                    <td>
                      <div className="cell-person">
                        <Avatar name={a.name} size="sm" />
                        <div><strong>{a.name}</strong><span>{a.status}</span></div>
                      </div>
                    </td>
                    <td className="muted">{a.area || 'No areas assigned'}</td>
                    <td>{fmtNumber(a.deliveries)}</td>
                    <td><strong>{fmtNumber(a.bottles)}</strong></td>
                    <td>{fmtMoney(a.revenue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="dashboard-row">
        <div className="card span-2">
          <div className="card-head">
            <div>
              <h3>Recent deliveries</h3>
              <p>Latest bottle supply activity</p>
            </div>
            <Link to="/deliveries" className="link-btn">All deliveries <ArrowUpRight size={14} /></Link>
          </div>
          {recentDeliveries.length === 0 ? (
            <EmptyState icon={Truck} title="No deliveries yet" message="Record your first delivery to see it here." action={<Link className="btn btn-primary btn-sm" to="/deliveries">Add delivery</Link>} />
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr><th>Customer</th><th>Date</th><th>Agent</th><th>Bottles</th><th>Empties</th><th>Status</th></tr>
                </thead>
                <tbody>
                  {recentDeliveries.map((d) => (
                    <tr key={d.id}>
                      <td>
                        <div className="cell-person">
                          <Avatar name={d.customer_name} size="sm" />
                          <div><strong>{d.customer_name}</strong><span>{d.customer_code}</span></div>
                        </div>
                      </td>
                      <td>{fmtDate(d.delivery_date)}</td>
                      <td className="muted">{d.employee_name || 'Unassigned'}</td>
                      <td><strong>{d.qty}</strong></td>
                      <td>{d.empties_returned}</td>
                      <td><Badge status={d.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="card quick-card">
          <div className="card-head"><div><h3>Quick actions</h3><p>Shortcuts for your daily work</p></div></div>
          <div className="quick-grid">
            <Link to="/customers" className="quick-item"><span className="quick-icon blue"><Users size={18} /></span><div><strong>Add customer</strong><span>New account</span></div></Link>
            <Link to="/deliveries" className="quick-item"><span className="quick-icon cyan"><Truck size={18} /></span><div><strong>New delivery</strong><span>Record bottles</span></div></Link>
            <Link to="/payments" className="quick-item"><span className="quick-icon green"><Wallet size={18} /></span><div><strong>Receive payment</strong><span>Update dues</span></div></Link>
            <Link to="/inventory" className="quick-item"><span className="quick-icon amber"><Package size={18} /></span><div><strong>Stock in</strong><span>Add bottles</span></div></Link>
            <Link to="/orders" className="quick-item"><span className="quick-icon indigo"><Clock size={18} /></span><div><strong>Pending orders</strong><span>{stats.pendingOrders} waiting</span></div></Link>
            <Link to="/whatsapp" className="quick-item"><span className="quick-icon teal"><MessageCircle size={18} /></span><div><strong>Send message</strong><span>WhatsApp</span></div></Link>
            <Link to="/employees" className="quick-item"><span className="quick-icon blue"><UserRound size={18} /></span><div><strong>Delivery agents</strong><span>{stats.activeEmployees} active</span></div></Link>
          </div>
        </div>
      </div>
    </div>
  );
}
