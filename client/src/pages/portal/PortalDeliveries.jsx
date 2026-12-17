import { useEffect, useState } from 'react';
import { Truck, Droplets, PackageOpen, Clock } from 'lucide-react';
import { api } from '../../api';
import { Badge, Loader, EmptyState } from '../../components/ui';
import { fmtNumber, fmtDate } from '../../utils';

export default function PortalDeliveries() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api('/portal/deliveries', { portal: true }).then(setData).catch((e) => setError(e.message));
  }, []);

  if (error) return <EmptyState icon={Truck} title="Could not load deliveries" message={error} />;
  if (!data) return <Loader label="Loading your deliveries..." />;

  return (
    <div className="portal-page">
      <div className="portal-page-head">
        <div>
          <span className="eyebrow light"><Droplets size={14} /> Delivery history</span>
          <h2>My deliveries</h2>
          <p>Every bottle we have delivered to you, with empty bottle returns.</p>
        </div>
      </div>

      <div className="portal-stats portal-stats-3">
        <div className="portal-stat-card">
          <span className="portal-stat-icon blue"><Droplets size={20} /></span>
          <div><span>Total bottles supplied</span><strong>{fmtNumber(data.stats.bottlesSupplied)}</strong><small>All time</small></div>
        </div>
        <div className="portal-stat-card">
          <span className="portal-stat-icon cyan"><PackageOpen size={20} /></span>
          <div><span>Empty bottles with you</span><strong>{fmtNumber(data.stats.emptiesHeld)}</strong><small>Please return on next visit</small></div>
        </div>
        <div className="portal-stat-card">
          <span className="portal-stat-icon green"><Clock size={20} /></span>
          <div><span>Last delivery</span><strong>{data.stats.lastDelivery ? fmtDate(data.stats.lastDelivery) : '—'}</strong><small>Most recent completed</small></div>
        </div>
      </div>

      <div className="portal-card">
        <div className="portal-card-head">
          <div><h3>Delivery records</h3><p>Showing your latest {data.rows.length} entries</p></div>
        </div>
        {data.rows.length === 0 ? (
          <EmptyState icon={Truck} title="No deliveries yet" message="Your first delivery will appear here." />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Date</th><th>Bottles</th><th>Empties returned</th><th>Delivered by</th><th>Status</th></tr></thead>
              <tbody>
                {data.rows.map((d) => (
                  <tr key={d.id}>
                    <td><strong>{fmtDate(d.delivery_date)}</strong></td>
                    <td>{d.qty} bottles</td>
                    <td>{d.empties_returned}</td>
                    <td className="muted">{d.employee_name || 'Delivery team'}</td>
                    <td><Badge status={d.status} /></td>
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
