import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Building2, ShieldCheck, Users, Database, Plus, Trash2, Pencil, Download,
  KeyRound, LockKeyhole, Save, RefreshCw, HardDriveDownload, UserCheck, Ban, CheckCircle2,
  QrCode, Copy, Smartphone
} from 'lucide-react';
import { api, download } from '../api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import {
  Badge, Avatar, ConfirmDialog, Field, Loader, Modal, Tabs
} from '../components/ui';
import { fmtDateTime, fmtDate, titleCase } from '../utils';

export default function Settings() {
  const { admin, logoutAdmin } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const isAdmin = admin?.role === 'admin';
  const [tab, setTab] = useState('business');

  const [settings, setSettings] = useState(null);
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);

  const [team, setTeam] = useState([]);
  const [teamLoading, setTeamLoading] = useState(false);
  const [memberOpen, setMemberOpen] = useState(false);
  const [memberForm, setMemberForm] = useState({ name: '', email: '', phone: '', role: 'staff', password: '' });
  const [memberSaving, setMemberSaving] = useState(false);
  const [memberError, setMemberError] = useState('');
  const [deleteMember, setDeleteMember] = useState(null);
  const [memberBusy, setMemberBusy] = useState(false);
  const [passwordMember, setPasswordMember] = useState(null);
  const [memberPwd, setMemberPwd] = useState({ password: '', confirm: '' });
  const [memberPwdError, setMemberPwdError] = useState('');
  const [memberPwdBusy, setMemberPwdBusy] = useState(false);

  const [pwdForm, setPwdForm] = useState({ current_password: '', new_password: '', confirm: '' });
  const [pwdSaving, setPwdSaving] = useState(false);
  const [pwdError, setPwdError] = useState('');

  const [backups, setBackups] = useState([]);
  const [backupLoading, setBackupLoading] = useState(false);
  const [backupBusy, setBackupBusy] = useState('');
  const [restoreTarget, setRestoreTarget] = useState(null);
  const [restoreBusy, setRestoreBusy] = useState(false);
  const [demoConfirm, setDemoConfirm] = useState(false);
  const [demoBusy, setDemoBusy] = useState(false);

  const [access, setAccess] = useState(null);
  const [accessBase, setAccessBase] = useState('');
  const [qr, setQr] = useState({ portal: '', admin: '' });
  const [copied, setCopied] = useState('');

  const loadSettings = () => {
    api('/settings').then((d) => {
      setSettings(d);
      setForm({
        name: d.business.name || '', tagline: d.business.tagline || '', phone: d.business.phone || '',
        email: d.business.email || '', address: d.business.address || '', city: d.business.city || '',
        currency_symbol: d.business.currency_symbol || 'Rs',
        low_stock_threshold: d.low_stock_threshold, default_bottle_price: d.default_bottle_price,
        registration_approval: d.registration_approval !== false
      });
    }).catch((e) => toast.error(e.message));
  };

  const loadTeam = () => {
    setTeamLoading(true);
    api('/auth/team').then(setTeam).catch((e) => toast.error(e.message)).finally(() => setTeamLoading(false));
  };

  const loadBackups = () => {
    setBackupLoading(true);
    api('/settings/backups').then(setBackups).catch((e) => toast.error(e.message)).finally(() => setBackupLoading(false));
  };

  useEffect(() => { loadSettings(); }, []);
  useEffect(() => { if (tab === 'team' && isAdmin) loadTeam(); }, [tab, isAdmin]);
  useEffect(() => { if (tab === 'backups' && isAdmin) loadBackups(); }, [tab, isAdmin]);
  useEffect(() => {
    if (tab !== 'access' || !isAdmin) return;
    api('/settings/access').then((d) => {
      setAccess(d);
      setAccessBase((prev) => prev || d.lan_urls[0]?.url || `http://${d.current_host}`);
    }).catch((e) => toast.error(e.message));
  }, [tab, isAdmin]);
  useEffect(() => {
    if (!access || !accessBase) return;
    let alive = true;
    (async () => {
      const { default: QRCodeLib } = await import('qrcode');
      const opts = { width: 360, margin: 2, color: { dark: '#0B3B8C', light: '#FFFFFF' } };
      const [portal, adminQr] = await Promise.all([
        QRCodeLib.toDataURL(accessBase + access.portal_path, opts),
        QRCodeLib.toDataURL(accessBase + access.admin_path, opts)
      ]);
      if (alive) setQr({ portal, admin: adminQr });
    })().catch(() => {});
    return () => { alive = false; };
  }, [access, accessBase]);

  const setField = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const saveBusiness = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api('/settings', {
        method: 'PUT',
        body: {
          business: {
            name: form.name, tagline: form.tagline, phone: form.phone, email: form.email,
            address: form.address, city: form.city, currency: 'PKR', currency_symbol: form.currency_symbol
          },
          low_stock_threshold: Number(form.low_stock_threshold),
          default_bottle_price: Number(form.default_bottle_price),
          registration_approval: form.registration_approval !== false
        }
      });
      setSettings(res);
      toast.success('Business settings saved');
    } catch (err) { toast.error(err.message); }
    finally { setSaving(false); }
  };

  const changePassword = async (e) => {
    e.preventDefault();
    setPwdError('');
    if (pwdForm.new_password.length < 8) { setPwdError('New password must be at least 8 characters'); return; }
    if (pwdForm.new_password !== pwdForm.confirm) { setPwdError('New passwords do not match'); return; }
    setPwdSaving(true);
    try {
      await api('/auth/change-password', { method: 'POST', body: { current_password: pwdForm.current_password, new_password: pwdForm.new_password } });
      toast.success('Password changed successfully');
      setPwdForm({ current_password: '', new_password: '', confirm: '' });
    } catch (err) { setPwdError(err.message); }
    finally { setPwdSaving(false); }
  };

  const addMember = async (e) => {
    e.preventDefault();
    setMemberError('');
    if (!memberForm.name || !memberForm.email || !memberForm.password) { setMemberError('Name, email and password are required'); return; }
    if (memberForm.password.length < 8) { setMemberError('Password must be at least 8 characters'); return; }
    setMemberSaving(true);
    try {
      await api('/auth/team', { method: 'POST', body: memberForm });
      toast.success('Team member added');
      setMemberOpen(false);
      setMemberForm({ name: '', email: '', phone: '', role: 'staff', password: '' });
      loadTeam();
    } catch (err) { setMemberError(err.message); }
    finally { setMemberSaving(false); }
  };

  const toggleMember = async (member) => {
    setMemberBusy(true);
    try {
      await api(`/auth/team/${member.id}`, { method: 'PUT', body: { status: member.status === 'active' ? 'blocked' : 'active' } });
      toast.success(`Member ${member.status === 'active' ? 'blocked' : 'activated'}`);
      loadTeam();
    } catch (err) { toast.error(err.message); }
    finally { setMemberBusy(false); }
  };

  const removeMember = async () => {
    if (!deleteMember) return;
    setMemberBusy(true);
    try {
      await api(`/auth/team/${deleteMember.id}`, { method: 'DELETE' });
      toast.success('Team member removed');
      setDeleteMember(null);
      loadTeam();
    } catch (err) { toast.error(err.message); }
    finally { setMemberBusy(false); }
  };

  const openMemberPassword = (m) => {
    setPasswordMember(m);
    setMemberPwd({ password: '', confirm: '' });
    setMemberPwdError('');
  };

  const saveMemberPassword = async (e) => {
    e.preventDefault();
    setMemberPwdError('');
    if (memberPwd.password.length < 8) { setMemberPwdError('Password must be at least 8 characters'); return; }
    if (memberPwd.password !== memberPwd.confirm) { setMemberPwdError('Passwords do not match'); return; }
    setMemberPwdBusy(true);
    try {
      await api(`/auth/team/${passwordMember.id}`, { method: 'PUT', body: { password: memberPwd.password } });
      toast.success(`Password updated for ${passwordMember.name}`);
      setPasswordMember(null);
      loadTeam();
    } catch (err) { setMemberPwdError(err.message); }
    finally { setMemberPwdBusy(false); }
  };

  const downloadBackup = async () => {
    setBackupBusy('current');
    try {
      await download('/settings/backup', { fallbackName: `water-backup-${new Date().toISOString().slice(0, 10)}.db` });
      toast.success('Database backup downloaded');
      loadBackups();
    } catch (err) { toast.error(err.message); }
    finally { setBackupBusy(''); }
  };

  const downloadArchive = async (file) => {
    setBackupBusy(file);
    try {
      await download(`/settings/backups/${file}`, { fallbackName: file });
      toast.success('Backup downloaded');
    } catch (err) { toast.error(err.message); }
    finally { setBackupBusy(''); }
  };

  const restoreBackup = async () => {
    if (!restoreTarget) return;
    setRestoreBusy(true);
    try {
      const res = await api('/settings/backups/restore', { method: 'POST', body: { file: restoreTarget.name } });
      toast.success(`${res.message}. Please sign in again.`);
      setRestoreTarget(null);
      logoutAdmin();
      navigate('/login');
    } catch (err) { toast.error(err.message); }
    finally { setRestoreBusy(false); }
  };

  const clearDemo = async () => {
    setDemoBusy(true);
    try {
      const res = await api('/settings/clear-demo', { method: 'POST', body: {} });
      toast.success(res.message);
      setDemoConfirm(false);
      loadBackups();
    } catch (err) { toast.error(err.message); }
    finally { setDemoBusy(false); }
  };

  const copyLink = (text, key) => {
    const done = () => {
      setCopied(key);
      toast.success('Link copied');
      setTimeout(() => setCopied(''), 1500);
    };
    const fallback = () => {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); done(); } catch { toast.error('Could not copy — type the link manually'); }
      ta.remove();
    };
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(fallback);
    } else fallback();
  };

  const accessBases = access ? [
    ...(access.lan_urls || []).map((u) => ({ label: `Wi-Fi (${u.ip})`, url: u.url })),
    { label: 'This computer', url: `http://${access.current_host}` }
  ] : [];

  const tabs = [
    { key: 'business', label: 'Business', icon: Building2 },
    { key: 'security', label: 'Security', icon: ShieldCheck },
    ...(isAdmin ? [
      { key: 'team', label: 'Team & Roles', icon: Users },
      { key: 'access', label: 'Mobile & QR', icon: QrCode },
      { key: 'backups', label: 'Backups', icon: Database }
    ] : [])
  ];

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h2 className="page-title">System settings</h2>
          <p className="page-sub">Configure your business profile, security and access control.</p>
        </div>
      </div>

      <Tabs tabs={tabs} value={tab} onChange={setTab} />

      {tab === 'business' && (!form ? <Loader label="Loading settings..." /> : (
        <div className="settings-layout">
          <form className="card" onSubmit={saveBusiness}>
            <div className="card-head">
              <div><h3>Business profile</h3><p>Appears on receipts, reports and the customer portal</p></div>
            </div>
            <div className="form-grid">
              <Field label="Business name" required>
                <input className="input" value={form.name} onChange={setField('name')} disabled={!isAdmin} />
              </Field>
              <Field label="Tagline">
                <input className="input" value={form.tagline} onChange={setField('tagline')} disabled={!isAdmin} />
              </Field>
              <Field label="Phone number">
                <input className="input" value={form.phone} onChange={setField('phone')} disabled={!isAdmin} />
              </Field>
              <Field label="Email address">
                <input className="input" type="email" value={form.email} onChange={setField('email')} disabled={!isAdmin} />
              </Field>
              <Field label="Street address" className="span-2">
                <input className="input" value={form.address} onChange={setField('address')} disabled={!isAdmin} />
              </Field>
              <Field label="City">
                <input className="input" value={form.city} onChange={setField('city')} disabled={!isAdmin} />
              </Field>
              <Field label="Currency symbol">
                <input className="input" value={form.currency_symbol} onChange={setField('currency_symbol')} disabled={!isAdmin} />
              </Field>
              <Field label="Default bottle price (Rs)" hint="Used when adding new customers">
                <input className="input" type="number" min="1" value={form.default_bottle_price} onChange={setField('default_bottle_price')} disabled={!isAdmin} />
              </Field>
              <Field label="Low stock threshold (bottles)" hint="Show alerts below this level">
                <input className="input" type="number" min="0" value={form.low_stock_threshold} onChange={setField('low_stock_threshold')} disabled={!isAdmin} />
              </Field>
              <Field label="New portal registrations" hint="Pending sign-ups appear on the Approvals page">
                <select className="select" value={form.registration_approval ? 'yes' : 'no'} onChange={(e) => setForm((f) => ({ ...f, registration_approval: e.target.value === 'yes' }))} disabled={!isAdmin}>
                  <option value="yes">Need admin approval</option>
                  <option value="no">Activate immediately</option>
                </select>
              </Field>
            </div>
            {isAdmin && (
              <div className="form-actions">
                <button className="btn btn-primary" type="submit" disabled={saving}><Save size={16} /> {saving ? 'Saving...' : 'Save changes'}</button>
              </div>
            )}
          </form>

          <div className="settings-side">
            <div className="card profile-summary">
              <span className="card-icon tone-blue"><Building2 size={20} /></span>
              <h3>{settings?.business.name}</h3>
              <p>{settings?.business.tagline}</p>
              <div className="profile-summary-rows">
                <div><span>Phone</span><strong>{settings?.business.phone || '—'}</strong></div>
                <div><span>Email</span><strong>{settings?.business.email || '—'}</strong></div>
                <div><span>Location</span><strong>{settings?.business.city || '—'}</strong></div>
                <div><span>Currency</span><strong>{settings?.business.currency} ({settings?.business.currency_symbol})</strong></div>
              </div>
            </div>
            <div className="card">
              <div className="card-head"><div><h3>How it works</h3></div></div>
              <ul className="info-list">
                <li>Business details are printed on payment receipts and PDF reports.</li>
                <li>The customer portal displays your name, phone and address.</li>
                <li>Default bottle price is applied when creating new customers.</li>
                <li>Low stock alerts use the threshold set here.</li>
              </ul>
            </div>
          </div>
        </div>
      ))}

      {tab === 'security' && (
        <div className="settings-layout">
          <form className="card" onSubmit={changePassword}>
            <div className="card-head">
              <div><h3>Change your password</h3><p>Update the password for {admin?.email}</p></div>
              <span className="card-icon tone-blue"><KeyRound size={18} /></span>
            </div>
            <div className="form-grid">
              <Field label="Current password" required className="span-2">
                <input className="input" type="password" value={pwdForm.current_password} onChange={(e) => setPwdForm((f) => ({ ...f, current_password: e.target.value }))} autoComplete="current-password" />
              </Field>
              <Field label="New password" required hint="At least 8 characters">
                <input className="input" type="password" value={pwdForm.new_password} onChange={(e) => setPwdForm((f) => ({ ...f, new_password: e.target.value }))} autoComplete="new-password" />
              </Field>
              <Field label="Confirm new password" required>
                <input className="input" type="password" value={pwdForm.confirm} onChange={(e) => setPwdForm((f) => ({ ...f, confirm: e.target.value }))} autoComplete="new-password" />
              </Field>
              {pwdError && <div className="form-error span-2">{pwdError}</div>}
            </div>
            <div className="form-actions">
              <button className="btn btn-primary" type="submit" disabled={pwdSaving}><LockKeyhole size={16} /> {pwdSaving ? 'Updating...' : 'Update password'}</button>
            </div>
          </form>

          <div className="settings-side">
            <div className="card">
              <div className="card-head"><div><h3>Security overview</h3><p>Protection built into the platform</p></div></div>
              <div className="security-list">
                <div><span className="security-icon"><ShieldCheck size={17} /></span><div><strong>Password encryption</strong><p>All passwords are hashed with bcrypt — never stored as plain text.</p></div></div>
                <div><span className="security-icon"><LockKeyhole size={17} /></span><div><strong>Secure sessions</strong><p>JWT authentication with expiry and role claims.</p></div></div>
                <div><span className="security-icon"><Users size={17} /></span><div><strong>Role-based access</strong><p>Administrators and staff have separate permissions.</p></div></div>
                <div><span className="security-icon"><Database size={17} /></span><div><strong>Database backups</strong><p>Automatic daily backups with manual download available.</p></div></div>
                <div><span className="security-icon"><CheckCircle2 size={17} /></span><div><strong>Activity audit trail</strong><p>Every sensitive action is recorded in the activity log.</p></div></div>
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'access' && isAdmin && (!access ? <Loader label="Loading access details..." /> : (
        <div className="settings-layout">
          <div className="card">
            <div className="card-head">
              <div><h3>Scan to open on your phone</h3><p>Keep the phone on the same Wi-Fi as this computer</p></div>
              <span className="card-icon tone-blue"><QrCode size={18} /></span>
            </div>
            <div className="qr-base-row">
              <Field label="Server address">
                <select className="select" value={accessBase} onChange={(e) => setAccessBase(e.target.value)}>
                  {accessBases.map((b) => (
                    <option key={b.url} value={b.url}>{b.label} — {b.url}</option>
                  ))}
                </select>
              </Field>
            </div>
            {(accessBase.includes('localhost') || accessBase.includes('127.0.0.1')) && (
              <p className="form-error">Phones cannot open "localhost". Select a Wi-Fi address above.</p>
            )}
            <div className="qr-grid">
              <div className="qr-card">
                <span className="qr-badge tone-cyan"><Smartphone size={15} /> Customer portal</span>
                {qr.portal ? <img src={qr.portal} alt="Customer portal QR code" /> : <Loader label="Generating..." />}
                <p className="qr-url">{accessBase}{access.portal_path}</p>
                <button className="btn btn-soft btn-sm btn-block" onClick={() => copyLink(accessBase + access.portal_path, 'portal')}>
                  {copied === 'portal' ? <><CheckCircle2 size={14} /> Copied</> : <><Copy size={14} /> Copy link</>}
                </button>
              </div>
              <div className="qr-card">
                <span className="qr-badge tone-blue"><ShieldCheck size={15} /> Admin panel</span>
                {qr.admin ? <img src={qr.admin} alt="Admin panel QR code" /> : <Loader label="Generating..." />}
                <p className="qr-url">{accessBase}{access.admin_path}</p>
                <button className="btn btn-soft btn-sm btn-block" onClick={() => copyLink(accessBase + access.admin_path, 'admin')}>
                  {copied === 'admin' ? <><CheckCircle2 size={14} /> Copied</> : <><Copy size={14} /> Copy link</>}
                </button>
              </div>
            </div>
          </div>
          <div className="settings-side">
            <div className="card">
              <div className="card-head"><div><h3>Install on phone</h3><p>Works like a normal app</p></div></div>
              <ol className="info-list info-steps">
                <li>On this computer, open http://localhost:5000 in Chrome or Edge and click Install in the address bar. The app opens from the desktop.</li>
                <li>On the phone, connect to the same Wi-Fi as this computer and scan the QR code above.</li>
                <li>For a full app install on Android, open an HTTPS link in Chrome and choose Install app. Without HTTPS, use Add to Home screen.</li>
                <li>The app opens without internet. Data loads while this computer's server is running on the same Wi-Fi.</li>
              </ol>
            </div>
            <div className="card">
              <div className="card-head"><div><h3>Passwords</h3><p>Admin access stays protected</p></div></div>
              <ul className="info-list">
                <li>Change your own password in the Security tab.</li>
                <li>Admins can reset any team member's password from Team & Roles.</li>
              </ul>
            </div>
          </div>
        </div>
      ))}

      {tab === 'team' && isAdmin && (
        <div className="card">
          <div className="card-head">
            <div><h3>Team & access control</h3><p>Administrators have full access; staff manage day-to-day operations.</p></div>
            <button className="btn btn-primary btn-sm" onClick={() => { setMemberForm({ name: '', email: '', phone: '', role: 'staff', password: '' }); setMemberError(''); setMemberOpen(true); }}><Plus size={15} /> Add member</button>
          </div>
          {teamLoading ? <Loader label="Loading team..." /> : (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Member</th><th>Role</th><th>Phone</th><th>Status</th><th>Joined</th><th className="th-actions">Actions</th></tr></thead>
                <tbody>
                  {team.map((m) => (
                    <tr key={m.id}>
                      <td>
                        <div className="cell-person">
                          <Avatar name={m.name} size="sm" />
                          <div><strong>{m.name}{m.id === admin.id ? ' (you)' : ''}</strong><span>{m.email}</span></div>
                        </div>
                      </td>
                      <td><Badge status={m.role === 'admin' ? 'processing' : 'active'} label={titleCase(m.role)} /></td>
                      <td className="muted">{m.phone || '—'}</td>
                      <td><Badge status={m.status} /></td>
                      <td className="muted">{fmtDate(m.created_at?.slice(0, 10))}</td>
                      <td>
                        <div className="row-actions">
                          {m.id !== admin.id && (
                            <>
                              <button className="btn btn-xs btn-soft" disabled={memberBusy} onClick={() => toggleMember(m)}>
                                {m.status === 'active' ? <><Ban size={13} /> Block</> : <><UserCheck size={13} /> Activate</>}
                              </button>
                              <button className="icon-btn" title="Change password" onClick={() => openMemberPassword(m)}><KeyRound size={16} /></button>
                              <button className="icon-btn danger" title="Remove member" onClick={() => setDeleteMember(m)}><Trash2 size={16} /></button>
                            </>
                          )}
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

      {tab === 'backups' && isAdmin && (
        <div className="settings-layout">
          <div className="card">
            <div className="card-head">
              <div><h3>Database backups</h3><p>Automatic daily backups are kept for the last 7 days</p></div>
              <button className="btn btn-primary btn-sm" onClick={downloadBackup} disabled={backupBusy === 'current'}><HardDriveDownload size={15} /> {backupBusy === 'current' ? 'Preparing...' : 'Download current database'}</button>
            </div>
            {backupLoading ? <Loader label="Loading backups..." /> : backups.length === 0 ? (
              <p className="confirm-text">No automatic backups found yet. Download the current database to create a snapshot.</p>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Backup file</th><th>Created</th><th>Size</th><th className="th-actions">Actions</th></tr></thead>
                  <tbody>
                    {backups.map((b) => (
                      <tr key={b.name}>
                        <td><strong>{b.name}</strong></td>
                        <td>{fmtDateTime(b.created_at)}</td>
                        <td>{Math.max(1, Math.round(b.size / 1024))} KB</td>
                        <td>
                          <div className="row-actions">
                            <button className="btn btn-xs btn-soft" onClick={() => downloadArchive(b.name)} disabled={backupBusy === b.name}><Download size={13} /> {backupBusy === b.name ? '...' : 'Download'}</button>
                            <button className="btn btn-xs btn-ghost danger" onClick={() => setRestoreTarget(b)}><RefreshCw size={13} /> Restore</button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
          <div className="settings-side">
            <div className="card">
              <div className="card-head"><div><h3>Backup guidance</h3></div></div>
              <ul className="info-list">
                <li>A checkpointed copy of the SQLite database is created automatically every 24 hours.</li>
                <li>Only the seven most recent automatic backups are retained.</li>
                <li>Download a fresh copy before major changes.</li>
                <li>Use Restore to replace all current data with a backup. A safety copy is saved first and you must sign in again.</li>
              </ul>
            </div>
            <div className="card">
              <div className="card-head"><div><h3>Demo data</h3><p>Remove the 10 sample customers and their records</p></div></div>
              <p className="confirm-text">This removes the demo customers, deliveries, payments and orders. Your own customers stay. Stock levels are not changed.</p>
              <button className="btn btn-danger btn-sm" onClick={() => setDemoConfirm(true)}><Trash2 size={14} /> Remove demo data</button>
            </div>
          </div>
        </div>
      )}

      <Modal
        open={memberOpen}
        onClose={() => setMemberOpen(false)}
        title="Add team member"
        subtitle="Staff can manage customers, deliveries, payments and reports"
        footer={(
          <>
            <button className="btn btn-ghost" onClick={() => setMemberOpen(false)}>Cancel</button>
            <button className="btn btn-primary" onClick={addMember} disabled={memberSaving}>{memberSaving ? 'Adding...' : 'Add member'}</button>
          </>
        )}
      >
        <form onSubmit={addMember} className="form-grid">
          <Field label="Full name" required>
            <input className="input" value={memberForm.name} onChange={(e) => setMemberForm((f) => ({ ...f, name: e.target.value }))} />
          </Field>
          <Field label="Email address" required>
            <input className="input" type="email" value={memberForm.email} onChange={(e) => setMemberForm((f) => ({ ...f, email: e.target.value }))} />
          </Field>
          <Field label="Phone">
            <input className="input" value={memberForm.phone} onChange={(e) => setMemberForm((f) => ({ ...f, phone: e.target.value }))} />
          </Field>
          <Field label="Role">
            <select className="select" value={memberForm.role} onChange={(e) => setMemberForm((f) => ({ ...f, role: e.target.value }))}>
              <option value="staff">Staff</option>
              <option value="admin">Administrator</option>
            </select>
          </Field>
          <Field label="Temporary password" required hint="At least 8 characters" className="span-2">
            <input className="input" type="text" value={memberForm.password} onChange={(e) => setMemberForm((f) => ({ ...f, password: e.target.value }))} />
          </Field>
          {memberError && <div className="form-error span-2">{memberError}</div>}
        </form>
      </Modal>

      <ConfirmDialog
        open={!!restoreTarget}
        onClose={() => !restoreBusy && setRestoreTarget(null)}
        onConfirm={restoreBackup}
        title="Restore this backup?"
        message={restoreTarget ? `All current data will be replaced by ${restoreTarget.name}. A safety copy is saved first. You must sign in again after restore.` : ''}
        confirmLabel="Restore backup"
        busy={restoreBusy}
      />

      <ConfirmDialog
        open={demoConfirm}
        onClose={() => !demoBusy && setDemoConfirm(false)}
        onConfirm={clearDemo}
        title="Remove demo data?"
        message="The 10 demo customers and all their deliveries, payments and orders will be deleted. This cannot be undone."
        confirmLabel="Remove demo data"
        busy={demoBusy}
      />

      <ConfirmDialog
        open={!!deleteMember}
        onClose={() => setDeleteMember(null)}
        onConfirm={removeMember}
        title="Remove team member?"
        message={deleteMember ? `${deleteMember.name} (${deleteMember.email}) will lose access to the admin panel.` : ''}
        confirmLabel="Remove member"
        busy={memberBusy}
      />

      <Modal
        open={!!passwordMember}
        onClose={() => setPasswordMember(null)}
        title="Change member password"
        subtitle={passwordMember ? `Set a new password for ${passwordMember.name} (${passwordMember.email})` : ''}
        footer={(
          <>
            <button className="btn btn-ghost" onClick={() => setPasswordMember(null)}>Cancel</button>
            <button className="btn btn-primary" onClick={saveMemberPassword} disabled={memberPwdBusy}>{memberPwdBusy ? 'Updating...' : 'Update password'}</button>
          </>
        )}
      >
        <form onSubmit={saveMemberPassword} className="form-grid">
          <Field label="New password" required hint="At least 8 characters">
            <input className="input" type="text" value={memberPwd.password} onChange={(e) => setMemberPwd((f) => ({ ...f, password: e.target.value }))} autoComplete="new-password" />
          </Field>
          <Field label="Confirm password" required>
            <input className="input" type="text" value={memberPwd.confirm} onChange={(e) => setMemberPwd((f) => ({ ...f, confirm: e.target.value }))} autoComplete="new-password" />
          </Field>
          {memberPwdError && <div className="form-error span-2">{memberPwdError}</div>}
        </form>
      </Modal>
    </div>
  );
}
