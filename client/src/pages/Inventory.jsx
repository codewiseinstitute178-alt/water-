import { useEffect, useState } from 'react';
import {
  Package, Droplets, Truck, AlertTriangle, Boxes, ArrowDownToLine, ArrowUpFromLine,
  PackageOpen, RefreshCw, Warehouse
} from 'lucide-react';
import { api } from '../api';
import { useToast } from '../context/ToastContext';
import { StatCard, Badge, Loader, EmptyState, Field } from '../components/ui';
import { fmtNumber, fmtDateTime, titleCase } from '../utils';

export default function Inventory() {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [stockForm, setStockForm] = useState({ qty: '', note: '' });
  const [damageForm, setDamageForm] = useState({ qty: '', source: 'full', note: '' });
  const [busy, setBusy] = useState(false);

  const load = () => {
    setLoading(true);
    api('/inventory').then(setData).catch((e) => toast.error(e.message)).finally(() => setLoading(false));
  };
  useEffect(() => { load(); }, []);

  const receiveStock = async (e) => {
    e.preventDefault();
    if (!stockForm.qty || Number(stockForm.qty) <= 0) { toast.error('Enter a valid quantity'); return; }
    setBusy(true);
    try {
      await api('/inventory/stock-in', { method: 'POST', body: { qty: Number(stockForm.qty), note: stockForm.note } });
      toast.success(`${stockForm.qty} full bottles added to inventory`);
      setStockForm({ qty: '', note: '' });
      load();
    } catch (err) { toast.error(err.message); }
    finally { setBusy(false); }
  };

  const recordDamage = async (e) => {
    e.preventDefault();
    if (!damageForm.qty || Number(damageForm.qty) <= 0) { toast.error('Enter a valid quantity'); return; }
    setBusy(true);
    try {
      await api('/inventory/damage', { method: 'POST', body: { qty: Number(damageForm.qty), source: damageForm.source, note: damageForm.note } });
      toast.success('Damaged bottles recorded');
      setDamageForm({ qty: '', source: 'full', note: '' });
      load();
    } catch (err) { toast.error(err.message); }
    finally { setBusy(false); }
  };

  if (loading || !data) return <div className="page"><Loader label="Loading inventory..." /></div>;

  const segments = [
    { key: 'full', label: 'Full bottles', value: data.full, color: '#0B5FFF' },
    { key: 'withCustomers', label: 'With customers', value: data.withCustomers, color: '#06B6D4' },
    { key: 'empty', label: 'Empty bottles', value: data.empty, color: '#22C55E' },
    { key: 'damaged', label: 'Damaged', value: data.damaged, color: '#F59E0B' }
  ];
  const totalForBar = segments.reduce((a, s) => a + s.value, 0) || 1;

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h2 className="page-title">Inventory management</h2>
          <p className="page-sub">Monitor bottle stock, returns and damages across your business.</p>
        </div>
        <div className="head-actions">
          <button className="btn btn-ghost" onClick={load}><RefreshCw size={16} /> Refresh</button>
        </div>
      </div>

      {data.lowStock && (
        <div className="alert-banner warning">
          <span className="alert-icon"><AlertTriangle size={18} /></span>
          <div><strong>Low stock alert</strong><p>Full bottle inventory is at or below the threshold of {fmtNumber(data.threshold)} bottles.</p></div>
        </div>
      )}

      <div className="stats-grid stats-grid-4">
        <StatCard icon={Boxes} label="Total bottles" value={fmtNumber(data.total)} sub="Full circulation" tone="navy" />
        <StatCard icon={Package} label="Full bottles" value={fmtNumber(data.full)} sub="Ready to deliver" tone="blue" />
        <StatCard icon={PackageOpen} label="Empty bottles" value={fmtNumber(data.empty)} sub="In warehouse" tone="green" />
        <StatCard icon={Truck} label="With customers" value={fmtNumber(data.withCustomers)} sub="Empty bottles out" tone="cyan" />
        <StatCard icon={AlertTriangle} label="Damaged bottles" value={fmtNumber(data.damaged)} sub="Unusable stock" tone="amber" />
        <StatCard icon={ArrowDownToLine} label="Stock received" value={fmtNumber(data.received)} sub="All time" tone="indigo" />
        <StatCard icon={ArrowUpFromLine} label="Stock supplied" value={fmtNumber(data.supplied)} sub="Delivered to customers" tone="blue" />
        <StatCard icon={Warehouse} label="Remaining inventory" value={fmtNumber(data.full + data.empty)} sub="Full + empty in warehouse" tone="teal" />
      </div>

      <div className="card circulation-card">
        <div className="card-head">
          <div><h3>Bottle circulation</h3><p>Where your bottles are right now</p></div>
          <span className="chip"><Droplets size={14} /> {fmtNumber(data.total)} bottles total</span>
        </div>
        <div className="circulation-bar">
          {segments.map((s) => (
            <div key={s.key} className="circulation-seg" style={{ width: `${(s.value / totalForBar) * 100}%`, background: s.color }} title={`${s.label}: ${s.value}`} />
          ))}
        </div>
        <div className="circulation-legend">
          {segments.map((s) => (
            <div key={s.key}>
              <span className="legend-dot" style={{ background: s.color }} />
              <span>{s.label}</span>
              <strong>{fmtNumber(s.value)}</strong>
              <small>{Math.round((s.value / totalForBar) * 100)}%</small>
            </div>
          ))}
        </div>
      </div>

      <div className="split-grid">
        <div className="card">
          <div className="card-head">
            <div><h3>Receive stock</h3><p>Add new full bottles to warehouse</p></div>
            <span className="card-icon tone-blue"><ArrowDownToLine size={18} /></span>
          </div>
          <form className="inline-form" onSubmit={receiveStock}>
            <Field label="Quantity received" required>
              <input className="input" type="number" min="1" value={stockForm.qty} onChange={(e) => setStockForm((f) => ({ ...f, qty: e.target.value }))} placeholder="e.g. 200" />
            </Field>
            <Field label="Note">
              <input className="input" value={stockForm.note} onChange={(e) => setStockForm((f) => ({ ...f, note: e.target.value }))} placeholder="Supplier / invoice reference" />
            </Field>
            <button className="btn btn-primary" disabled={busy}><ArrowDownToLine size={16} /> Add stock</button>
          </form>
        </div>

        <div className="card">
          <div className="card-head">
            <div><h3>Record damaged bottles</h3><p>Move unusable bottles out of circulation</p></div>
            <span className="card-icon tone-amber"><AlertTriangle size={18} /></span>
          </div>
          <form className="inline-form" onSubmit={recordDamage}>
            <div className="form-grid inline-two">
              <Field label="Quantity" required>
                <input className="input" type="number" min="1" value={damageForm.qty} onChange={(e) => setDamageForm((f) => ({ ...f, qty: e.target.value }))} placeholder="e.g. 3" />
              </Field>
              <Field label="Source">
                <select className="select" value={damageForm.source} onChange={(e) => setDamageForm((f) => ({ ...f, source: e.target.value }))}>
                  <option value="full">Full bottles</option>
                  <option value="empty">Empty bottles</option>
                </select>
              </Field>
            </div>
            <Field label="Note">
              <input className="input" value={damageForm.note} onChange={(e) => setDamageForm((f) => ({ ...f, note: e.target.value }))} placeholder="Reason for damage" />
            </Field>
            <button className="btn btn-danger" disabled={busy}><AlertTriangle size={16} /> Record damage</button>
          </form>
        </div>
      </div>

      <div className="card">
        <div className="card-head">
          <div><h3>Inventory movement history</h3><p>Stock received, damage and adjustments</p></div>
        </div>
        {data.moves.length === 0 ? (
          <EmptyState icon={Package} title="No movements yet" message="Stock changes will be recorded here." />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Date & time</th><th>Type</th><th>Quantity</th><th>Field</th><th>Note</th><th>Recorded by</th></tr></thead>
              <tbody>
                {data.moves.map((m) => (
                  <tr key={m.id}>
                    <td className="muted">{fmtDateTime(m.created_at)}</td>
                    <td><Badge status={m.type === 'stock_in' ? 'delivered' : m.type === 'damage' ? 'cancelled' : 'processing'} label={titleCase(m.type)} /></td>
                    <td><strong>{m.type === 'damage' ? '−' : '+'}{m.qty}</strong></td>
                    <td className="muted">{titleCase(m.field?.replace('_bottles', '') || '—')}</td>
                    <td>{m.note || '—'}</td>
                    <td className="muted">{m.admin_name || 'System'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
