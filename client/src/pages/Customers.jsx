import { useEffect, useState } from 'react';
import {
  Plus, Users, Eye, Pencil, Trash2, Phone, MapPin, CalendarDays, Droplets,
  Wallet, ArrowRight, UserRound, KeyRound, AlertTriangle
} from 'lucide-react';
import { api } from '../api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import {
  Modal, ConfirmDialog, Badge, Avatar, SearchInput, EmptyState, Loader, Field
} from '../components/ui';
import { fmtMoney, fmtNumber, fmtDate, today, titleCase, isValidMobile } from '../utils';

const emptyForm = () => ({
  name: '', mobile: '', whatsapp: '', address: '', area: '',
  bottle_price: 180, bottles_required: 4, status: 'active', agent_id: '',
  joined_at: today(), portal_password: '', notes: ''
});

export default function Customers() {
  const { admin } = useAuth();
  const toast = useToast();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [agentFilter, setAgentFilter] = useState('');
  const [agents, setAgents] = useState([]);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(emptyForm());
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [viewId, setViewId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [deleting, setDeleting] = useState(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const load = () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (search) params.set('search', search);
    if (status) params.set('status', status);
    if (agentFilter) params.set('agent_id', agentFilter);
    api(`/customers?${params.toString()}`)
      .then(setRows)
      .catch((e) => toast.error(e.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    const timer = setTimeout(load, 280);
    return () => clearTimeout(timer);
  }, [search, status, agentFilter]);

  useEffect(() => {
    api('/employees').then(setAgents).catch(() => {});
  }, []);

  const openAdd = () => {
    setEditing(null);
    setForm(emptyForm());
    setFormError('');
    setFormOpen(true);
  };

  const openEdit = (c) => {
    setEditing(c);
    setForm({
      name: c.name, mobile: c.mobile, whatsapp: c.whatsapp || '', address: c.address || '',
      area: c.area || '', bottle_price: c.bottle_price, bottles_required: c.bottles_required,
      status: c.status, agent_id: c.agent_id ? String(c.agent_id) : '',
      joined_at: c.joined_at, portal_password: '', notes: c.notes || ''
    });
    setFormError('');
    setFormOpen(true);
  };

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const save = async (e) => {
    e.preventDefault();
    setFormError('');
    if (!form.name.trim() || !form.mobile.trim()) {
      setFormError('Full name and mobile number are required');
      return;
    }
    if ((!editing || form.mobile !== editing.mobile) && !isValidMobile(form.mobile)) {
      setFormError('Enter a valid 11-digit mobile number (e.g. 03001234567)');
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        await api(`/customers/${editing.id}`, { method: 'PUT', body: form });
        toast.success('Customer updated successfully');
      } else {
        await api('/customers', { method: 'POST', body: form });
        toast.success('Customer added successfully');
      }
      setFormOpen(false);
      load();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const openView = async (id) => {
    setViewId(id);
    setDetail(null);
    setDetailLoading(true);
    try {
      setDetail(await api(`/customers/${id}`));
    } catch (err) {
      toast.error(err.message);
      setViewId(null);
    } finally {
      setDetailLoading(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    setDeleteBusy(true);
    try {
      await api(`/customers/${deleting.id}`, { method: 'DELETE' });
      toast.success('Customer deleted');
      setDeleting(null);
      load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setDeleteBusy(false);
    }
  };

  const sendReminder = async (customer) => {
    try {
      const res = await api('/whatsapp/send', { method: 'POST', body: { customer_id: customer.id, template: 'payment_reminder' } });
      toast.success(res.status === 'sent' ? 'WhatsApp reminder sent' : `Reminder simulated (${res.status})`);
    } catch (err) { toast.error(err.message); }
  };

  const activeCount = rows.filter((r) => r.status === 'active').length;
  const pendingTotal = rows.reduce((sum, r) => sum + (r.pending_balance || 0), 0);

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h2 className="page-title">Customer management</h2>
          <p className="page-sub">Add, edit and manage every water supply account.</p>
        </div>
        <div className="head-actions">
          <button className="btn btn-primary" onClick={openAdd}><Plus size={16} /> Add customer</button>
        </div>
      </div>

      <div className="mini-summary">
        <div className="mini-stat"><span>Shown</span><strong>{fmtNumber(rows.length)}</strong><small>customers</small></div>
        <div className="mini-stat"><span>Active</span><strong>{fmtNumber(activeCount)}</strong><small>accounts</small></div>
        <div className="mini-stat"><span>Pending balance</span><strong>{fmtMoney(pendingTotal)}</strong><small>in view</small></div>
        <div className="mini-stat"><span>Avg. bottle price</span><strong>{fmtMoney(rows.length ? Math.round(rows.reduce((a, r) => a + r.bottle_price, 0) / rows.length) : 0)}</strong><small>per bottle</small></div>
      </div>

      <div className="card">
        <div className="toolbar">
          <div className="toolbar-left">
            <SearchInput value={search} onChange={setSearch} placeholder="Search by name, mobile, ID or area" onSubmit={load} />
          </div>
          <div className="toolbar-right">
            <select className="select select-sm" value={agentFilter} onChange={(e) => setAgentFilter(e.target.value)}>
              <option value="">All agents</option>
              {agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
            <select className="select select-sm" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">All statuses</option>
              <option value="active">Active</option>
              <option value="pending">Pending approval</option>
              <option value="inactive">Inactive</option>
            </select>
          </div>
        </div>

        {loading ? <Loader label="Loading customers..." /> : rows.length === 0 ? (
          <EmptyState
            icon={Users}
            title="No customers found"
            message={search || status ? 'Try adjusting your search or filters.' : 'Add your first customer to get started.'}
            action={<button className="btn btn-primary btn-sm" onClick={openAdd}><Plus size={15} /> Add customer</button>}
          />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Customer</th><th>Contact</th><th>Area</th><th>Agent</th><th>Plan</th><th>Supply</th><th>Pending</th><th>Status</th><th className="th-actions">Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <div className="cell-person">
                        <Avatar name={c.name} size="sm" />
                        <div><strong>{c.name}</strong><span>{c.code}</span></div>
                      </div>
                    </td>
                    <td>
                      <div className="cell-stack">
                        <span>{c.mobile}</span>
                        {c.whatsapp && c.whatsapp !== c.mobile && <span className="muted small">WA: {c.whatsapp}</span>}
                      </div>
                    </td>
                    <td><span className="area-tag">{c.area || '—'}</span></td>
                    <td className="muted">{c.agent_name || 'Unassigned'}</td>
                    <td>
                      <div className="cell-stack">
                        <span>{fmtMoney(c.bottle_price)}/bottle</span>
                        <span className="muted small">{c.bottles_required} bottles / visit</span>
                      </div>
                    </td>
                    <td>
                      <div className="cell-stack">
                        <strong>{fmtNumber(c.bottles_supplied)} bottles</strong>
                        <span className="muted small">{c.empties_held} empties with customer</span>
                      </div>
                    </td>
                    <td>
                      {c.pending_balance > 0
                        ? <span className="money-danger">{fmtMoney(c.pending_balance)}</span>
                        : <span className="money-ok">Clear</span>}
                    </td>
                    <td><Badge status={c.status} /></td>
                    <td>
                      <div className="row-actions">
                        <button className="icon-btn" title="View customer" onClick={() => openView(c.id)}><Eye size={16} /></button>
                        <button className="icon-btn" title="Edit customer" onClick={() => openEdit(c)}><Pencil size={16} /></button>
                        {admin?.role === 'admin' && <button className="icon-btn danger" title="Delete customer" onClick={() => setDeleting(c)}><Trash2 size={16} /></button>}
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
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Edit customer' : 'Add new customer'}
        subtitle={editing ? editing.code : 'Create a customer account and portal access'}
        wide
        footer={(
          <>
            <button className="btn btn-ghost" onClick={() => setFormOpen(false)}>Cancel</button>
            <button className="btn btn-primary" onClick={save} disabled={saving}>{saving ? 'Saving...' : editing ? 'Save changes' : 'Add customer'}</button>
          </>
        )}
      >
        <form onSubmit={save} className="form-grid">
          <Field label="Full name" required>
            <input className="input" value={form.name} onChange={set('name')} placeholder="e.g. Ahmed Raza" />
          </Field>
          <Field label="Mobile number" required>
            <input className="input" value={form.mobile} onChange={set('mobile')} placeholder="03XX XXXXXXX" />
          </Field>
          <Field label="WhatsApp number" hint="Used for WhatsApp messages">
            <input className="input" value={form.whatsapp} onChange={set('whatsapp')} placeholder="03XX XXXXXXX" />
          </Field>
          <Field label="Area / location">
            <input className="input" value={form.area} onChange={set('area')} placeholder="e.g. Gulberg III" />
          </Field>
          <Field label="Assigned delivery agent" hint="Agent responsible for this customer">
            <select className="select" value={form.agent_id} onChange={set('agent_id')}>
              <option value="">Unassigned</option>
              {agents.map((a) => <option key={a.id} value={a.id}>{a.name}{a.status !== 'active' ? ' (inactive)' : ''}</option>)}
            </select>
          </Field>
          <Field label="Home address" className="span-2">
            <input className="input" value={form.address} onChange={set('address')} placeholder="House, street, city" />
          </Field>
          <Field label="Bottle price (Rs)" required>
            <input className="input" type="number" min="1" step="1" value={form.bottle_price} onChange={set('bottle_price')} />
          </Field>
          <Field label="Bottles required per visit">
            <input className="input" type="number" min="1" step="1" value={form.bottles_required} onChange={set('bottles_required')} />
          </Field>
          <Field label="Registration date">
            <input className="input" type="date" value={form.joined_at} onChange={set('joined_at')} />
          </Field>
          <Field label="Account status">
            <select className="select" value={form.status} onChange={set('status')}>
              <option value="active">Active</option>
              <option value="pending">Pending approval</option>
              <option value="inactive">Inactive</option>
            </select>
          </Field>
          <Field
            label={editing ? 'Reset portal password' : 'Portal password'}
            hint={editing ? 'Leave blank to keep the current password' : 'Leave blank to use the default: customer123'}
            className="span-2"
          >
            <input className="input" type="text" value={form.portal_password} onChange={set('portal_password')} placeholder={editing ? 'New password (optional)' : 'Minimum 6 characters'} />
          </Field>
          <Field label="Notes" className="span-2">
            <textarea className="textarea" rows="2" value={form.notes} onChange={set('notes')} placeholder="Delivery preferences or special instructions" />
          </Field>
          {formError && <div className="form-error span-2">{formError}</div>}
        </form>
      </Modal>

      <Modal
        open={viewId !== null}
        onClose={() => { setViewId(null); setDetail(null); }}
        title={detail?.customer?.name || 'Customer details'}
        subtitle={detail?.customer?.code}
        wide
        footer={(
          <>
            <button className="btn btn-ghost" onClick={() => { setViewId(null); setDetail(null); }}>Close</button>
            {detail && <button className="btn btn-soft" onClick={() => { openEdit(detail.customer); setViewId(null); }}><Pencil size={15} /> Edit customer</button>}
            {detail && <button className="btn btn-primary" onClick={() => sendReminder(detail.customer)}><Phone size={15} /> WhatsApp reminder</button>}
          </>
        )}
      >
        {detailLoading || !detail ? <Loader label="Loading customer profile..." /> : (
          <div className="customer-detail">
            <div className="detail-hero">
              <Avatar name={detail.customer.name} size="lg" />
              <div className="detail-id">
                <div className="detail-name-row">
                  <h3>{detail.customer.name}</h3>
                  <Badge status={detail.customer.status} />
                </div>
                <p><span>{detail.customer.code}</span> · {detail.customer.area || 'No area'}</p>
                <div className="detail-contact">
                  <span><Phone size={14} /> {detail.customer.mobile}</span>
                  <span><MapPin size={14} /> {detail.customer.address || 'No address'}</span>
                  <span><UserRound size={14} /> Agent: {detail.customer.agent_name || 'Unassigned'}</span>
                  <span><CalendarDays size={14} /> Joined {fmtDate(detail.customer.joined_at)}</span>
                  <span><KeyRound size={14} /> Portal access enabled</span>
                </div>
              </div>
            </div>

            <div className="detail-stats">
              <div><span><Droplets size={15} /> Bottles supplied</span><strong>{fmtNumber(detail.stats.bottlesSupplied)}</strong></div>
              <div><span><ArrowRight size={15} /> Empties held</span><strong>{fmtNumber(detail.stats.emptiesHeld)}</strong></div>
              <div><span><Wallet size={15} /> Total paid</span><strong>{fmtMoney(detail.stats.paid)}</strong></div>
              <div className={detail.stats.balance > 0 ? 'danger' : ''}><span><AlertTriangle size={15} /> Pending balance</span><strong>{fmtMoney(detail.stats.balance)}</strong></div>
            </div>

            <div className="detail-grid">
              <div>
                <div className="section-head"><h4>Recent deliveries</h4><span>{detail.deliveries.length} shown</span></div>
                <div className="table-wrap">
                  <table className="table table-compact">
                    <thead><tr><th>Date</th><th>Qty</th><th>Empties</th><th>Agent</th><th>Status</th></tr></thead>
                    <tbody>
                      {detail.deliveries.slice(0, 6).map((d) => (
                        <tr key={d.id}><td>{fmtDate(d.delivery_date)}</td><td>{d.qty}</td><td>{d.empties_returned}</td><td className="muted">{d.employee_name || '—'}</td><td><Badge status={d.status} /></td></tr>
                      ))}
                      {detail.deliveries.length === 0 && <tr><td colSpan="5" className="table-empty">No deliveries yet</td></tr>}
                    </tbody>
                  </table>
                </div>
              </div>
              <div>
                <div className="section-head"><h4>Monthly bills</h4><span>Last 6 months</span></div>
                <div className="table-wrap">
                  <table className="table table-compact">
                    <thead><tr><th>Month</th><th>Due</th><th>Paid</th><th>Balance</th></tr></thead>
                    <tbody>
                      {[...detail.months].reverse().map((m) => (
                        <tr key={m.month}>
                          <td>{m.label.replace(/\s\d{4}$/, '')}</td>
                          <td>{fmtMoney(m.due)}</td>
                          <td>{fmtMoney(m.paid)}</td>
                          <td className={m.balance > 0 ? 'money-danger' : 'money-ok'}>{fmtMoney(m.balance)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            <div className="section-wrap">
              <div className="section-head"><h4>Recent payments</h4><span>Latest transactions</span></div>
              <div className="table-wrap">
                <table className="table table-compact">
                  <thead><tr><th>Receipt</th><th>Date</th><th>Period</th><th>Agent</th><th>Method</th><th>Amount</th><th>Status</th></tr></thead>
                  <tbody>
                    {detail.payments.slice(0, 5).map((p) => (
                      <tr key={p.id}>
                        <td>{p.receipt_no}</td><td>{fmtDate(p.payment_date)}</td><td>{p.period}</td>
                        <td className="muted">{p.agent_name || '—'}</td>
                        <td>{p.method}</td><td><strong>{fmtMoney(p.amount)}</strong></td><td><Badge status={p.status} /></td>
                      </tr>
                    ))}
                    {detail.payments.length === 0 && <tr><td colSpan="7" className="table-empty">No payments recorded</td></tr>}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        onConfirm={confirmDelete}
        title="Delete customer?"
        message={deleting ? `This will permanently delete ${deleting.name} along with their deliveries, payments and orders. This action cannot be undone.` : ''}
        confirmLabel="Delete customer"
        busy={deleteBusy}
      />
    </div>
  );
}
