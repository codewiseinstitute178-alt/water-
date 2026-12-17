import { useEffect, useState } from 'react';
import { Plus, Pencil, Trash2, Phone, MapPin, UserRound, Droplets, Truck, Wallet, Users } from 'lucide-react';
import { api } from '../api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { Modal, ConfirmDialog, Badge, Avatar, EmptyState, Loader, Field, StatCard } from '../components/ui';
import { fmtMoney, fmtNumber, fmtDate, today } from '../utils';

const emptyForm = () => ({ name: '', phone: '', area: '', status: 'active', joined_at: today() });

export default function Employees() {
  const { admin } = useAuth();
  const toast = useToast();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(emptyForm());
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [deleting, setDeleting] = useState(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const load = () => {
    setLoading(true);
    api('/employees').then(setRows).catch((e) => toast.error(e.message)).finally(() => setLoading(false));
  };
  useEffect(() => { load(); }, []);

  const openAdd = () => { setEditing(null); setForm(emptyForm()); setFormError(''); setFormOpen(true); };
  const openEdit = (e) => {
    setEditing(e);
    setForm({ name: e.name, phone: e.phone || '', area: e.area || '', status: e.status, joined_at: e.joined_at });
    setFormError('');
    setFormOpen(true);
  };
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const save = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) { setFormError('Agent name is required'); return; }
    setSaving(true);
    setFormError('');
    try {
      if (editing) {
        await api(`/employees/${editing.id}`, { method: 'PUT', body: form });
        toast.success('Agent updated');
      } else {
        await api('/employees', { method: 'POST', body: form });
        toast.success('Agent added');
      }
      setFormOpen(false);
      load();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    setDeleteBusy(true);
    try {
      await api(`/employees/${deleting.id}`, { method: 'DELETE' });
      toast.success('Agent removed');
      setDeleting(null);
      load();
    } catch (err) { toast.error(err.message); }
    finally { setDeleteBusy(false); }
  };

  const totals = rows.reduce((a, e) => ({
    deliveries: a.deliveries + (e.completed || 0),
    bottles: a.bottles + (e.bottles || 0),
    revenue: a.revenue + (e.revenue || 0)
  }), { deliveries: 0, bottles: 0, revenue: 0 });

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h2 className="page-title">Delivery agents</h2>
          <p className="page-sub">Manage your delivery agents, areas and performance.</p>
        </div>
        <div className="head-actions">
          <button className="btn btn-primary" onClick={openAdd}><Plus size={16} /> Add agent</button>
        </div>
      </div>

      <div className="stats-grid stats-grid-4">
        <StatCard icon={UserRound} label="Delivery agents" value={fmtNumber(rows.length)} sub={`${rows.filter((e) => e.status === 'active').length} active`} tone="blue" />
        <StatCard icon={Truck} label="Deliveries completed" value={fmtNumber(totals.deliveries)} sub="All time" tone="cyan" />
        <StatCard icon={Droplets} label="Bottles delivered" value={fmtNumber(totals.bottles)} sub="By the delivery team" tone="indigo" />
        <StatCard icon={Wallet} label="Revenue attributed" value={fmtMoney(totals.revenue)} sub="Delivered value" tone="green" />
      </div>

      {loading ? <Loader label="Loading team..." /> : rows.length === 0 ? (
        <div className="card"><EmptyState icon={UserRound} title="No agents yet" message="Add a delivery agent to assign customers and deliveries." action={<button className="btn btn-primary btn-sm" onClick={openAdd}>Add agent</button>} /></div>
      ) : (
        <div className="employee-grid">
          {rows.map((e) => (
            <div className="card employee-card" key={e.id}>
              <div className="employee-head">
                <Avatar name={e.name} size="lg" />
                <div className="employee-id">
                  <div className="employee-name-row">
                    <h3>{e.name}</h3>
                    <Badge status={e.status} />
                  </div>
                  <p>{e.phone || 'No contact number'}</p>
                </div>
                <div className="employee-actions">
                  <button className="icon-btn" title="Edit agent" onClick={() => openEdit(e)}><Pencil size={16} /></button>
                  {admin?.role === 'admin' && <button className="icon-btn danger" title="Delete agent" onClick={() => setDeleting(e)}><Trash2 size={16} /></button>}
                </div>
              </div>
              <div className="employee-meta">
                <span><MapPin size={14} /> {e.area || 'No areas assigned'}</span>
                <span><Users size={14} /> {fmtNumber(e.assigned_customers || 0)} assigned customers</span>
                <span><Phone size={14} /> Joined {fmtDate(e.joined_at)}</span>
              </div>
              <div className="employee-stats">
                <div><span><Truck size={14} /> Deliveries</span><strong>{fmtNumber(e.completed)}</strong></div>
                <div><span><Droplets size={14} /> Bottles</span><strong>{fmtNumber(e.bottles)}</strong></div>
                <div><span><Users size={14} /> Served</span><strong>{fmtNumber(e.customers)}</strong></div>
              </div>
              <div className="employee-foot">
                <span>Revenue generated</span>
                <strong>{fmtMoney(e.revenue)}</strong>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Edit agent' : 'Add delivery agent'}
        footer={(
          <>
            <button className="btn btn-ghost" onClick={() => setFormOpen(false)}>Cancel</button>
            <button className="btn btn-primary" onClick={save} disabled={saving}>{saving ? 'Saving...' : editing ? 'Save changes' : 'Add agent'}</button>
          </>
        )}
      >
        <form onSubmit={save} className="form-grid">
          <Field label="Full name" required>
            <input className="input" value={form.name} onChange={set('name')} placeholder="e.g. Ali Hassan" />
          </Field>
          <Field label="Contact number">
            <input className="input" value={form.phone} onChange={set('phone')} placeholder="03XX XXXXXXX" />
          </Field>
          <Field label="Assigned delivery areas" className="span-2" hint="Separate multiple areas with commas">
            <input className="input" value={form.area} onChange={set('area')} placeholder="e.g. Gulberg, Cantt" />
          </Field>
          <Field label="Joined on">
            <input className="input" type="date" value={form.joined_at} onChange={set('joined_at')} />
          </Field>
          <Field label="Status">
            <select className="select" value={form.status} onChange={set('status')}>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </Field>
          {formError && <div className="form-error span-2">{formError}</div>}
        </form>
      </Modal>

      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        onConfirm={confirmDelete}
        title="Remove agent?"
        message={deleting ? `${deleting.name} will be removed. Their past deliveries will remain in records without an assigned agent.` : ''}
        confirmLabel="Remove agent"
        busy={deleteBusy}
      />
    </div>
  );
}
