import { useEffect, useState } from 'react';
import { Plus, ShoppingBag, CheckCircle2, XCircle, Trash2, Truck, PackageCheck, Clock } from 'lucide-react';
import { api } from '../api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { Modal, ConfirmDialog, Badge, Avatar, EmptyState, Loader, Field, Tabs } from '../components/ui';
import { fmtMoney, fmtNumber, fmtDate, today } from '../utils';

export default function Orders() {
  const { admin } = useAuth();
  const toast = useToast();
  const [rows, setRows] = useState([]);
  const [counts, setCounts] = useState({});
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all');
  const [agentFilter, setAgentFilter] = useState('');
  const [customers, setCustomers] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [addOpen, setAddOpen] = useState(false);
  const [form, setForm] = useState({ customer_id: '', qty: '', note: '' });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [fulfill, setFulfill] = useState(null);
  const [fulfillForm, setFulfillForm] = useState({ employee_id: '', delivery_date: today() });
  const [fulfillBusy, setFulfillBusy] = useState(false);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [actionBusy, setActionBusy] = useState(false);

  const load = () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (filter !== 'all') params.set('status', filter);
    if (agentFilter) params.set('agent_id', agentFilter);
    const q = params.toString() ? `?${params.toString()}` : '';
    api(`/orders${q}`).then((d) => { setRows(d.rows); setCounts(d.counts); }).catch((e) => toast.error(e.message)).finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, [filter, agentFilter]);

  useEffect(() => {
    api('/customers').then(setCustomers).catch(() => {});
    api('/employees').then(setEmployees).catch(() => {});
  }, []);

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const addOrder = async (e) => {
    e.preventDefault();
    if (!form.customer_id || !form.qty) { setFormError('Select a customer and enter a quantity'); return; }
    setSaving(true);
    setFormError('');
    try {
      await api('/orders', { method: 'POST', body: { customer_id: Number(form.customer_id), qty: Number(form.qty), note: form.note } });
      toast.success('Order created');
      setAddOpen(false);
      setForm({ customer_id: '', qty: '', note: '' });
      load();
    } catch (err) { setFormError(err.message); }
    finally { setSaving(false); }
  };

  const changeStatus = async (order, status) => {
    setActionBusy(true);
    try {
      await api(`/orders/${order.id}`, { method: 'PUT', body: { status } });
      toast.success(`Order marked as ${status}`);
      setCancelTarget(null);
      load();
    } catch (err) { toast.error(err.message); }
    finally { setActionBusy(false); }
  };

  const fulfillOrder = async (e) => {
    e.preventDefault();
    setFulfillBusy(true);
    try {
      const res = await api(`/orders/${fulfill.id}/fulfill`, {
        method: 'POST',
        body: { employee_id: fulfillForm.employee_id ? Number(fulfillForm.employee_id) : null, delivery_date: fulfillForm.delivery_date }
      });
      toast.success(`Order fulfilled and delivery #${res.delivery_id} recorded`);
      setFulfill(null);
      load();
    } catch (err) { toast.error(err.message); }
    finally { setFulfillBusy(false); }
  };

  const deleteOrder = async () => {
    if (!deleteTarget) return;
    setActionBusy(true);
    try {
      await api(`/orders/${deleteTarget.id}`, { method: 'DELETE' });
      toast.success('Order deleted');
      setDeleteTarget(null);
      load();
    } catch (err) { toast.error(err.message); }
    finally { setActionBusy(false); }
  };

  const tabs = [
    { key: 'all', label: 'All orders' },
    { key: 'pending', label: 'Pending' },
    { key: 'processing', label: 'Processing' },
    { key: 'completed', label: 'Completed' },
    { key: 'cancelled', label: 'Cancelled' }
  ];
  const tabCounts = { all: Object.values(counts).reduce((a, b) => a + b, 0), ...counts };

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h2 className="page-title">Bottle orders</h2>
          <p className="page-sub">Review customer water requests and fulfil them as deliveries.</p>
        </div>
        <div className="head-actions">
          <button className="btn btn-primary" onClick={() => { setForm({ customer_id: '', qty: '', note: '' }); setFormError(''); setAddOpen(true); }}>
            <Plus size={16} /> New order
          </button>
        </div>
      </div>

      <Tabs tabs={tabs} value={filter} onChange={setFilter} counts={tabCounts} />

      <div className="card">
        <div className="toolbar">
          <div className="toolbar-left">
            <select className="select select-sm" value={agentFilter} onChange={(e) => setAgentFilter(e.target.value)}>
              <option value="">All agents</option>
              {employees.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
            </select>
          </div>
        </div>
        {loading ? <Loader label="Loading orders..." /> : rows.length === 0 ? (
          <EmptyState icon={ShoppingBag} title="No orders here" message={filter === 'all' ? 'New customer orders will appear here.' : `There are no ${filter} orders.`} />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Order</th><th>Customer</th><th>Agent</th><th>Bottles</th><th>Value</th><th>Note</th><th>Placed</th><th>Status</th><th className="th-actions">Actions</th></tr></thead>
              <tbody>
                {rows.map((o) => (
                  <tr key={o.id}>
                    <td><span className="receipt-no">#ORD-{String(o.id).padStart(4, '0')}</span></td>
                    <td>
                      <div className="cell-person">
                        <Avatar name={o.customer_name} size="sm" />
                        <div><strong>{o.customer_name}</strong><span>{o.customer_code} · {o.customer_area || '—'}</span></div>
                      </div>
                    </td>
                    <td className="muted">{o.agent_name || 'Unassigned'}</td>
                    <td><strong>{o.qty}</strong> bottles</td>
                    <td>{fmtMoney(o.qty * o.bottle_price)}</td>
                    <td className="muted order-note">{o.note || '—'}</td>
                    <td>{fmtDate(o.created_at?.slice(0, 10))}</td>
                    <td><Badge status={o.status} /></td>
                    <td>
                      <div className="row-actions">
                        {o.status === 'pending' && <button className="icon-btn success" title="Approve order" onClick={() => changeStatus(o, 'processing')} disabled={actionBusy}><CheckCircle2 size={16} /></button>}
                        {(o.status === 'pending' || o.status === 'processing') && (
                          <>
                            <button className="icon-btn success" title="Fulfil as delivery" onClick={() => { setFulfill(o); setFulfillForm({ employee_id: o.agent_id ? String(o.agent_id) : '', delivery_date: today() }); }}><PackageCheck size={16} /></button>
                            <button className="icon-btn danger" title="Cancel order" onClick={() => setCancelTarget(o)}><XCircle size={16} /></button>
                          </>
                        )}
                        {admin?.role === 'admin' && <button className="icon-btn danger" title="Delete order" onClick={() => setDeleteTarget(o)}><Trash2 size={16} /></button>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Create customer order"
        footer={(
          <>
            <button className="btn btn-ghost" onClick={() => setAddOpen(false)}>Cancel</button>
            <button className="btn btn-primary" onClick={addOrder} disabled={saving}>{saving ? 'Creating...' : 'Create order'}</button>
          </>
        )}
      >
        <form onSubmit={addOrder} className="form-grid">
          <Field label="Customer" required className="span-2">
            <select className="select" value={form.customer_id} onChange={set('customer_id')}>
              <option value="">Select a customer</option>
              {customers.map((c) => <option key={c.id} value={c.id}>{c.name} — {c.code}</option>)}
            </select>
          </Field>
          <Field label="Bottle quantity" required>
            <input className="input" type="number" min="1" value={form.qty} onChange={set('qty')} placeholder="e.g. 8" />
          </Field>
          <Field label="Notes">
            <input className="input" value={form.note} onChange={set('note')} placeholder="Delivery instructions (optional)" />
          </Field>
          {formError && <div className="form-error span-2">{formError}</div>}
        </form>
      </Modal>

      <Modal
        open={!!fulfill}
        onClose={() => !fulfillBusy && setFulfill(null)}
        title="Fulfil order as delivery"
        subtitle={fulfill ? `${fulfill.customer_name} — ${fulfill.qty} bottles` : ''}
        footer={(
          <>
            <button className="btn btn-ghost" onClick={() => setFulfill(null)} disabled={fulfillBusy}>Cancel</button>
            <button className="btn btn-primary" onClick={fulfillOrder} disabled={fulfillBusy}>{fulfillBusy ? 'Recording...' : 'Mark delivered'}</button>
          </>
        )}
      >
        <form onSubmit={fulfillOrder} className="form-grid">
          <div className="alert-banner info span-2">
            <span className="alert-icon"><Truck size={18} /></span>
            <div><strong>Stock & billing</strong><p>{fulfill?.qty} full bottles will be deducted from inventory and billed at {fmtMoney(fulfill?.bottle_price || 0)} per bottle.</p></div>
          </div>
          <Field label="Assign delivery agent">
            <select className="select" value={fulfillForm.employee_id} onChange={(e) => setFulfillForm((f) => ({ ...f, employee_id: e.target.value }))}>
              <option value="">Unassigned</option>
              {employees.filter((e) => e.status === 'active').map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
            </select>
          </Field>
          <Field label="Delivery date">
            <input className="input" type="date" value={fulfillForm.delivery_date} onChange={(e) => setFulfillForm((f) => ({ ...f, delivery_date: e.target.value }))} />
          </Field>
        </form>
      </Modal>

      <ConfirmDialog
        open={!!cancelTarget}
        onClose={() => setCancelTarget(null)}
        onConfirm={() => changeStatus(cancelTarget, 'cancelled')}
        title="Cancel this order?"
        message={cancelTarget ? `Order #${cancelTarget.id} for ${cancelTarget.customer_name} will be marked as cancelled.` : ''}
        confirmLabel="Cancel order"
        busy={actionBusy}
      />
      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={deleteOrder}
        title="Delete order?"
        message={deleteTarget ? `Order #${deleteTarget.id} for ${deleteTarget.customer_name} will be permanently removed.` : ''}
        confirmLabel="Delete order"
        busy={actionBusy}
      />
    </div>
  );
}
