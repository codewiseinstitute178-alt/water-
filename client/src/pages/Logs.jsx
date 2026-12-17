import { useEffect, useState } from 'react';
import { History, RefreshCw } from 'lucide-react';
import { api } from '../api';
import { useToast } from '../context/ToastContext';
import { Avatar, EmptyState, Loader, SearchInput, Badge } from '../components/ui';
import { fmtDateTime, titleCase } from '../utils';

export default function Logs() {
  const toast = useToast();
  const [rows, setRows] = useState([]);
  const [entities, setEntities] = useState([]);
  const [search, setSearch] = useState('');
  const [entity, setEntity] = useState('');
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (search) params.set('search', search);
    if (entity) params.set('entity', entity);
    api(`/logs?${params.toString()}`)
      .then((d) => { setRows(d.rows); setEntities(d.entities); })
      .catch((e) => toast.error(e.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    const timer = setTimeout(load, 280);
    return () => clearTimeout(timer);
  }, [search, entity]);

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h2 className="page-title">Activity logs</h2>
          <p className="page-sub">Complete audit trail of sensitive actions across the system.</p>
        </div>
        <div className="head-actions">
          <button className="btn btn-ghost" onClick={load}><RefreshCw size={16} /> Refresh</button>
        </div>
      </div>

      <div className="card">
        <div className="toolbar toolbar-wrap">
          <div className="toolbar-left toolbar-wrap">
            <SearchInput value={search} onChange={setSearch} placeholder="Search actions, details or admin..." onSubmit={load} />
            <select className="select select-sm" value={entity} onChange={(e) => setEntity(e.target.value)}>
              <option value="">All modules</option>
              {entities.map((e) => <option key={e} value={e}>{titleCase(e)}</option>)}
            </select>
          </div>
          <span className="chip subtle"><History size={14} /> {rows.length} entries</span>
        </div>

        {loading ? <Loader label="Loading activity..." /> : rows.length === 0 ? (
          <EmptyState icon={History} title="No activity found" message="System actions will be recorded here." />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Date & time</th><th>User</th><th>Action</th><th>Module</th><th>Details</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td className="muted nowrap">{fmtDateTime(r.created_at)}</td>
                    <td>
                      {r.admin_name ? (
                        <div className="cell-person">
                          <Avatar name={r.admin_name} size="sm" />
                          <div><strong>{r.admin_name}</strong><span>{titleCase(r.admin_role || 'admin')}</span></div>
                        </div>
                      ) : <span className="muted">Customer / System</span>}
                    </td>
                    <td><span className="log-action">{r.action}</span></td>
                    <td>{r.entity ? <Badge status="processing" label={titleCase(r.entity)} /> : '—'}</td>
                    <td>{r.details || '—'}</td>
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
