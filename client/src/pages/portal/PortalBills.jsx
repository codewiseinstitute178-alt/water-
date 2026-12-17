import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ReceiptText, Wallet, Droplets, AlertTriangle, ArrowUpRight } from 'lucide-react';
import { api } from '../../api';
import { Badge, Loader, EmptyState } from '../../components/ui';
import { fmtMoney, fmtNumber, fmtDate, monthLabel } from '../../utils';

export default function PortalBills() {
  const [bills, setBills] = useState(null);
  const [payments, setPayments] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([api('/portal/bills', { portal: true }), api('/portal/payments', { portal: true })])
      .then(([b, p]) => { setBills(b); setPayments(p); })
      .catch((e) => setError(e.message));
  }, []);

  if (error) return <EmptyState icon={ReceiptText} title="Could not load bills" message={error} />;
  if (!bills || !payments) return <Loader label="Loading bills and payments..." />;

  return (
    <div className="portal-page">
      <div className="portal-page-head">
        <div>
          <span className="eyebrow light"><ReceiptText size={14} /> Billing & payments</span>
          <h2>My bills</h2>
          <p>Monthly bills are calculated automatically from your delivered bottles.</p>
        </div>
      </div>

      <div className="portal-stats portal-stats-3">
        <div className="portal-stat-card">
          <span className="portal-stat-icon amber"><AlertTriangle size={20} /></span>
          <div><span>Outstanding balance</span><strong>{fmtMoney(bills.stats.balance)}</strong><small>Across all months</small></div>
        </div>
        <div className="portal-stat-card">
          <span className="portal-stat-icon green"><Wallet size={20} /></span>
          <div><span>Total paid</span><strong>{fmtMoney(bills.stats.paid)}</strong><small>Thank you!</small></div>
        </div>
        <div className="portal-stat-card">
          <span className="portal-stat-icon blue"><Droplets size={20} /></span>
          <div><span>Total billed</span><strong>{fmtMoney(bills.stats.due)}</strong><small>All delivered bottles</small></div>
        </div>
      </div>

      <div className="portal-card">
        <div className="portal-card-head">
          <div><h3>Monthly statements</h3><p>Bill, payments and balance per month</p></div>
          <Link to="/portal/profile" className="link-btn">Contact for payment <ArrowUpRight size={14} /></Link>
        </div>
        {bills.rows.length === 0 ? (
          <EmptyState icon={ReceiptText} title="No bills yet" message="Your monthly bills will appear here." />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Month</th><th>Bottles</th><th>Bill amount</th><th>Paid</th><th>Balance</th><th>Status</th></tr></thead>
              <tbody>
                {bills.rows.map((b) => (
                  <tr key={b.month}>
                    <td><strong>{b.label}</strong></td>
                    <td>{fmtNumber(b.bottles)}</td>
                    <td>{fmtMoney(b.due)}</td>
                    <td className="money-ok">{fmtMoney(b.paid)}</td>
                    <td className={b.balance > 0 ? 'money-danger' : 'money-ok'}>{fmtMoney(b.balance)}</td>
                    <td><Badge status={b.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="portal-card">
        <div className="portal-card-head">
          <div><h3>Payment history</h3><p>Payments recorded by administration</p></div>
        </div>
        {payments.rows.length === 0 ? (
          <EmptyState icon={Wallet} title="No payments recorded" message="Payments received will appear here." />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Receipt</th><th>Date</th><th>Billing month</th><th>Method</th><th>Amount</th><th>Status</th></tr></thead>
              <tbody>
                {payments.rows.map((p) => (
                  <tr key={p.id}>
                    <td><span className="receipt-no">{p.receipt_no}</span></td>
                    <td>{fmtDate(p.payment_date)}</td>
                    <td>{monthLabel(p.period)}</td>
                    <td>{p.method}</td>
                    <td><strong>{fmtMoney(p.amount)}</strong></td>
                    <td><Badge status={p.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="portal-note">
          Payments can be made via Cash, Bank Transfer, Easypaisa, JazzCash or online. Please contact administration for account details and confirmation.
        </div>
      </div>
    </div>
  );
}
