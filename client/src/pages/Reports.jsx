import { useEffect, useState } from 'react';
import {
  BarChart3, TrendingUp, Users, Droplets, Wallet, AlertTriangle, UserRound,
  Download, FileSpreadsheet, FileText, RefreshCw, CalendarDays
} from 'lucide-react';
import { api, download } from '../api';
import { useToast } from '../context/ToastContext';
import { Badge, EmptyState, Loader, Tabs } from '../components/ui';
import { fmtMoney, fmtNumber, fmtDate, monthLabel, today, daysAgo } from '../utils';

const TYPES = [
  { key: 'sales', label: 'Sales', icon: TrendingUp },
  { key: 'customers', label: 'Customers', icon: Users },
  { key: 'supply', label: 'Bottle Supply', icon: Droplets },
  { key: 'payments', label: 'Collections', icon: Wallet },
  { key: 'pending', label: 'Pending', icon: AlertTriangle },
  { key: 'employees', label: 'Agents', icon: UserRound }
];

const firstOfMonth = () => `${today().slice(0, 7)}-01`;

export default function Reports() {
  const toast = useToast();
  const [type, setType] = useState('sales');
  const [from, setFrom] = useState(daysAgo(29));
  const [to, setTo] = useState(today());
  const [group, setGroup] = useState('day');
  const [agent, setAgent] = useState('');
  const [agents, setAgents] = useState([]);
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState('');

  useEffect(() => {
    api('/employees').then(setAgents).catch(() => {});
  }, []);

  const load = () => {
    setLoading(true);
    const params = new URLSearchParams({ from, to });
    if (type === 'sales') params.set('group', group);
    if (agent) params.set('agent', agent);
    api(`/reports/${type}?${params.toString()}`)
      .then(setReport)
      .catch((e) => toast.error(e.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    const timer = setTimeout(load, 200);
    return () => clearTimeout(timer);
  }, [type, from, to, group, agent]);

  const changeType = (next) => {
    setType(next);
    if (next === 'customers' || next === 'pending') return;
    if (next === 'payments') {
      setFrom(firstOfMonth());
      setTo(today());
    } else {
      setFrom(daysAgo(29));
      setTo(today());
    }
  };

  const quickRange = (range) => {
    setTo(today());
    if (range === 'today') setFrom(today());
    else if (range === '7') setFrom(daysAgo(6));
    else if (range === '30') setFrom(daysAgo(29));
    else if (range === 'month') setFrom(firstOfMonth());
    else if (range === 'year') setFrom(`${today().slice(0, 4)}-01-01`);
  };

  const exportReport = async (format) => {
    setExporting(format);
    try {
      const params = new URLSearchParams({ format, from, to });
      if (type === 'sales') params.set('group', group);
      if (agent) params.set('agent', agent);
      await download(`/reports/${type}/export?${params.toString()}`, { fallbackName: `${type}-report.${format}` });
      toast.success(`Report exported as ${format.toUpperCase()}`);
    } catch (err) { toast.error(err.message); }
    finally { setExporting(''); }
  };

  const renderValue = (row, col) => {
    const value = row[col.key];
    if (value === null || value === undefined || value === '') return '—';
    if (col.key === 'status') return <Badge status={value} />;
    if (col.format === 'money') return fmtMoney(value);
    if (col.format === 'date') return fmtDate(value);
    if (col.format === 'month') return monthLabel(value);
    return String(value);
  };

  const displayRows = report?.rows?.slice(0, 250) || [];
  const hasRange = type !== 'customers' && type !== 'pending';

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h2 className="page-title">Reports & analytics</h2>
          <p className="page-sub">Generate business reports and export them to Excel or PDF.</p>
        </div>
        <div className="head-actions">
          <button className="btn btn-soft" onClick={() => exportReport('xlsx')} disabled={!!exporting || !report}>
            <FileSpreadsheet size={16} /> {exporting === 'xlsx' ? 'Exporting...' : 'Excel'}
          </button>
          <button className="btn btn-primary" onClick={() => exportReport('pdf')} disabled={!!exporting || !report}>
            <FileText size={16} /> {exporting === 'pdf' ? 'Exporting...' : 'PDF'}
          </button>
        </div>
      </div>

      <Tabs tabs={TYPES.map((t) => ({ ...t, key: t.key }))} value={type} onChange={changeType} />

      <div className="card report-controls">
        {hasRange ? (
          <>
            <div className="filter-item">
              <CalendarDays size={15} />
              <span className="filter-label">From</span>
              <input className="input input-sm" type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
              <span className="filter-label">To</span>
              <input className="input input-sm" type="date" value={to} min={from} max={today()} onChange={(e) => setTo(e.target.value)} />
            </div>
            {type === 'sales' && (
              <select className="select select-sm" value={group} onChange={(e) => setGroup(e.target.value)}>
                <option value="day">Group by day</option>
                <option value="week">Group by week</option>
                <option value="month">Group by month</option>
              </select>
            )}
            <div className="quick-ranges">
              <button onClick={() => quickRange('today')}>Today</button>
              <button onClick={() => quickRange('7')}>7 days</button>
              <button onClick={() => quickRange('30')}>30 days</button>
              <button onClick={() => quickRange('month')}>This month</button>
              <button onClick={() => quickRange('year')}>This year</button>
            </div>
            <button className="btn btn-ghost btn-sm" onClick={load}><RefreshCw size={15} /> Refresh</button>
          </>
        ) : (
          <div className="report-alltime"><BarChart3 size={15} /> All-time snapshot · generated live from your records</div>
        )}
        <select className="select select-sm" value={agent} onChange={(e) => setAgent(e.target.value)}>
          <option value="">All agents</option>
          {agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
      </div>

      {loading || !report ? <Loader label="Building report..." /> : (
        <>
          <div className="report-title-row">
            <div>
              <h3>{report.title}</h3>
              <p>{report.subtitle}</p>
            </div>
            <span className="chip subtle"><Download size={14} /> {fmtNumber(report.rows.length)} rows</span>
          </div>

          <div className="report-summary">
            {report.summary.map((s) => (
              <div className="report-summary-card" key={s.label}>
                <span>{s.label}</span>
                <strong>
                  {s.format === 'money' ? fmtMoney(s.value) : s.format === 'text' ? s.value : fmtNumber(s.value)}
                </strong>
              </div>
            ))}
          </div>

          <div className="card">
            {report.rows.length === 0 ? (
              <EmptyState icon={BarChart3} title="No data for this period" message="Try selecting a different date range." />
            ) : (
              <>
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>{report.columns.map((c) => <th key={c.key} className={c.align === 'right' ? 'text-right' : ''}>{c.label}</th>)}</tr>
                    </thead>
                    <tbody>
                      {displayRows.map((row, i) => (
                        <tr key={i}>
                          {report.columns.map((c) => (
                            <td key={c.key} className={c.align === 'right' ? 'text-right' : ''}>{renderValue(row, c)}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {report.rows.length > displayRows.length && (
                  <div className="table-footnote">Showing first {displayRows.length} of {report.rows.length} rows. Exports include all records.</div>
                )}
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}
