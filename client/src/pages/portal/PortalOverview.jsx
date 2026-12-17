import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Droplets, Wallet, ReceiptText, Truck, ShoppingBag, MessageSquare, ArrowUpRight,
  CheckCheck, Bell, MapPin, CalendarDays, Sparkles, Clock, PackageOpen
} from 'lucide-react';
import { api } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { Badge, Loader, EmptyState, Progress } from '../../components/ui';
import { fmtMoney, fmtNumber, fmtDate, timeAgo, greeting } from '../../utils';

export default function PortalOverview() {
  const { customer } = useAuth();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [noticeBusy, setNoticeBusy] = useState(false);

  const load = () => {
    api('/portal/overview', { portal: true }).then(setData).catch((e) => setError(e.message));
  };
  useEffect(() => { load(); }, []);

  const markAll = async () => {
    setNoticeBusy(true);
    try {
      await api('/notifications/read-all', { method: 'PUT', portal: true });
      load();
    } catch (e) { toast.error(e.message); }
    finally { setNoticeBusy(false); }
  };

  const markRead = async (id) => {
    try {
      await api(`/notifications/${id}/read`, { method: 'PUT', portal: true });
      load();
    } catch (e) { toast.error(e.message); }
  };

  if (error) return <EmptyState icon={Droplets} title="Could not load your account" message={error} />;
  if (!data) return <Loader label="Loading your account..." />;

  const { stats, bill, deliveries, orders, notifications, unread, activeOrders } = data;
  const paidPercent = bill.due > 0 ? Math.min(100, (bill.paid / bill.due) * 100) : 0;

  return (
    <div className="portal-page">
      <div className="portal-hero">
        <div className="portal-hero-bg" aria-hidden="true"><span /><span /><span /></div>
        <div className="portal-hero-content">
          <span className="eyebrow"><Sparkles size={14} /> {greeting()}</span>
          <h1>Welcome back, {customer?.name?.split(' ')[0]}</h1>
          <p>Your water deliveries, bills and orders — all in one place.</p>
          <div className="portal-hero-chips">
            <span><Droplets size={14} /> {data.customer.code}</span>
            <span><MapPin size={14} /> {data.customer.area || 'Area not set'}</span>
            <span><CalendarDays size={14} /> Customer since {fmtDate(data.customer.joined_at)}</span>
            <Badge status={data.customer.status} />
          </div>
        </div>
        <div className="portal-hero-art" aria-hidden="true">
          <div className="hero-drop"><Droplets size={46} fill="currentColor" /></div>
          <div className="hero-bubble b1" />
          <div className="hero-bubble b2" />
          <div className="hero-bubble b3" />
        </div>
      </div>

      <div className="portal-stats">
        <div className="portal-stat-card">
          <span className="portal-stat-icon blue"><Droplets size={20} /></span>
          <div><span>Bottles supplied</span><strong>{fmtNumber(stats.bottlesSupplied)}</strong><small>Lifetime deliveries</small></div>
        </div>
        <div className="portal-stat-card">
          <span className="portal-stat-icon cyan"><PackageOpen size={20} /></span>
          <div><span>Empties with you</span><strong>{fmtNumber(stats.emptiesHeld)}</strong><small>Return on next delivery</small></div>
        </div>
        <div className="portal-stat-card">
          <span className="portal-stat-icon amber"><Wallet size={20} /></span>
          <div><span>Outstanding balance</span><strong>{fmtMoney(stats.balance)}</strong><small>Across all months</small></div>
        </div>
        <div className="portal-stat-card">
          <span className="portal-stat-icon green"><ReceiptText size={20} /></span>
          <div><span>{bill.label} bill</span><strong>{fmtMoney(bill.due)}</strong><small>{fmtMoney(bill.paid)} paid this month</small></div>
        </div>
      </div>

      <div className="portal-grid">
        <div className="portal-card bill-card">
          <div className="portal-card-head">
            <div><h3>Current month bill</h3><p>{bill.label} · {bill.bottles} bottles delivered</p></div>
            <Badge status={bill.status} />
          </div>
          <div className="bill-amounts">
            <div><span>Bill amount</span><strong>{fmtMoney(bill.due)}</strong></div>
            <div><span>Paid</span><strong className="ok">{fmtMoney(bill.paid)}</strong></div>
            <div><span>Balance</span><strong className={bill.balance > 0 ? 'danger' : 'ok'}>{fmtMoney(bill.balance)}</strong></div>
          </div>
          <div className="bill-progress">
            <Progress value={paidPercent} tone={bill.balance > 0 ? 'amber' : 'green'} />
            <span>{Math.round(paidPercent)}% of this month's bill settled</span>
          </div>
          <Link to="/portal/bills" className="btn btn-soft btn-block">View all bills & payments <ArrowUpRight size={15} /></Link>
        </div>

        <div className="portal-card">
          <div className="portal-card-head">
            <div><h3>Quick actions</h3><p>Everything you need</p></div>
          </div>
          <div className="portal-actions">
            <Link to="/portal/orders" className="portal-action"><span className="portal-action-icon blue"><ShoppingBag size={19} /></span><div><strong>Order water</strong><span>Request a new delivery</span></div><ArrowUpRight size={16} /></Link>
            <Link to="/portal/deliveries" className="portal-action"><span className="portal-action-icon cyan"><Truck size={19} /></span><div><strong>Delivery history</strong><span>All your deliveries</span></div><ArrowUpRight size={16} /></Link>
            <Link to="/portal/bills" className="portal-action"><span className="portal-action-icon green"><ReceiptText size={19} /></span><div><strong>Bills & payments</strong><span>Check payment status</span></div><ArrowUpRight size={16} /></Link>
            <Link to="/portal/profile" className="portal-action"><span className="portal-action-icon amber"><MessageSquare size={19} /></span><div><strong>Contact admin</strong><span>Ask a question</span></div><ArrowUpRight size={16} /></Link>
          </div>
        </div>

        <div className="portal-card">
          <div className="portal-card-head">
            <div><h3>Recent deliveries</h3><p>Your last few deliveries</p></div>
            <Link to="/portal/deliveries" className="link-btn">View all <ArrowUpRight size={14} /></Link>
          </div>
          {deliveries.length === 0 ? (
            <EmptyState icon={Truck} title="No deliveries yet" message="Your delivery history will appear here." />
          ) : (
            <div className="portal-list">
              {deliveries.slice(0, 4).map((d) => (
                <div className="portal-list-item" key={d.id}>
                  <span className="portal-list-icon blue"><Droplets size={17} /></span>
                  <div className="portal-list-info">
                    <strong>{d.qty} bottles delivered</strong>
                    <span>{fmtDate(d.delivery_date)} · {d.employee_name || 'Delivery team'}</span>
                  </div>
                  <div className="portal-list-meta">
                    <Badge status={d.status} />
                    <span>{d.empties_returned} empties returned</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="portal-card">
          <div className="portal-card-head">
            <div><h3>My orders</h3><p>{activeOrders} active order{activeOrders === 1 ? '' : 's'}</p></div>
            <Link to="/portal/orders" className="link-btn">Manage <ArrowUpRight size={14} /></Link>
          </div>
          {orders.length === 0 ? (
            <EmptyState icon={ShoppingBag} title="No orders placed" message="Need water? Place an order in seconds." action={<Link to="/portal/orders" className="btn btn-primary btn-sm">Order water</Link>} />
          ) : (
            <div className="portal-list">
              {orders.slice(0, 3).map((o) => (
                <div className="portal-list-item" key={o.id}>
                  <span className="portal-list-icon cyan"><ShoppingBag size={17} /></span>
                  <div className="portal-list-info">
                    <strong>Order #{String(o.id).padStart(4, '0')}</strong>
                    <span>{o.qty} bottles · {fmtDate(o.created_at?.slice(0, 10))}</span>
                  </div>
                  <Badge status={o.status} />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="portal-card updates-card">
        <div className="portal-card-head">
          <div><h3><Bell size={17} /> Updates</h3><p>{unread} unread notification{unread === 1 ? '' : 's'}</p></div>
          <button className="link-btn" onClick={markAll} disabled={noticeBusy}><CheckCheck size={14} /> Mark all read</button>
        </div>
        {notifications.length === 0 ? (
          <EmptyState icon={Bell} title="No updates yet" message="Delivery and billing updates will show here." />
        ) : (
          <div className="portal-notices">
            {notifications.map((n) => (
              <button className={`portal-notice ${n.is_read ? '' : 'unread'}`} key={n.id} onClick={() => markRead(n.id)}>
                <span className="portal-notice-icon"><Clock size={15} /></span>
                <span className="portal-notice-text">
                  <strong>{n.title}</strong>
                  <span>{n.message}</span>
                  <small>{timeAgo(n.created_at)}</small>
                </span>
                {!n.is_read && <span className="unread-dot" />}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
