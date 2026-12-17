import { useEffect, useState } from 'react';
import { UserRound, MapPin, Phone, Mail, MessageSquare, Save, Send, Droplets, CalendarDays, Wallet, KeyRound, LockKeyhole } from 'lucide-react';
import { api } from '../../api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { Badge, Avatar, Loader, EmptyState, Field } from '../../components/ui';
import { fmtDate, fmtMoney, titleCase, isValidMobile } from '../../utils';

export default function PortalProfile() {
  const { customer, loginCustomer } = useAuth();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [business, setBusiness] = useState(null);
  const [form, setForm] = useState({ address: '', area: '', whatsapp: '' });
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [pwd, setPwd] = useState({ current_password: '', new_password: '', confirm: '' });
  const [pwdSaving, setPwdSaving] = useState(false);
  const [pwdError, setPwdError] = useState('');

  const load = () => {
    Promise.all([api('/portal/me', { portal: true }), api('/portal/business', { portal: true })])
      .then(([me, biz]) => {
        setData(me);
        setBusiness(biz);
        setForm({ address: me.customer.address || '', area: me.customer.area || '', whatsapp: me.customer.whatsapp || '' });
      })
      .catch((e) => setError(e.message));
  };
  useEffect(() => { load(); }, []);

  const saveProfile = async (e) => {
    e.preventDefault();
    if (form.whatsapp.trim() && !isValidMobile(form.whatsapp)) {
      toast.error('Enter a valid 11-digit WhatsApp number (e.g. 03001234567)');
      return;
    }
    setSaving(true);
    try {
      const updated = await api('/portal/profile', { method: 'PUT', body: form, portal: true });
      setData((d) => ({ ...d, customer: updated }));
      toast.success('Profile updated successfully');
    } catch (err) { toast.error(err.message); }
    finally { setSaving(false); }
  };

  const changePassword = async (e) => {
    e.preventDefault();
    setPwdError('');
    if (!pwd.current_password) { setPwdError('Enter your current password'); return; }
    if (pwd.new_password.length < 6) { setPwdError('New password must be at least 6 characters'); return; }
    if (pwd.new_password !== pwd.confirm) { setPwdError('New passwords do not match'); return; }
    setPwdSaving(true);
    try {
      await api('/portal/password', { method: 'PUT', body: { current_password: pwd.current_password, new_password: pwd.new_password }, portal: true });
      toast.success('Password updated successfully');
      setPwd({ current_password: '', new_password: '', confirm: '' });
    } catch (err) { setPwdError(err.message); }
    finally { setPwdSaving(false); }
  };

  const sendMessage = async (e) => {
    e.preventDefault();
    if (!message.trim()) { toast.error('Please write a message'); return; }
    setSending(true);
    try {
      await api('/portal/contact', { method: 'POST', body: { message }, portal: true });
      toast.success('Message sent to administration');
      setMessage('');
    } catch (err) { toast.error(err.message); }
    finally { setSending(false); }
  };

  if (error) return <EmptyState icon={UserRound} title="Could not load profile" message={error} />;
  if (!data || !business) return <Loader label="Loading your profile..." />;

  const c = data.customer;
  const waDigits = String(business.phone || '').replace(/\D/g, '');

  return (
    <div className="portal-page">
      <div className="portal-page-head">
        <div>
          <span className="eyebrow light"><UserRound size={14} /> Account</span>
          <h2>My profile</h2>
          <p>Keep your contact and delivery details up to date.</p>
        </div>
      </div>

      <div className="portal-profile-grid">
        <div className="portal-card profile-hero-card">
          <Avatar name={c.name} size="xl" />
          <h3>{c.name}</h3>
          <p>{c.code} · {titleCase(c.status)} account</p>
          <div className="profile-hero-tags">
            <span><MapPin size={14} /> {c.area || 'No area'}</span>
            <span><CalendarDays size={14} /> Joined {fmtDate(c.joined_at)}</span>
          </div>
          <div className="profile-hero-stats">
            <div><span>Bottles supplied</span><strong>{data.stats.bottlesSupplied}</strong></div>
            <div><span>Outstanding</span><strong>{fmtMoney(data.stats.balance)}</strong></div>
          </div>
          <div className="profile-hero-contact">
            <span><Phone size={14} /> {c.mobile}</span>
            <span><Mail size={14} /> {business.email || 'Contact via phone'}</span>
          </div>
          {(waDigits || business.phone) && (
            <div className="profile-actions">
              {business.phone && <a className="btn btn-soft btn-sm" href={`tel:${business.phone}`}><Phone size={14} /> Call us</a>}
              {waDigits && <a className="btn btn-primary btn-sm" href={`https://wa.me/${waDigits}`} target="_blank" rel="noreferrer"><MessageSquare size={14} /> WhatsApp</a>}
            </div>
          )}
        </div>

        <form className="portal-card" onSubmit={saveProfile}>
          <div className="portal-card-head">
            <div><h3>Delivery details</h3><p>Used for your water deliveries</p></div>
            <span className="portal-list-icon blue"><Droplets size={18} /></span>
          </div>
          <div className="portal-form">
            <Field label="Home address" className="span-2">
              <input className="input" value={form.address} onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))} placeholder="House, street, city" />
            </Field>
            <Field label="Area / location">
              <input className="input" value={form.area} onChange={(e) => setForm((f) => ({ ...f, area: e.target.value }))} />
            </Field>
            <Field label="WhatsApp number">
              <input className="input" value={form.whatsapp} onChange={(e) => setForm((f) => ({ ...f, whatsapp: e.target.value }))} />
            </Field>
            <div className="portal-account-info span-2">
              <div><span>Bottle price</span><strong>{fmtMoney(c.bottle_price)} / bottle</strong></div>
              <div><span>Usual quantity</span><strong>{c.bottles_required} bottles</strong></div>
              <div><span>Account status</span><Badge status={c.status} /></div>
            </div>
            <button className="btn btn-primary" type="submit" disabled={saving}><Save size={16} /> {saving ? 'Saving...' : 'Save profile'}</button>
          </div>
        </form>
      </div>

      <div className="portal-card">
        <div className="portal-card-head">
          <div><h3><KeyRound size={17} /> Change password</h3><p>Use at least 6 characters. You stay signed in after the change.</p></div>
          <span className="portal-list-icon amber"><LockKeyhole size={18} /></span>
        </div>
        <form className="portal-form" onSubmit={changePassword}>
          <Field label="Current password" required>
            <input className="input" type="password" value={pwd.current_password} onChange={(e) => setPwd((p) => ({ ...p, current_password: e.target.value }))} autoComplete="current-password" />
          </Field>
          <Field label="New password" required hint="At least 6 characters">
            <input className="input" type="password" value={pwd.new_password} onChange={(e) => setPwd((p) => ({ ...p, new_password: e.target.value }))} autoComplete="new-password" />
          </Field>
          <Field label="Confirm new password" required>
            <input className="input" type="password" value={pwd.confirm} onChange={(e) => setPwd((p) => ({ ...p, confirm: e.target.value }))} autoComplete="new-password" />
          </Field>
          {pwdError && <div className="form-error">{pwdError}</div>}
          <button className="btn btn-primary" type="submit" disabled={pwdSaving}><LockKeyhole size={16} /> {pwdSaving ? 'Updating...' : 'Update password'}</button>
        </form>
      </div>

      <div className="portal-card">
        <div className="portal-card-head">
          <div><h3><MessageSquare size={17} /> Contact administration</h3><p>Questions about deliveries, bills or payments? Send us a message.</p></div>
        </div>
        <form className="portal-contact-form" onSubmit={sendMessage}>
          <textarea className="textarea" rows="4" value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Write your message here..." />
          <div className="portal-contact-actions">
            <span className="muted small">Administration will see your name and customer ID with this message.</span>
            <button className="btn btn-primary" type="submit" disabled={sending}><Send size={16} /> {sending ? 'Sending...' : 'Send message'}</button>
          </div>
        </form>
      </div>
    </div>
  );
}
