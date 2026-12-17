import { useEffect, useState } from 'react';
import { Plus, Truck, Pencil, Trash2, CalendarDays, AlertTriangle, Droplets, Clock, CheckCircle2 } from 'lucide-react';
import { api } from '../api';
import { useToast } from '../context/ToastContext';
import {
  Modal, ConfirmDialog, Badge, Avatar, EmptyState, Loader, Field, Pagination
} from '../components/ui';
import { fmtMoney, fmtNumber, fmtDate, today } from '../utils';

const emptyForm = () => ({
  customer_id: '', employee_id: '', qty: '', unit_price: '',
  delivery_date: today(), empties_returned: 0, status: 'delivered', notes: ''
});

export default function Deliveries() {
  const toast = useToast();
  const [rows, setRows] = useState([]);
  const [summary, setSummary] = useState(null);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState({ date: '', customer_id: '', employee_id: '', status: '' });
  const [customers, setCustomers] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(emptyForm());
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [deleting, setDeleting] = useState(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [approveBusy, setApproveBusy] = useState(null);

  const load = () => {
    setLoading(true);
    const params = new URLSearchParams({ page: String(page), limit: '20' });
    Object.entries(filters).forEach(([key, value]) => { if (value) params.set(key, value); });
    api(`/deliveries?${params.toString()}`)
      .then((d) => { setRows(d.rows); setPages(d.pages); setSummary(d.summary); })
      .catch((e) => toast.error(e.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, [page, filters]);

  useEffect(() => {
    api('/customers').then(setCustomers).catch(() => {});
    api('/employees').then(setEmployees).catch(() => {});
  }, []);

  const setFilter = (key) => (e) => { setPage(1); setFilters((f) => ({ ...f, [key]: e.target.value })); };

  const openAdd = () => {
    setEditing(null);
    setForm(emptyForm());
    setFormError('');
    setFormOpen(true);
  };

  const openEdit = (d) => {
    setEditing(d);
    setForm({
      customer_id: String(d.customer_id), employee_id: d.employee_id ? String(d.employee_id) : '',
      qty: d.qty, unit_price: d.unit_price, delivery_date: d.delivery_date,
      empties_returned: d.empties_returned, status: d.status, notes: d.notes || ''
    });
    setFormError('');
    setFormOpen(true);
  };

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const onCustomerChange = (e) => {
    const id = e.target.value;
    const customer = customers.find((c) => String(c.id) === id);
    setForm((f) => ({ ...f, customer_id: id, unit_price: customer ? customer.bottle_price : f.unit_price }));
  };

  const save = async (e) => {
    e.preventDefault();
    setFormError('');
    if (!form.customer_id) { setFormError('Please select a customer'); return; }
    if (!form.qty || Number(form.qty) <= 0) { setFormError('Enter a valid bottle quantity'); return; }
    setSaving(true);
    try {
      const body = {
        ...form,
        customer_id: Number(form.customer_id),
        employee_id: form.employee_id ? Number(form.employee_id) : null,
        qty: Number(form.qty),
        unit_price: Number(form.unit_price),
        empties_returned: Number(form.empties_returned || 0)
      };
      if (editing) {
        await api(`/deliveries/${editing.id}`, { method: 'PUT', body });
        toast.success('Delivery updated and inventory adjusted');
      } else {
        await api('/deliveries', { method: 'POST', body });
        toast.success('Delivery recorded successfully');
      }
      setFormOpen(false);
      load();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const approveDelivery = async (d) => {
    setApproveBusy(d.id);
    try {
      await api(`/deliveries/${d.id}`, { method: 'PUT', body: { status: 'delivered' } });
      toast.success('Delivery approved and marked delivered');
      load();
    } catch (err) { toast.error(err.message); }
    finally { setApproveBusy(null); }
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    setDeleteBusy(true);
    try {
      await api(`/deliveries/${deleting.id}`, { method: 'DELETE' });
      toast.success('Delivery deleted, inventory restored');
      setDeleting(null);
      load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setDeleteBusy(false);
    }
  };

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h2 className="page-title">Delivery management</h2>
          <p className="page-sub">Track every bottle delivered and returned, per customer.</p>
        </div>
        <div className="head-actions">
          <button className="btn btn-primary" onClick={openAdd}><Plus size={16} /> Add daily delivery</button>
        </div>
      </div>

      {summary && (
        <div className="mini-summary">
          <div className="mini-stat"><span><Droplets size={13} /> Today's bottles</span><strong>{fmtNumber(summary.today.bottles)}</strong><small>{summary.today.count} deliveries</small></div>
          <div className="mini-stat"><span><CalendarDays size={13} /> This month</span><strong>{fmtNumber(summary.month.bottles)}</strong><small>{summary.month.count} deliveries</small></div>
          <div className="mini-stat"><span><Clock size={13} /> Pending deliveries</span><strong>{fmtNumber(summary.pending)}</strong><small>awaiting completion</small></div>
        </div>
      )}

      <div className="card">
        <div className="toolbar toolbar-wrap">
          <div className="toolbar-left toolbar-wrap">
            <div className="filter-item">
              <CalendarDays size={15} />
              <input className="input input-sm" type="date" value={filters.date} onChange={setFilter('date')} />
              {filters.date && <button className="text-btn" onClick={() => { setPage(1); setFilters((f) => ({ ...f, date: '' })); }}>Clear</button>}
            </div>
            <select className="select select-sm" value={filters.customer_id} onChange={setFilter('customer_id')}>
              <option value="">All customers</option>
              {customers.map((c) => <option key={c.id} value={c.id}>{c.name} — {c.area || c.code}</option>)}
            </select>
            <select className="select select-sm" value={filters.employee_id} onChange={setFilter('employee_id')}>
              <option value="">All agents</option>
              {employees.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
            </select>
            <select className="select select-sm" value={filters.status} onChange={setFilter('status')}>
              <option value="">All statuses</option>
              <option value="delivered">Delivered</option>
              <option value="pending">Pending</option>
            </select>
          </div>
        </div>

        {loading ? <Loader label="Loading deliveries..." /> : rows.length === 0 ? (
          <EmptyState icon={Truck} title="No deliveries found" message="Record a new delivery or adjust your filters." action={<button className="btn btn-primary btn-sm" onClick={openAdd}><Plus size={15} /> Add delivery</button>} />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><th>Date</th><th>Customer</th><th>Agent</th><th>Bottles</th><th>Rate</th><th>Amount</th><th>Empties returned</th><th>Status</th><th className="th-actions">Actions</th></tr>
              </thead>
              <tbody>
                {rows.map((d) => (
                  <tr key={d.id}>
                    <td><span className="date-cell">{fmtDate(d.delivery_date)}</span></td>
                    <td>
                      <div className="cell-person">
                        <Avatar name={d.customer_name} size="sm" />
                        <div><strong>{d.customer_name}</strong><span>{d.customer_code} · {d.customer_area || '—'}</span></div>
                      </div>
                    </td>
                    <td className="muted">{d.employee_name || 'Unassigned'}</td>
                    <td><strong>{d.qty}</strong></td>
                    <td>{fmtMoney(d.unit_price)}</td>
                    <td><strong>{fmtMoney(d.qty * d.unit_price)}</strong></td>
                    <td>{d.empties_returned}</td>
                    <td><Badge status={d.status} /></td>
                    <td>
                      <div className="row-actions">
                        {d.status === 'pending' && <button className="icon-btn success" title="Approve delivery" onClick={() => approveDelivery(d)} disabled={approveBusy === d.id}><CheckCircle2 size={16} /></button>}
                        <button className="icon-btn" title="Edit delivery" onClick={() => openEdit(d)}><Pencil size={16} /></button>
                        <button className="icon-btn danger" title="Delete delivery" onClick={() => setDeleting(d)}><Trash2 size={16} /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination page={page} pages={pages} onChange={setPage} />
      </div>

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Edit delivery' : 'Add daily delivery'}
        subtitle={editing ? `Delivery #${editing.id}` : 'Record bottles supplied and empty bottles returned'}
        footer={(
          <>
            <button className="btn btn-ghost" onClick={() => setFormOpen(false)}>Cancel</button>
            <button className="btn btn-primary" onClick={save} disabled={saving}>{saving ? 'Saving...' : editing ? 'Save changes' : 'Record delivery'}</button>
          </>
        )}
      >
        <form onSubmit={save} className="form-grid">
          <Field label="Customer" required className="span-2">
            <select className="select" value={form.customer_id} onChange={onCustomerChange}>
              <option value="">Select a customer</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id} disabled={c.status !== 'active'}>{c.name} — {c.area || c.code}{c.status !== 'active' ? ' (inactive)' : ''}</option>
              ))}
            </select>
          </Field>
          <Field label="Bottle quantity" required>
            <input className="input" type="number" min="1" value={form.qty} onChange={set('qty')} placeholder="e.g. 8" />
          </Field>
          <Field label="Unit price (Rs)" hint="Defaults to the customer's bottle price">
            <input className="input" type="number" min="1" value={form.unit_price} onChange={set('unit_price')} />
          </Field>
          <Field label="Delivery date" required>
            <input className="input" type="date" value={form.delivery_date} onChange={set('delivery_date')} />
          </Field>
          <Field label="Empty bottles returned">
            <input className="input" type="number" min="0" value={form.empties_returned} onChange={set('empties_returned')} />
          </Field>
          <Field label="Delivery agent">
            <select className="select" value={form.employee_id} onChange={set('employee_id')}>
              <option value="">Unassigned</option>
              {employees.filter((e) => e.status === 'active' || String(e.id) === form.employee_id).map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
            </select>
          </Field>
          <Field label="Delivery status">
            <select className="select" value={form.status} onChange={set('status')}>
              <option value="delivered">Delivered</option>
              <option value="pending">Pending</option>
            </select>
          </Field>
          <Field label="Notes" className="span-2">
            <textarea className="textarea" rows="2" value={form.notes} onChange={set('notes')} placeholder="Optional delivery notes" />
          </Field>
          <div className="form-note span-2"><AlertTriangle size={14} /> Delivered entries automatically deduct bottles from inventory and add returned empties. Pending entries do not affect stock until marked delivered.</div>
          {formError && <div className="form-error span-2">{formError}</div>}
        </form>
      </Modal>

      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        onConfirm={confirmDelete}
        title="Delete this delivery?"
        message={deleting ? `The delivery of ${deleting.qty} bottles for ${deleting.customer_name} will be removed and inventory restored.` : ''}
        confirmLabel="Delete delivery"
        busy={deleteBusy}
      />
    </div>
  );
}
