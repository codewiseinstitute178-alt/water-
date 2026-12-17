import { useEffect, useState } from 'react';
import {
  Plus, Wallet, Download, Pencil, Trash2, ReceiptText, Send, Search,
  TrendingUp, AlertTriangle, Droplets, Banknote, CreditCard, Landmark, Smartphone, CheckCircle2
} from 'lucide-react';
import { api, download } from '../api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import {
  Modal, ConfirmDialog, Badge, Avatar, EmptyState, Loader, Field, Tabs,
  StatCard, SearchInput
} from '../components/ui';
import { fmtMoney, fmtNumber, fmtDate, today, currentMonth, monthLabel } from '../utils';

const METHODS = ['Cash', 'Bank Transfer', 'Easypaisa', 'JazzCash', 'Online'];
const METHOD_ICONS = { Cash: Banknote, 'Bank Transfer': Landmark, Easypaisa: Smartphone, JazzCash: Smartphone, Online: CreditCard };

const emptyForm = () => ({
  customer_id: '', agent_id: '', amount: '', method: 'Cash', period: currentMonth(),
  status: 'paid', payment_date: today(), notes: ''
});

export default function Payments() {
  const { admin } = useAuth();
  const toast = useToast();
  const [tab, setTab] = useState('payments');
  const [customers, setCustomers] = useState([]);
  const [agents, setAgents] = useState([]);

  const [rows, setRows] = useState([]);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState({ search: '', status: '', method: '', period: currentMonth(), agent_id: '' });

  const [billing, setBilling] = useState(null);
  const [billingLoading, setBillingLoading] = useState(false);
  const [billingMonth, setBillingMonth] = useState(currentMonth());
  const [billingSearch, setBillingSearch] = useState('');
  const [billingAgent, setBillingAgent] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(emptyForm());
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [deleting, setDeleting] = useState(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [approveBusy, setApproveBusy] = useState(null);
  const [reminding, setReminding] = useState(null);

  useEffect(() => {
    api('/customers').then(setCustomers).catch(() => {});
    api('/employees').then(setAgents).catch(() => {});
  }, []);

  const loadPayments = () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (filters.search) params.set('search', filters.search);
    if (filters.status) params.set('status', filters.status);
    if (filters.method) params.set('method', filters.method);
    if (filters.period) params.set('period', filters.period);
    if (filters.agent_id) params.set('agent_id', filters.agent_id);
    api(`/payments?${params.toString()}`)
      .then((d) => { setRows(d.rows); setSummary(d.summary); })
      .catch((e) => toast.error(e.message))
      .finally(() => setLoading(false));
  };

  const loadBilling = () => {
    setBillingLoading(true);
    const params = new URLSearchParams({ month: billingMonth });
    if (billingSearch) params.set('search', billingSearch);
    if (billingAgent) params.set('agent_id', billingAgent);
    api(`/payments/billing?${params.toString()}`)
      .then(setBilling)
      .catch((e) => toast.error(e.message))
      .finally(() => setBillingLoading(false));
  };

  useEffect(() => {
    if (tab === 'payments') {
      const timer = setTimeout(loadPayments, 260);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [tab, filters]);

  useEffect(() => {
    if (tab !== 'billing') return undefined;
    const timer = setTimeout(loadBilling, 260);
    return () => clearTimeout(timer);
  }, [tab, billingMonth, billingSearch, billingAgent]);

  const setFilter = (key) => (e) => setFilters((f) => ({ ...f, [key]: e.target.value }));

  const openAdd = (prefill = null) => {
    setEditing(null);
    setForm(prefill ? { ...emptyForm(), ...prefill } : emptyForm());
    setFormError('');
    setFormOpen(true);
  };

  const openEdit = (p) => {
    setEditing(p);
    setForm({
      customer_id: String(p.customer_id), agent_id: p.agent_id ? String(p.agent_id) : '',
      amount: p.amount, method: p.method,
      period: p.period, status: p.status, payment_date: p.payment_date, notes: p.notes || ''
    });
    setFormError('');
    setFormOpen(true);
  };

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const onCustomerChange = (e) => {
    const id = e.target.value;
    const customer = customers.find((c) => String(c.id) === id);
    setForm((f) => ({ ...f, customer_id: id, agent_id: customer?.agent_id ? String(customer.agent_id) : f.agent_id }));
  };

  const save = async (e) => {
    e.preventDefault();
    if (!form.customer_id) { setFormError('Please select a customer'); return; }
    if (!form.amount || Number(form.amount) <= 0) { setFormError('Enter a valid payment amount'); return; }
    setSaving(true);
    setFormError('');
    try {
      const body = { ...form, customer_id: Number(form.customer_id), amount: Number(form.amount) };
      if (editing) {
        await api(`/payments/${editing.id}`, { method: 'PUT', body });
        toast.success('Payment updated');
      } else {
        await api('/payments', { method: 'POST', body });
        toast.success('Payment recorded successfully');
      }
      setFormOpen(false);
      if (tab === 'billing') loadBilling();
      loadPayments();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const approvePayment = async (p) => {
    setApproveBusy(p.id);
    try {
      await api(`/payments/${p.id}`, { method: 'PUT', body: { status: 'paid' } });
      toast.success('Payment approved and marked paid');
      loadPayments();
    } catch (err) { toast.error(err.message); }
    finally { setApproveBusy(null); }
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    setDeleteBusy(true);
    try {
      await api(`/payments/${deleting.id}`, { method: 'DELETE' });
      toast.success('Payment deleted');
      setDeleting(null);
      loadPayments();
    } catch (err) { toast.error(err.message); }
    finally { setDeleteBusy(false); }
  };

  const getReceipt = async (p) => {
    try {
      await download(`/payments/${p.id}/receipt.pdf`, { fallbackName: `Receipt-${p.receipt_no}.pdf` });
      toast.success('Receipt downloaded');
    } catch (err) { toast.error(err.message); }
  };

  const remind = async (row) => {
    setReminding(row.customer_id);
    try {
      const res = await api('/whatsapp/send', {
        method: 'POST',
        body: { customer_id: row.customer_id, template: 'payment_reminder', month: billingMonth }
      });
      toast.success(res.status === 'sent' ? 'Payment reminder sent via WhatsApp' : `Reminder generated (${res.status})`);
    } catch (err) { toast.error(err.message); }
    finally { setReminding(null); }
  };

  const activeSummary = tab === 'payments'
    ? {
      a: { icon: Wallet, label: 'Received this month', value: fmtMoney(summary?.receivedThisMonth || 0), sub: summary?.monthLabel, tone: 'green' },
      b: { icon: AlertTriangle, label: 'Pending entries', value: fmtMoney(summary?.pendingAmount || 0), sub: `${summary?.pendingCount || 0} awaiting confirmation`, tone: 'amber' },
      c: { icon: ReceiptText, label: 'Records shown', value: fmtNumber(rows.length), sub: 'Filtered transactions', tone: 'blue' },
      d: { icon: TrendingUp, label: 'Average payment', value: fmtMoney(rows.length ? rows.reduce((a, r) => a + r.amount, 0) / rows.length : 0), sub: 'In current view', tone: 'indigo' }
    }
    : {
      a: { icon: ReceiptText, label: 'Total billed', value: fmtMoney(billing?.summary.due || 0), sub: billing?.monthLabel, tone: 'blue' },
      b: { icon: Wallet, label: 'Collected', value: fmtMoney(billing?.summary.paid || 0), sub: 'Paid for this month', tone: 'green' },
      c: { icon: AlertTriangle, label: 'Outstanding', value: fmtMoney(billing?.summary.balance || 0), sub: 'Still to collect', tone: 'amber' },
      d: { icon: Droplets, label: 'Bottles billed', value: fmtNumber(billing?.summary.bottles || 0), sub: 'Delivered this month', tone: 'cyan' }
    };

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h2 className="page-title">Payments & billing</h2>
          <p className="page-sub">Record collections, generate receipts and manage monthly bills.</p>
        </div>
        <div className="head-actions">
          <button className="btn btn-primary" onClick={() => openAdd()}><Plus size={16} /> Add payment</button>
        </div>
      </div>

      <Tabs
        tabs={[{ key: 'payments', label: 'Payments', icon: Wallet }, { key: 'billing', label: 'Monthly Billing', icon: ReceiptText }]}
        value={tab}
        onChange={setTab}
      />

      <div className="stats-grid stats-grid-4">
        {Object.values(activeSummary).map((s) => <StatCard key={s.label} {...s} />)}
      </div>

      {tab === 'payments' ? (
        <div className="card">
          <div className="toolbar toolbar-wrap">
            <div className="toolbar-left toolbar-wrap">
              <SearchInput value={filters.search} onChange={(v) => setFilters((f) => ({ ...f, search: v }))} placeholder="Search receipts, customers..." onSubmit={loadPayments} />
              <input className="input input-sm" type="month" value={filters.period} onChange={setFilter('period')} />
              <select className="select select-sm" value={filters.status} onChange={setFilter('status')}>
                <option value="">All statuses</option>
                <option value="paid">Paid</option>
                <option value="pending">Pending</option>
              </select>
              <select className="select select-sm" value={filters.method} onChange={setFilter('method')}>
                <option value="">All methods</option>
                {METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
              <select className="select select-sm" value={filters.agent_id} onChange={setFilter('agent_id')}>
                <option value="">All agents</option>
                {agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </div>
          </div>

          {loading ? <Loader label="Loading payments..." /> : rows.length === 0 ? (
            <EmptyState icon={Wallet} title="No payments found" message="Record a payment or change your filters." action={<button className="btn btn-sm btn-primary" onClick={() => openAdd()}>Add payment</button>} />
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Receipt</th><th>Customer</th><th>Agent</th><th>Billing month</th><th>Date</th><th>Method</th><th>Amount</th><th>Status</th><th className="th-actions">Actions</th></tr></thead>
                <tbody>
                  {rows.map((p) => {
                    const Icon = METHOD_ICONS[p.method] || Wallet;
                    return (
                      <tr key={p.id}>
                        <td><span className="receipt-no">{p.receipt_no}</span></td>
                        <td>
                          <div className="cell-person">
                            <Avatar name={p.customer_name} size="sm" />
                            <div><strong>{p.customer_name}</strong><span>{p.customer_code}</span></div>
                          </div>
                        </td>
                        <td className="muted">{p.agent_name || 'Unassigned'}</td>
                        <td>{monthLabel(p.period)}</td>
                        <td>{fmtDate(p.payment_date)}</td>
                        <td><span className="method-tag"><Icon size={14} /> {p.method}</span></td>
                        <td><strong>{fmtMoney(p.amount)}</strong></td>
                        <td><Badge status={p.status} /></td>
                        <td>
                          <div className="row-actions">
                            {p.status === 'pending' && <button className="icon-btn success" title="Approve payment" onClick={() => approvePayment(p)} disabled={approveBusy === p.id}><CheckCircle2 size={16} /></button>}
                            <button className="icon-btn" title="Download receipt" onClick={() => getReceipt(p)}><Download size={16} /></button>
                            <button className="icon-btn" title="Edit payment" onClick={() => openEdit(p)}><Pencil size={16} /></button>
                            {admin?.role === 'admin' && <button className="icon-btn danger" title="Delete payment" onClick={() => setDeleting(p)}><Trash2 size={16} /></button>}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="card">
          <div className="toolbar toolbar-wrap">
            <div className="toolbar-left toolbar-wrap">
              <input className="input input-sm" type="month" value={billingMonth} onChange={(e) => setBillingMonth(e.target.value)} />
              <SearchInput value={billingSearch} onChange={setBillingSearch} placeholder="Search customers..." />
              <select className="select select-sm" value={billingAgent} onChange={(e) => setBillingAgent(e.target.value)}>
                <option value="">All agents</option>
                {agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </div>
            <span className="chip subtle"><Droplets size={14} /> {billing?.monthLabel || monthLabel(billingMonth)}</span>
          </div>

          {billingLoading || !billing ? <Loader label="Calculating bills..." /> : billing.rows.length === 0 ? (
            <EmptyState icon={ReceiptText} title="No customers found" message="Try another search or billing month." />
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Customer</th><th>Agent</th><th>Bottles</th><th>Bill amount</th><th>Paid</th><th>Balance</th><th>Status</th><th className="th-actions">Actions</th></tr></thead>
                <tbody>
                  {billing.rows.map((r) => (
                    <tr key={r.customer_id}>
                      <td>
                        <div className="cell-person">
                          <Avatar name={r.name} size="sm" />
                          <div><strong>{r.name}</strong><span>{r.code} · {r.area || '—'}</span></div>
                        </div>
                      </td>
                      <td className="muted">{r.agent_name || 'Unassigned'}</td>
                      <td>{fmtNumber(r.bottles)}</td>
                      <td>{fmtMoney(r.due)}</td>
                      <td>{fmtMoney(r.paid)}</td>
                      <td className={r.balance > 0 ? 'money-danger' : 'money-ok'}>{fmtMoney(r.balance)}</td>
                      <td><Badge status={r.status} /></td>
                      <td>
                        <div className="row-actions">
                          {r.account_status === 'active' && (
                            <button
                              className="btn btn-xs btn-soft"
                              disabled={r.balance <= 0}
                              onClick={() => openAdd({ customer_id: String(r.customer_id), agent_id: r.agent_id ? String(r.agent_id) : '', amount: r.balance, period: billingMonth })}
                            >
                              <ReceiptText size={13} /> Receive
                            </button>
                          )}
                          <button className="icon-btn" title="Send WhatsApp reminder" disabled={reminding === r.customer_id} onClick={() => remind(r)}>
                            <Send size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Edit payment' : 'Record payment'}
        subtitle={editing ? editing.receipt_no : 'Collections are added to the selected billing month'}
        footer={(
          <>
            <button className="btn btn-ghost" onClick={() => setFormOpen(false)}>Cancel</button>
            <button className="btn btn-primary" onClick={save} disabled={saving}>{saving ? 'Saving...' : editing ? 'Save changes' : 'Record payment'}</button>
          </>
        )}
      >
        <form onSubmit={save} className="form-grid">
          <Field label="Customer" required className="span-2">
            <select className="select" value={form.customer_id} onChange={onCustomerChange}>
              <option value="">Select a customer</option>
              {customers.map((c) => <option key={c.id} value={c.id}>{c.name} — {c.code}</option>)}
            </select>
          </Field>
          <Field label="Amount (Rs)" required>
            <input className="input" type="number" min="1" value={form.amount} onChange={set('amount')} placeholder="e.g. 2500" />
          </Field>
          <Field label="Payment method">
            <select className="select" value={form.method} onChange={set('method')}>
              {METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </Field>
          <Field label="Collected by agent">
            <select className="select" value={form.agent_id} onChange={set('agent_id')}>
              <option value="">Unassigned</option>
              {agents.map((a) => <option key={a.id} value={a.id}>{a.name}{a.status !== 'active' ? ' (inactive)' : ''}</option>)}
            </select>
          </Field>
          <Field label="Billing month">
            <input className="input" type="month" value={form.period} onChange={set('period')} />
          </Field>
          <Field label="Payment date">
            <input className="input" type="date" value={form.payment_date} onChange={set('payment_date')} />
          </Field>
          <Field label="Status">
            <select className="select" value={form.status} onChange={set('status')}>
              <option value="paid">Paid</option>
              <option value="pending">Pending</option>
            </select>
          </Field>
          <Field label="Notes">
            <input className="input" value={form.notes} onChange={set('notes')} placeholder="Transaction reference (optional)" />
          </Field>
          {formError && <div className="form-error span-2">{formError}</div>}
        </form>
      </Modal>

      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        onConfirm={confirmDelete}
        title="Delete payment record?"
        message={deleting ? `Receipt ${deleting.receipt_no} for ${deleting.customer_name} (${fmtMoney(deleting.amount)}) will be permanently deleted.` : ''}
        confirmLabel="Delete payment"
        busy={deleteBusy}
      />
    </div>
  );
}
