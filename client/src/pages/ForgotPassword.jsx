import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Droplet, ShieldCheck, Sparkles, ArrowRight, LockKeyhole, Phone, KeyRound, Eye, EyeOff
} from 'lucide-react';
import { api } from '../api';
import { useToast } from '../context/ToastContext';

export default function ForgotPassword() {
  const toast = useToast();
  const navigate = useNavigate();
  const [step, setStep] = useState('request');
  const [mobile, setMobile] = useState('');
  const [code, setCode] = useState('');
  const [devCode, setDevCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const requestCode = async (e) => {
    e.preventDefault();
    setError('');
    if (mobile.replace(/\D/g, '').length < 10) return setError('Enter a valid mobile number');
    setBusy(true);
    try {
      const data = await api('/portal/forgot-password', { method: 'POST', body: { mobile: mobile.trim() }, portal: true });
      setDevCode(data.dev_code || '');
      setStep('reset');
      toast.success(data.message || 'Reset code sent');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const resetPassword = async (e) => {
    e.preventDefault();
    setError('');
    if (!code.trim()) return setError('Enter the reset code');
    if (password.length < 6) return setError('Password must be at least 6 characters');
    if (password !== confirm) return setError('Passwords do not match');
    setBusy(true);
    try {
      const data = await api('/portal/reset-password', {
        method: 'POST',
        body: { mobile: mobile.trim(), code: code.trim(), password },
        portal: true
      });
      toast.success(data.message || 'Password updated');
      navigate('/portal/login');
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
            <h1>Forgot your<br />password?</h1>
            <p>Verify your mobile number to set a new password and get back to your account.</p>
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
          <h2>Reset your password</h2>
          <p className="login-sub">
            {step === 'request'
              ? 'Enter your registered mobile number. We will send a reset code.'
              : 'Enter the code and choose a new password.'}
          </p>

          {step === 'request' ? (
            <form onSubmit={requestCode} className="login-form">
              <label className="field">
                <span className="field-label">Mobile number</span>
                <div className="input-icon">
                  <Phone size={17} />
                  <input className="input" type="tel" value={mobile} onChange={(e) => setMobile(e.target.value)} placeholder="03XX XXXXXXX" autoComplete="tel" autoFocus />
                </div>
              </label>
              {error && <div className="form-error">{error}</div>}
              <button className="btn btn-primary btn-lg btn-block" type="submit" disabled={busy}>
                {busy ? 'Sending...' : <>Send reset code <ArrowRight size={17} /></>}
              </button>
            </form>
          ) : (
            <form onSubmit={resetPassword} className="login-form">
              {devCode && (
                <div className="form-success">
                  Demo mode reset code: <strong>{devCode}</strong>
                </div>
              )}
              <label className="field">
                <span className="field-label">Reset code</span>
                <div className="input-icon">
                  <KeyRound size={17} />
                  <input className="input" type="text" value={code} onChange={(e) => setCode(e.target.value)} placeholder="6-digit code" autoComplete="one-time-code" autoFocus />
                </div>
              </label>
              <label className="field">
                <span className="field-label">New password</span>
                <div className="input-icon">
                  <LockKeyhole size={17} />
                  <input className="input" type={show ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 6 characters" autoComplete="new-password" />
                  <button type="button" className="input-action" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'}>
                    {show ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </label>
              <label className="field">
                <span className="field-label">Confirm password</span>
                <div className="input-icon">
                  <LockKeyhole size={17} />
                  <input className="input" type={show ? 'text' : 'password'} value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="Repeat new password" autoComplete="new-password" />
                </div>
              </label>
              {error && <div className="form-error">{error}</div>}
              <button className="btn btn-primary btn-lg btn-block" type="submit" disabled={busy}>
                {busy ? 'Updating...' : <>Update password <ArrowRight size={17} /></>}
              </button>
              <button type="button" className="btn btn-ghost btn-block" onClick={() => { setStep('request'); setError(''); setCode(''); setPassword(''); setConfirm(''); }}>
                Use a different number
              </button>
            </form>
          )}

          <Link to="/portal/login" className="login-switch">
            Back to sign in <ArrowRight size={15} />
          </Link>

          <p className="login-secure"><ShieldCheck size={14} /> Encrypted passwords · Secure sessions</p>
        </div>
      </div>
    </div>
  );
}
