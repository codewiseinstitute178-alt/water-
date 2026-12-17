import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Search, X, ChevronLeft, ChevronRight, Loader2 } from 'lucide-react';
import { initials, titleCase, statusTone } from '../utils';

export function Modal({ open, onClose, title, subtitle, children, footer, wide = false }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => { if (e.key === 'Escape') onClose?.(); };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open, onClose]);

  if (!open) return null;
  return createPortal(
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose?.(); }}>
      <div className={`modal ${wide ? 'modal-wide' : ''}`} role="dialog" aria-modal="true">
        <div className="modal-head">
          <div>
            <h3>{title}</h3>
            {subtitle && <p className="modal-sub">{subtitle}</p>}
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>,
    document.body
  );
}

export function ConfirmDialog({ open, onClose, onConfirm, title = 'Are you sure?', message, confirmLabel = 'Confirm', danger = true, busy = false }) {
  return (
    <Modal
      open={open}
      onClose={busy ? () => {} : onClose}
      title={title}
      footer={(
        <>
          <button className="btn btn-ghost" onClick={onClose} disabled={busy}>Cancel</button>
          <button className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`} onClick={onConfirm} disabled={busy}>
            {busy ? <Loader2 size={16} className="spin" /> : null}{confirmLabel}
          </button>
        </>
      )}
    >
      <p className="confirm-text">{message}</p>
    </Modal>
  );
}

export function Badge({ status, label, tone }) {
  const t = tone || statusTone(status);
  return <span className={`badge badge-${t}`}>{label ?? titleCase(status)}</span>;
}

export function Avatar({ name, size = 'md' }) {
  const palette = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6'];
  const hash = String(name || '').split('').reduce((a, c) => a + c.charCodeAt(0), 0);
  return <span className={`avatar avatar-${size} avatar-${palette[hash % palette.length]}`}>{initials(name)}</span>;
}

export function StatCard({ icon: Icon, label, value, sub, tone = 'blue' }) {
  return (
    <div className="stat-card" data-tone={tone}>
      <div className={`stat-icon tone-${tone}`}><Icon size={20} strokeWidth={2.1} /></div>
      <div className="stat-info">
        <span className="stat-label">{label}</span>
        <span className="stat-value">{value}</span>
        {sub && <span className="stat-sub">{sub}</span>}
      </div>
    </div>
  );
}

export function Field({ label, required, hint, error, children, className = '' }) {
  return (
    <label className={`field ${className}`}>
      {label && <span className="field-label">{label}{required && <span className="req"> *</span>}</span>}
      {children}
      {error ? <span className="field-error">{error}</span> : hint ? <span className="field-hint">{hint}</span> : null}
    </label>
  );
}

export function SearchInput({ value, onChange, placeholder = 'Search...', onSubmit }) {
  return (
    <div className="search-input">
      <Search size={16} />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        onKeyDown={(e) => { if (e.key === 'Enter' && onSubmit) onSubmit(); }}
      />
      {value ? <button type="button" className="search-clear" onClick={() => onChange('')} aria-label="Clear"><X size={14} /></button> : null}
    </div>
  );
}

export function Pagination({ page, pages, onChange }) {
  if (!pages || pages <= 1) return null;
  return (
    <div className="pagination">
      <button className="page-btn" disabled={page <= 1} onClick={() => onChange(page - 1)}><ChevronLeft size={16} /></button>
      <span className="page-info">Page <strong>{page}</strong> of {pages}</span>
      <button className="page-btn" disabled={page >= pages} onClick={() => onChange(page + 1)}><ChevronRight size={16} /></button>
    </div>
  );
}

export function Tabs({ tabs, value, onChange, counts }) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map((t) => {
        const Icon = t.icon;
        return (
          <button
            key={t.key}
            role="tab"
            aria-selected={value === t.key}
            className={`tab ${value === t.key ? 'active' : ''}`}
            onClick={() => onChange(t.key)}
          >
            {Icon && <Icon size={16} />}
            {t.label}
            {counts && counts[t.key] !== undefined && <span className="tab-count">{counts[t.key]}</span>}
          </button>
        );
      })}
    </div>
  );
}

export function EmptyState({ icon: Icon, title = 'Nothing here yet', message, action }) {
  return (
    <div className="empty-state">
      {Icon && <div className="empty-icon"><Icon size={26} /></div>}
      <h4>{title}</h4>
      {message && <p>{message}</p>}
      {action}
    </div>
  );
}

export function Loader({ label = 'Loading...' }) {
  return (
    <div className="loader-box">
      <Loader2 size={26} className="spin" />
      <span>{label}</span>
    </div>
  );
}

export function PageLoader() {
  return (
    <>
      <div className="skeleton skeleton-title" />
      <div className="stats-grid">
        {[1, 2, 3, 4].map((i) => <div className="skeleton skeleton-card" key={i} />)}
      </div>
      <div className="skeleton skeleton-table" />
    </>
  );
}

export function Progress({ value, tone = 'blue' }) {
  const width = Math.min(100, Math.max(0, Number(value || 0)));
  return <div className="progress"><div className={`progress-fill tone-${tone}`} style={{ width: `${width}%` }} /></div>;
}
