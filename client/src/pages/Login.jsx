import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import {
  Droplet, ShieldCheck, Sparkles, Truck, Wallet, MessageCircle, Eye, EyeOff,
  ArrowRight, Mail, LockKeyhole, Phone, Users
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

export function AdminLogin() {
  return <LoginScreen portal={false} />;
}

export function PortalLogin() {
  return <LoginScreen portal />;
}

function LoginScreen({ portal }) {
  const { admin, customer, loginAdmin, loginCustomer } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!portal && admin) return <Navigate to="/dashboard" replace />;
  if (portal && customer) return <Navigate to="/portal" replace />;

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (!identifier || !password) {
      setError(portal ? 'Enter your mobile number and password' : 'Enter your email and password');
      return;
    }
    setBusy(true);
    try {
      if (portal) {
        await loginCustomer(identifier, password);
        toast.success('Welcome back to your customer portal');
        navigate('/portal');
      } else {
        await loginAdmin(identifier, password);
        toast.success('Welcome back, administrator');
        navigate('/dashboard');
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const features = portal ? [
    { icon: Truck, title: 'Live delivery history', text: 'Every bottle delivered, right at your fingertips.' },
    { icon: Wallet, title: 'Bills & payment status', text: 'See monthly bills, payments and outstanding balance.' },
    { icon: MessageCircle, title: 'Order in seconds', text: 'Request water and reach administration easily.' }
  ] : [
    { icon: Users, title: 'Customers & deliveries', text: 'One place for records, schedules and empties.' },
    { icon: Wallet, title: 'Billing & collections', text: 'Automatic bills, receipts and outstanding balances.' },
    { icon: MessageCircle, title: 'WhatsApp automation', text: 'Approved templates for reminders and updates.' }
  ];

  return (
    <div className={`login-page ${portal ? 'login-portal' : ''}`}>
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
            <span className="eyebrow"><Sparkles size={14} /> {portal ? 'Customer portal' : 'Smart water operations'}</span>
            <h1>{portal ? <>Your water,<br />on your schedule.</> : <>Every drop,<br />perfectly managed.</>}</h1>
            <p>
              {portal
                ? 'Track deliveries, view your monthly bills and order fresh water — all from one simple place.'
                : 'A complete platform for water supply businesses — deliveries, customers, billing, inventory and WhatsApp in one place.'}
            </p>
          </div>
          <div className="login-features">
            {features.map((f) => {
              const Icon = f.icon;
              return (
                <div className="login-feature" key={f.title}>
                  <span><Icon size={17} /></span>
                  <div><strong>{f.title}</strong><p>{f.text}</p></div>
                </div>
              );
            })}
          </div>
          <div className="login-showcase">
            <div className="showcase-drop">
              <div className="drop-orb"><Droplet size={40} fill="currentColor" /></div>
              <span className="drop-ring" />
            </div>
            <div className="showcase-card">
              <span className="showcase-icon"><Truck size={16} /></span>
              <div><span>Delivery tracking</span><strong>Every bottle recorded</strong></div>
            </div>
            <div className="showcase-card showcase-alt">
              <span className="showcase-icon"><Wallet size={16} /></span>
              <div><span>Monthly billing</span><strong>Clear payment history</strong></div>
            </div>
            <div className="showcase-card showcase-third">
              <span className="showcase-icon"><ShieldCheck size={16} /></span>
              <div><span>Private &amp; secure</span><strong>Your data stays with you</strong></div>
            </div>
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
          <h2>{portal ? 'Customer sign in' : 'Administrator sign in'}</h2>
          <p className="login-sub">
            {portal ? 'Use your registered mobile number to access your account.' : 'Sign in to manage customers, deliveries, payments and more.'}
          </p>
          <form onSubmit={submit} className="login-form">
            <label className="field">
              <span className="field-label">{portal ? 'Mobile number' : 'Email address'}</span>
              <div className="input-icon">
                {portal ? <Phone size={17} /> : <Mail size={17} />}
                <input
                  className="input"
                  type={portal ? 'tel' : 'email'}
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder={portal ? '03XX XXXXXXX' : 'you@company.com'}
                  autoComplete={portal ? 'tel' : 'email'}
                  autoFocus
                />
              </div>
            </label>
            <label className="field">
              <span className="field-label">Password</span>
              <div className="input-icon">
                <LockKeyhole size={17} />
                <input
                  className="input"
                  type={show ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  autoComplete="current-password"
                />
                <button type="button" className="input-action" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'}>
                  {show ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </label>
            {portal && (
              <div className="login-forgot-row">
                <Link to="/portal/forgot-password" className="login-switch">Forgot password?</Link>
              </div>
            )}
            {error && <div className="form-error">{error}</div>}
            <button className="btn btn-primary btn-lg btn-block" type="submit" disabled={busy}>
              {busy ? 'Signing in...' : <>Sign in <ArrowRight size={17} /></>}
            </button>
          </form>

          {portal && (
            <Link to="/portal/register" className="login-switch">
              New here? Create an account <ArrowRight size={15} />
            </Link>
          )}

          <Link to={portal ? '/login' : '/portal/login'} className="login-switch">
            {portal ? 'Administrator login' : 'Customer portal'} <ArrowRight size={15} />
          </Link>

          <p className="login-secure"><ShieldCheck size={14} /> Encrypted passwords · Role-based access · Secure sessions</p>
        </div>
      </div>
    </div>
  );
}
