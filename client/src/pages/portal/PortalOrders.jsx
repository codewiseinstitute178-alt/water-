import { useEffect, useState } from 'react';
import { ShoppingBag, Send, Droplets, Info } from 'lucide-react';
import { api } from '../../api';
import { useToast } from '../../context/ToastContext';
import { Badge, Loader, EmptyState, Field } from '../../components/ui';
import { fmtDate, today } from '../../utils';

export default function PortalOrders() {
  const toast = useToast();
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [form, setForm] = useState({ qty: '6', note: '' });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const load = () => {
    api('/portal/orders', { portal: true }).then(setRows).catch((e) => setError(e.message));
  };
  useEffect(() => { load(); }, []);

  const submit = async (e) => {
    e.preventDefault();
    setFormError('');
    const qty = Number(form.qty);
    if (!qty || qty < 1) { setFormError('Enter a valid quantity'); return; }
    setSaving(true);
    try {
      await api('/portal/orders', { method: 'POST', body: { qty, note: form.note }, portal: true });
      toast.success('Order submitted! Administration will confirm shortly.');
      setForm({ qty: '6', note: '' });
      load();
    } catch (err) { setFormError(err.message); }
    finally { setSaving(false); }
  };

  if (error) return <EmptyState icon={ShoppingBag} title="Could not load orders" message={error} />;
  if (!rows) return <Loader label="Loading your orders..." />;

  return (
    <div className="portal-page">
      <div className="portal-page-head">
        <div>
          <span className="eyebrow light"><ShoppingBag size={14} /> Water orders</span>
          <h2>My orders</h2>
          <p>Request fresh water bottles and track your order status.</p>
        </div>
      </div>

      <div className="portal-grid">
        <div className="portal-card">
          <div className="portal-card-head">
            <div><h3>New water order</h3><p>We'll confirm and deliver to your registered address</p></div>
            <span className="portal-list-icon blue"><Droplets size={18} /></span>
          </div>
          <form className="portal-form" onSubmit={submit}>
            <Field label="Number of bottles" required>
              <input className="input" type="number" min="1" max="100" value={form.qty} onChange={(e) => setForm((f) => ({ ...f, qty: e.target.value }))} />
            </Field>
            <Field label="Delivery instructions" hint="Optional — preferred time, gate code, etc.">
              <textarea className="textarea" rows="3" value={form.note} onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))} placeholder="e.g. Please deliver after 5 PM" />
            </Field>
            {formError && <div className="form-error">{formError}</div>}
            <button className="btn btn-primary btn-block" type="submit" disabled={saving}>
              <Send size={16} /> {saving ? 'Submitting...' : 'Submit order'}
            </button>
          </form>
        </div>

        <div className="portal-card">
          <div className="portal-card-head"><div><h3>How ordering works</h3><p>Simple and transparent</p></div></div>
          <div className="portal-steps">
            <div><span>1</span><div><strong>Submit your request</strong><p>Choose how many bottles you need.</p></div></div>
            <div><span>2</span><div><strong>We confirm</strong><p>Administration reviews and schedules your delivery.</p></div></div>
            <div><span>3</span><div><strong>Delivered to your door</strong><p>The delivery is added to your account and bill.</p></div></div>
          </div>
          <div className="portal-note"><Info size={14} /> You can have up to 3 active orders at a time.</div>
        </div>
      </div>

      <div className="portal-card">
        <div className="portal-card-head">
          <div><h3>Order history</h3><p>{rows.length} order{rows.length === 1 ? '' : 's'} placed</p></div>
        </div>
        {rows.length === 0 ? (
          <EmptyState icon={ShoppingBag} title="No orders yet" message="Submit your first water order above." />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Order</th><th>Bottles</th><th>Placed</th><th>Instructions</th><th>Status</th></tr></thead>
              <tbody>
                {rows.map((o) => (
                  <tr key={o.id}>
                    <td><span className="receipt-no">#ORD-{String(o.id).padStart(4, '0')}</span></td>
                    <td><strong>{o.qty}</strong></td>
                    <td>{fmtDate(o.created_at?.slice(0, 10))}</td>
                    <td className="muted">{o.note || '—'}</td>
                    <td><Badge status={o.status} /></td>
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
