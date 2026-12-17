import { useEffect, useState } from 'react';
import { CheckCheck, XCircle, ShoppingBag, Truck, Wallet, RefreshCw, UserPlus } from 'lucide-react';
import { api } from '../api';
import { useToast } from '../context/ToastContext';
import { ConfirmDialog, Badge, Avatar, EmptyState, Loader } from '../components/ui';
import { fmtMoney, fmtDate, monthLabel } from '../utils';

export default function Approvals() {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [reject, setReject] = useState(null);

  const load = () => {
    setLoading(true);
    api('/approvals').then(setData).catch((e) => toast.error(e.message)).finally(() => setLoading(false));
  };
  useEffect(() => { load(); }, []);

  const run = async (fn, okMsg) => {
    setBusy(true);
    try {
      await fn();
      toast.success(okMsg);
      setReject(null);
      load();
    } catch (err) { toast.error(err.message); }
    finally { setBusy(false); }
  };

  const approveCustomer = (c) => run(() => api(`/customers/${c.id}`, { method: 'PUT', body: { status: 'active' } }), `${c.name} approved and activated`);
  const approveOrder = (o) => run(() => api(`/orders/${o.id}`, { method: 'PUT', body: { status: 'processing' } }), `Order #${o.id} approved`);
  const approveDelivery = (d) => run(() => api(`/deliveries/${d.id}`, { method: 'PUT', body: { status: 'delivered' } }), 'Delivery approved and marked delivered');
  const approvePayment = (p) => run(() => api(`/payments/${p.id}`, { method: 'PUT', body: { status: 'paid' } }), 'Payment approved and marked paid');

  const confirmReject = () => {
    if (!reject) return;
    const { kind, item } = reject;
    if (kind === 'customer') {
      run(() => api(`/customers/${item.id}`, { method: 'PUT', body: { status: 'inactive' } }), `${item.name} rejected`);
    } else if (kind === 'order') {
      run(() => api(`/orders/${item.id}`, { method: 'PUT', body: { status: 'cancelled' } }), `Order #${item.id} rejected`);
    } else if (kind === 'delivery') {
      run(() => api(`/deliveries/${item.id}`, { method: 'DELETE' }), 'Pending delivery rejected');
    } else {
      run(() => api(`/payments/${item.id}`, { method: 'DELETE' }), 'Pending payment rejected');
    }
  };

  if (loading || !data) return <div className="page"><Loader label="Loading approvals..." /></div>;

  const { customers, orders, deliveries, payments, counts } = data;
  const rejectText = reject
    ? reject.kind === 'customer'
      ? `${reject.item.name} (${reject.item.mobile}) will be marked inactive and cannot sign in.`
      : reject.kind === 'order'
      ? `Order #${reject.item.id} for ${reject.item.customer_name} will be cancelled.`
      : reject.kind === 'delivery'
        ? `Pending delivery of ${reject.item.qty} bottles for ${reject.item.customer_name} will be removed.`
        : `Pending payment of ${fmtMoney(reject.item.amount)} from ${reject.item.customer_name} will be removed.`
    : '';

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h2 className="page-title">Approvals</h2>
          <p className="page-sub">Review pending orders, deliveries and payments. Approve or reject each request.</p>
        </div>
        <div className="head-actions">
          <button className="btn btn-ghost" onClick={load}><RefreshCw size={16} /> Refresh</button>
        </div>
      </div>

      <div className="card">
        <div className="card-head">
          <div><h3>Pending registrations</h3><p>Approve activates the portal account. Reject marks it inactive.</p></div>
          <Badge status="pending" label={`${counts.customers} pending`} />
        </div>
        {customers.length === 0 ? (
          <EmptyState icon={UserPlus} title="No pending registrations" message="New portal sign-ups will appear here for approval." />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Customer</th><th>Mobile</th><th>Area</th><th>Address</th><th>Requested</th><th className="th-actions">Actions</th></tr></thead>
              <tbody>
                {customers.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <div className="cell-person">
                        <Avatar name={c.name} size="sm" />
                        <div><strong>{c.name}</strong><span>{c.code}</span></div>
                      </div>
                    </td>
                    <td>{c.mobile}</td>
                    <td className="muted">{c.area || '—'}</td>
                    <td className="muted">{c.address || '—'}</td>
                    <td>{fmtDate(c.created_at?.slice(0, 10))}</td>
                    <td>
                      <div className="row-actions">
                        <button className="btn btn-xs btn-soft" disabled={busy} onClick={() => approveCustomer(c)}><CheckCheck size={14} /> Approve</button>
                        <button className="btn btn-xs btn-ghost danger" disabled={busy} onClick={() => setReject({ kind: 'customer', item: c })}><XCircle size={14} /> Reject</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="card">
        <div className="card-head">
          <div><h3>Pending orders</h3><p>Approve starts processing. Reject cancels the order.</p></div>
          <Badge status="pending" label={`${counts.orders} pending`} />
        </div>
        {orders.length === 0 ? (
          <EmptyState icon={ShoppingBag} title="No pending orders" message="New customer orders will appear here for approval." />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Order</th><th>Customer</th><th>Agent</th><th>Bottles</th><th>Value</th><th>Note</th><th>Placed</th><th className="th-actions">Actions</th></tr></thead>
              <tbody>
                {orders.map((o) => (
                  <tr key={o.id}>
                    <td><span className="receipt-no">#ORD-{String(o.id).padStart(4, '0')}</span></td>
                    <td>
                      <div className="cell-person">
                        <Avatar name={o.customer_name} size="sm" />
                        <div><strong>{o.customer_name}</strong><span>{o.customer_code} · {o.customer_area || '—'}</span>{o.customer_status !== 'active' && <Badge status="inactive" />}</div>
                      </div>
                    </td>
                    <td className="muted">{o.agent_name || 'Unassigned'}</td>
                    <td><strong>{o.qty}</strong> bottles</td>
                    <td>{fmtMoney(o.qty * o.bottle_price)}</td>
                    <td className="muted order-note">{o.note || '—'}</td>
                    <td>{fmtDate(o.created_at?.slice(0, 10))}</td>
                    <td>
                      <div className="row-actions">
                        <button className="btn btn-xs btn-soft" disabled={busy || o.customer_status !== 'active'} title={o.customer_status !== 'active' ? 'Customer is inactive' : 'Approve order'} onClick={() => approveOrder(o)}><CheckCheck size={13} /> Approve</button>
                        <button className="btn btn-xs btn-ghost danger" disabled={busy} onClick={() => setReject({ kind: 'order', item: o })}><XCircle size={13} /> Reject</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="card">
        <div className="card-head">
          <div><h3>Pending deliveries</h3><p>Approve marks the delivery delivered and deducts stock. Reject removes the pending entry.</p></div>
          <Badge status="pending" label={`${counts.deliveries} pending`} />
        </div>
        {deliveries.length === 0 ? (
          <EmptyState icon={Truck} title="No pending deliveries" message="Pending deliveries will appear here for approval." />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Date</th><th>Customer</th><th>Agent</th><th>Bottles</th><th>Amount</th><th>Empties</th><th className="th-actions">Actions</th></tr></thead>
              <tbody>
                {deliveries.map((d) => (
                  <tr key={d.id}>
                    <td><span className="date-cell">{fmtDate(d.delivery_date)}</span></td>
                    <td>
                      <div className="cell-person">
                        <Avatar name={d.customer_name} size="sm" />
                        <div><strong>{d.customer_name}</strong><span>{d.customer_code} · {d.customer_area || '—'}</span>{d.customer_status !== 'active' && <Badge status="inactive" />}</div>
                      </div>
                    </td>
                    <td className="muted">{d.employee_name || 'Unassigned'}</td>
                    <td><strong>{d.qty}</strong></td>
                    <td><strong>{fmtMoney(d.qty * d.unit_price)}</strong></td>
                    <td>{d.empties_returned}</td>
                    <td>
                      <div className="row-actions">
                        <button className="btn btn-xs btn-soft" disabled={busy || d.customer_status !== 'active'} title={d.customer_status !== 'active' ? 'Customer is inactive' : 'Approve delivery'} onClick={() => approveDelivery(d)}><CheckCheck size={13} /> Approve</button>
                        <button className="btn btn-xs btn-ghost danger" disabled={busy} onClick={() => setReject({ kind: 'delivery', item: d })}><XCircle size={13} /> Reject</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="card">
        <div className="card-head">
          <div><h3>Pending payments</h3><p>Approve marks the payment as paid and updates bills. Reject removes the pending entry.</p></div>
          <Badge status="pending" label={`${counts.payments} pending`} />
        </div>
        {payments.length === 0 ? (
          <EmptyState icon={Wallet} title="No pending payments" message="Pending payments will appear here for approval." />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Receipt</th><th>Customer</th><th>Agent</th><th>Billing month</th><th>Date</th><th>Method</th><th>Amount</th><th className="th-actions">Actions</th></tr></thead>
              <tbody>
                {payments.map((p) => (
                  <tr key={p.id}>
                    <td><span className="receipt-no">{p.receipt_no}</span></td>
                    <td>
                      <div className="cell-person">
                        <Avatar name={p.customer_name} size="sm" />
                        <div><strong>{p.customer_name}</strong><span>{p.customer_code}</span>{p.customer_status !== 'active' && <Badge status="inactive" />}</div>
                      </div>
                    </td>
                    <td className="muted">{p.agent_name || 'Unassigned'}</td>
                    <td>{monthLabel(p.period)}</td>
                    <td>{fmtDate(p.payment_date)}</td>
                    <td>{p.method}</td>
                    <td><strong>{fmtMoney(p.amount)}</strong></td>
                    <td>
                      <div className="row-actions">
                        <button className="btn btn-xs btn-soft" disabled={busy || p.customer_status !== 'active'} title={p.customer_status !== 'active' ? 'Customer is inactive' : 'Approve payment'} onClick={() => approvePayment(p)}><CheckCheck size={13} /> Approve</button>
                        <button className="btn btn-xs btn-ghost danger" disabled={busy} onClick={() => setReject({ kind: 'payment', item: p })}><XCircle size={13} /> Reject</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={!!reject}
        onClose={() => setReject(null)}
        onConfirm={confirmReject}
        title="Reject this pending item?"
        message={rejectText}
        confirmLabel="Reject"
        busy={busy}
      />
    </div>
  );
}
