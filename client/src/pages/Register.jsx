import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import {
  Droplet, ShieldCheck, Sparkles, Eye, EyeOff, ArrowRight, Mail, LockKeyhole,
  Phone, User, MapPin, Home
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { isValidMobile } from '../utils';

export default function Register() {
  const { customer, registerCustomer } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', mobile: '', area: '', address: '', password: '', confirm: '' });
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (customer) return <Navigate to="/portal" replace />;

  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (!form.name.trim()) return setError('Enter your full name');
    if (!isValidMobile(form.mobile)) return setError('Enter a valid 11-digit mobile number (e.g. 03001234567)');
    if (form.password.length < 6) return setError('Password must be at least 6 characters');
    if (form.password !== form.confirm) return setError('Passwords do not match');
    setBusy(true);
    try {
      const res = await registerCustomer({
        name: form.name.trim(),
        mobile: form.mobile.trim(),
        area: form.area.trim(),
        address: form.address.trim(),
        password: form.password
      });
      if (res.pending) {
        toast.success('Account created. An administrator will approve it before you can sign in.');
        navigate('/portal/login');
        return;
      }
      toast.success('Account created. Welcome!');
      navigate('/portal');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login-page login-portal">
      <div className="login-art">
        <div className="login-bubbles" aria-hidden="true"><span /><span /><span /><span /><span /></div>
        <div className="login-art-inner">
          <div className="login-brand">
            <span className="brand-logo"><Droplet size={22} fill="currentColor" /></span>
            <div>
              <strong>Water Supply</strong>
              <span>MANAGER</span>
            </div>
          </div>
          <div className="login-copy">
            <span className="eyebrow"><Sparkles size={14} /> Customer portal</span>
            <h1>Create your<br />account.</h1>
            <p>Sign up once to track deliveries, view your monthly bills and order fresh water anytime.</p>
          </div>
        </div>
        <svg className="login-wave" viewBox="0 0 1440 260" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0,160 C240,240 480,60 720,120 C960,180 1200,60 1440,140 L1440,260 L0,260 Z" fill="rgba(56,189,248,0.16)" />
          <path d="M0,200 C260,260 540,120 800,170 C1050,220 1240,150 1440,190 L1440,260 L0,260 Z" fill="rgba(12,74,170,0.5)" />
        </svg>
      </div>

      <div className="login-panel">
        <div className="login-card">
          <div className="login-card-brand">
            <span className="brand-logo"><Droplet size={20} fill="currentColor" /></span>
            <strong>Water Supply Manager</strong>
          </div>
          <h2>Create an account</h2>
          <p className="login-sub">Register with your mobile number to access the customer portal.</p>
          <form onSubmit={submit} className="login-form">
            <label className="field">
              <span className="field-label">Full name</span>
              <div className="input-icon">
                <User size={17} />
                <input className="input" type="text" value={form.name} onChange={set('name')} placeholder="e.g. Ahmed Raza" autoComplete="name" autoFocus />
              </div>
            </label>
            <label className="field">
              <span className="field-label">Mobile number</span>
              <div className="input-icon">
                <Phone size={17} />
                <input className="input" type="tel" value={form.mobile} onChange={set('mobile')} placeholder="03XX XXXXXXX" autoComplete="tel" />
              </div>
            </label>
            <div className="login-row">
              <label className="field">
                <span className="field-label">Area</span>
                <div className="input-icon">
                  <MapPin size={17} />
                  <input className="input" type="text" value={form.area} onChange={set('area')} placeholder="e.g. Gulberg III" autoComplete="address-level3" />
                </div>
              </label>
              <label className="field">
                <span className="field-label">Address</span>
                <div className="input-icon">
                  <Home size={17} />
                  <input className="input" type="text" value={form.address} onChange={set('address')} placeholder="House, street, city" autoComplete="street-address" />
                </div>
              </label>
            </div>
            <label className="field">
              <span className="field-label">Password</span>
              <div className="input-icon">
                <LockKeyhole size={17} />
                <input className="input" type={show ? 'text' : 'password'} value={form.password} onChange={set('password')} placeholder="At least 6 characters" autoComplete="new-password" />
                <button type="button" className="input-action" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'}>
                  {show ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </label>
            <label className="field">
              <span className="field-label">Confirm password</span>
              <div className="input-icon">
                <LockKeyhole size={17} />
                <input className="input" type={show ? 'text' : 'password'} value={form.confirm} onChange={set('confirm')} placeholder="Repeat your password" autoComplete="new-password" />
              </div>
            </label>
            {error && <div className="form-error">{error}</div>}
            <button className="btn btn-primary btn-lg btn-block" type="submit" disabled={busy}>
              {busy ? 'Creating account...' : <>Create account <ArrowRight size={17} /></>}
            </button>
          </form>

          <Link to="/portal/login" className="login-switch">
            Already have an account? Sign in <ArrowRight size={15} />
          </Link>

          <p className="login-secure"><ShieldCheck size={14} /> Encrypted passwords · Secure sessions</p>
        </div>
      </div>
    </div>
  );
}
