import { useEffect, useState } from 'react';
import {
  MessageCircle, Send, FileText, History, Cloud, CloudOff, RefreshCw,
  CheckCircle2, AlertTriangle, Smartphone, ShieldCheck, Copy, Sparkles
} from 'lucide-react';
import { api } from '../api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { Badge, EmptyState, Loader, Field, Tabs } from '../components/ui';
import { fmtDateTime, titleCase, currentMonth, monthLabel } from '../utils';

const TEMPLATE_KEYS = ['delivery_confirmation', 'monthly_bill', 'payment_reminder', 'order_notification', 'account_update', 'custom'];

export default function WhatsApp() {
  const { admin } = useAuth();
  const toast = useToast();
  const [tab, setTab] = useState('compose');
  const [customers, setCustomers] = useState([]);
  const [config, setConfig] = useState(null);
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [messagesLoading, setMessagesLoading] = useState(false);

  const [recipientMode, setRecipientMode] = useState('customer');
  const [customerId, setCustomerId] = useState('');
  const [phone, setPhone] = useState('');
  const [template, setTemplate] = useState('delivery_confirmation');
  const [month, setMonth] = useState(currentMonth());
  const [customMessage, setCustomMessage] = useState('');
  const [preview, setPreview] = useState('');
  const [previewLoading, setPreviewLoading] = useState(false);
  const [sending, setSending] = useState(false);

  const [cfgForm, setCfgForm] = useState({ enabled: false, mode: 'simulation', phone_number_id: '', waba_id: '', language: 'en_US', access_token: '' });
  const [templatesDraft, setTemplatesDraft] = useState({});
  const [savingConfig, setSavingConfig] = useState(false);
  const [savingTemplates, setSavingTemplates] = useState(false);

  const loadMessages = () => {
    setMessagesLoading(true);
    api('/whatsapp/messages').then(setMessages).catch((e) => toast.error(e.message)).finally(() => setMessagesLoading(false));
  };

  useEffect(() => {
    Promise.all([api('/whatsapp/settings'), api('/customers'), api('/whatsapp/messages')])
      .then(([cfg, custs, msgs]) => {
        setConfig(cfg);
        setCustomers(custs);
        setMessages(msgs);
        setCfgForm({
          enabled: cfg.enabled, mode: cfg.mode, phone_number_id: cfg.phone_number_id,
          waba_id: cfg.waba_id, language: cfg.language || 'en_US', access_token: ''
        });
        setTemplatesDraft(cfg.templates || {});
        if (custs.length) setCustomerId(String(custs[0].id));
      })
      .catch((e) => toast.error(e.message))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (tab !== 'compose') return undefined;
    if (recipientMode !== 'customer' || !customerId) {
      setPreview(template === 'custom' ? customMessage : '');
      return undefined;
    }
    const timer = setTimeout(() => {
      setPreviewLoading(true);
      api(`/whatsapp/preview?customer_id=${customerId}&template=${template}&month=${month}`)
        .then((d) => setPreview(d.message))
        .catch(() => setPreview(''))
        .finally(() => setPreviewLoading(false));
    }, 250);
    return () => clearTimeout(timer);
  }, [tab, recipientMode, customerId, template, month, customMessage]);

  const switchMode = (mode) => {
    setRecipientMode(mode);
    if (mode === 'phone') setTemplate('custom');
  };

  const send = async () => {
    if (recipientMode === 'customer' && !customerId) { toast.error('Select a customer'); return; }
    if (recipientMode === 'phone' && !phone) { toast.error('Enter a WhatsApp number'); return; }
    if (template === 'custom' && !customMessage.trim()) { toast.error('Write your custom message'); return; }
    setSending(true);
    try {
      const res = await api('/whatsapp/send', {
        method: 'POST',
        body: {
          ...(recipientMode === 'customer' ? { customer_id: Number(customerId) } : { phone }),
          template,
          month,
          custom_message: template === 'custom' ? customMessage : undefined
        }
      });
      if (res.status === 'sent') toast.success('Message sent via WhatsApp Cloud API');
      else if (res.status === 'failed') toast.error(res.error || 'WhatsApp message failed');
      else toast.info('Message generated in simulation mode and saved to the log');
      if (template === 'custom') setCustomMessage('');
      loadMessages();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSending(false);
    }
  };

  const saveConfig = async () => {
    setSavingConfig(true);
    try {
      const cfg = await api('/whatsapp/settings', {
        method: 'PUT',
        body: { ...cfgForm, templates: templatesDraft }
      });
      setConfig(cfg);
      setCfgForm((f) => ({ ...f, access_token: '', enabled: cfg.enabled, mode: cfg.mode, phone_number_id: cfg.phone_number_id, waba_id: cfg.waba_id, language: cfg.language }));
      setTemplatesDraft(cfg.templates);
      toast.success('WhatsApp settings saved');
    } catch (err) { toast.error(err.message); }
    finally { setSavingConfig(false); }
  };

  const saveTemplates = async () => {
    setSavingTemplates(true);
    try {
      const cfg = await api('/whatsapp/settings', {
        method: 'PUT',
        body: {
          enabled: cfgForm.enabled, mode: cfgForm.mode, phone_number_id: cfgForm.phone_number_id,
          waba_id: cfgForm.waba_id, language: cfgForm.language,
          access_token: cfgForm.access_token || undefined,
          templates: templatesDraft
        }
      });
      setConfig(cfg);
      setTemplatesDraft(cfg.templates);
      setCfgForm((f) => ({ ...f, access_token: '' }));
      toast.success('Message templates updated');
    } catch (err) { toast.error(err.message); }
    finally { setSavingTemplates(false); }
  };

  const setTemplateField = (key, field, value) => {
    setTemplatesDraft((d) => ({ ...d, [key]: { ...d[key], [field]: value } }));
  };

  if (loading || !config) return <div className="page"><Loader label="Loading WhatsApp center..." /></div>;

  const connected = config.enabled && config.mode === 'cloud' && config.configured;
  const statusLabel = !config.enabled ? 'Messaging disabled' : connected ? 'Cloud API connected' : config.mode === 'cloud' ? 'Cloud API incomplete' : 'Simulation mode';
  const statusClass = !config.enabled ? 'warning' : connected ? 'success' : config.mode === 'cloud' ? 'warning' : 'info';

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h2 className="page-title">WhatsApp center</h2>
          <p className="page-sub">Send delivery confirmations, bills, reminders and updates using approved templates.</p>
        </div>
        <div className="head-actions">
          <span className={`status-pill ${statusClass}`}><span className="status-dot" /> {statusLabel}</span>
        </div>
      </div>

      <div className={`alert-banner ${statusClass}`}>
        <span className="alert-icon">{connected ? <Cloud size={18} /> : <CloudOff size={18} />}</span>
        <div>
          <strong>{connected ? 'Official WhatsApp Business Cloud API is active' : 'Messages are currently simulated'}</strong>
          <p>
            {connected
              ? 'Approved template messages will be delivered through Meta using your configured phone number.'
              : 'Every message is generated and logged without leaving the system. Add your Cloud API credentials and approved template names to send live messages.'}
          </p>
        </div>
      </div>

      <Tabs
        tabs={[
          { key: 'compose', label: 'Send Message', icon: Send },
          { key: 'templates', label: 'Templates & API', icon: FileText },
          { key: 'logs', label: 'Message Log', icon: History }
        ]}
        value={tab}
        onChange={setTab}
      />

      {tab === 'compose' && (
        <div className="wa-layout">
          <div className="card wa-composer">
            <div className="card-head">
              <div><h3>Compose message</h3><p>Pre-filled with live customer data</p></div>
              <span className="chip"><MessageCircle size={14} /> WhatsApp</span>
            </div>
            <div className="wa-form">
              <div className="seg-control">
                <button className={recipientMode === 'customer' ? 'active' : ''} onClick={() => switchMode('customer')}><Smartphone size={15} /> Registered customer</button>
                <button className={recipientMode === 'phone' ? 'active' : ''} onClick={() => switchMode('phone')}><MessageCircle size={15} /> Custom number</button>
              </div>
              {recipientMode === 'customer' ? (
                <Field label="Customer" required>
                  <select className="select" value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
                    <option value="">Select a customer</option>
                    {customers.map((c) => <option key={c.id} value={c.id}>{c.name} — {c.whatsapp || c.mobile}</option>)}
                  </select>
                </Field>
              ) : (
                <Field label="WhatsApp number" required hint="Include country code, e.g. 923001234567">
                  <input className="input" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="923001234567" />
                </Field>
              )}
              <div className="form-grid inline-two">
                <Field label="Message template">
                  <select
                    className="select"
                    value={template}
                    onChange={(e) => setTemplate(e.target.value)}
                    disabled={recipientMode === 'phone'}
                  >
                    {TEMPLATE_KEYS.map((key) => (
                      <option key={key} value={key}>{config.templates?.[key]?.label || titleCase(key)}</option>
                    ))}
                  </select>
                </Field>
                {(template === 'monthly_bill' || template === 'payment_reminder') && (
                  <Field label="Billing month">
                    <input className="input" type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
                  </Field>
                )}
              </div>
              {template === 'custom' && (
                <Field label="Custom message" required hint="Placeholders such as {{name}} and {{business}} are supported">
                  <textarea className="textarea" rows="4" value={customMessage} onChange={(e) => setCustomMessage(e.target.value)} placeholder="Hello {{name}}, ..." />
                </Field>
              )}
              <div className="preview-box">
                <div className="preview-head">
                  <span><Sparkles size={14} /> Message preview</span>
                  {previewLoading && <span className="preview-loading">Updating...</span>}
                </div>
                <div className="chat-bubble">
                  <p>{preview || 'Select a customer and template to preview the message.'}</p>
                  <span className="chat-time">Just now</span>
                </div>
              </div>
              <button className="btn btn-primary btn-lg btn-block" onClick={send} disabled={sending}>
                <Send size={17} /> {sending ? 'Sending...' : 'Send WhatsApp message'}
              </button>
            </div>
          </div>

          <div className="wa-side">
            <div className="card">
              <div className="card-head">
                <div><h3>Connection</h3><p>Official WhatsApp Business Platform</p></div>
                <span className={`status-pill small ${statusClass}`}><span className="status-dot" /> {statusLabel}</span>
              </div>
              <div className="connection-list">
                <div><span>Mode</span><strong>{config.mode === 'cloud' ? 'Cloud API' : 'Simulation'}</strong></div>
                <div><span>Phone number ID</span><strong>{config.phone_number_id || 'Not configured'}</strong></div>
                <div><span>WABA ID</span><strong>{config.waba_id || 'Not configured'}</strong></div>
                <div><span>Access token</span><strong>{config.access_token_masked || 'Not configured'}</strong></div>
                <div><span>Language</span><strong>{config.language || 'en_US'}</strong></div>
              </div>
              <button className="btn btn-soft btn-block" onClick={() => setTab('templates')}><ShieldCheck size={15} /> Manage API settings</button>
            </div>

            <div className="card">
              <div className="card-head"><div><h3>Recent messages</h3><p>Latest delivery attempts</p></div></div>
              <div className="wa-recent">
                {messages.slice(0, 5).map((m) => (
                  <div className="wa-recent-item" key={m.id}>
                    <div>
                      <strong>{m.customer_name || m.phone}</strong>
                      <span>{titleCase(m.template)} · {fmtDateTime(m.created_at)}</span>
                    </div>
                    <Badge status={m.status} />
                  </div>
                ))}
                {messages.length === 0 && <div className="notif-empty">No messages sent yet.</div>}
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'templates' && (
        <div className="wa-layout">
          <div className="card">
            <div className="card-head">
              <div><h3>Message templates</h3><p>Admin-controlled approved message content</p></div>
              {admin?.role === 'admin' && <button className="btn btn-primary btn-sm" onClick={saveTemplates} disabled={savingTemplates}>{savingTemplates ? 'Saving...' : 'Save templates'}</button>}
            </div>
            <div className="template-list">
              {TEMPLATE_KEYS.map((key) => (
                <div className="template-card" key={key}>
                  <div className="template-head">
                    <div>
                      <h4>{config.templates?.[key]?.label || titleCase(key)}</h4>
                      <span>{key}</span>
                    </div>
                    <Badge status={config.templates?.[key]?.meta_template ? 'active' : 'pending'} label={config.templates?.[key]?.meta_template ? 'Approved template linked' : 'Text / simulation'} />
                  </div>
                  <Field label="Message body">
                    <textarea
                      className="textarea"
                      rows="3"
                      value={templatesDraft[key]?.body || ''}
                      disabled={admin?.role !== 'admin'}
                      onChange={(e) => setTemplateField(key, 'body', e.target.value)}
                    />
                  </Field>
                  <Field label="Meta approved template name" hint="Required for live Cloud API sending of this template">
                    <input
                      className="input"
                      value={templatesDraft[key]?.meta_template || ''}
                      disabled={admin?.role !== 'admin'}
                      onChange={(e) => setTemplateField(key, 'meta_template', e.target.value)}
                      placeholder="e.g. delivery_confirmation_1"
                    />
                  </Field>
                </div>
              ))}
              <div className="form-note">
                <Copy size={14} /> Supported variables: {['{{name}}', '{{agent}}', '{{business}}', '{{qty}}', '{{date}}', '{{month}}', '{{due}}', '{{paid}}', '{{balance}}', '{{status}}', '{{currency}}'].join(', ')}
              </div>
            </div>
          </div>

          <div className="wa-side">
            <div className="card">
              <div className="card-head"><div><h3>API configuration</h3><p>WhatsApp Business Cloud API</p></div></div>
              <div className="wa-form">
                <label className="switch-row">
                  <div><strong>Enable WhatsApp messaging</strong><span>Allow outbound WhatsApp messages</span></div>
                  <button type="button" className={`switch ${cfgForm.enabled ? 'on' : ''}`} onClick={() => setCfgForm((f) => ({ ...f, enabled: !f.enabled }))} aria-label="Toggle WhatsApp"><span /></button>
                </label>
                <Field label="Delivery mode">
                  <select className="select" value={cfgForm.mode} onChange={(e) => setCfgForm((f) => ({ ...f, mode: e.target.value }))}>
                    <option value="simulation">Simulation (no external API)</option>
                    <option value="cloud">WhatsApp Cloud API</option>
                  </select>
                </Field>
                <Field label="Phone number ID">
                  <input className="input" value={cfgForm.phone_number_id} onChange={(e) => setCfgForm((f) => ({ ...f, phone_number_id: e.target.value }))} placeholder="From Meta app dashboard" />
                </Field>
                <Field label="WhatsApp Business Account ID">
                  <input className="input" value={cfgForm.waba_id} onChange={(e) => setCfgForm((f) => ({ ...f, waba_id: e.target.value }))} />
                </Field>
                <Field label="Permanent access token" hint={config.access_token_masked ? `Saved token ends in ${config.access_token_masked.slice(-4)} — leave blank to keep it` : 'Create a system user token in Meta Business Manager'}>
                  <input className="input" type="password" value={cfgForm.access_token} onChange={(e) => setCfgForm((f) => ({ ...f, access_token: e.target.value }))} placeholder="Paste access token" autoComplete="off" />
                </Field>
                <Field label="Template language code">
                  <input className="input" value={cfgForm.language} onChange={(e) => setCfgForm((f) => ({ ...f, language: e.target.value }))} placeholder="en_US" />
                </Field>
                <button className="btn btn-primary btn-block" onClick={saveConfig} disabled={savingConfig || admin?.role !== 'admin'}>
                  <ShieldCheck size={16} /> {savingConfig ? 'Saving...' : 'Save API settings'}
                </button>
                {admin?.role !== 'admin' && <div className="form-note"><AlertTriangle size={14} /> Only administrators can change API credentials.</div>}
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'logs' && (
        <div className="card">
          <div className="card-head">
            <div><h3>WhatsApp message log</h3><p>Delivery status for every outgoing message</p></div>
            <button className="btn btn-ghost btn-sm" onClick={loadMessages}><RefreshCw size={15} /> Refresh</button>
          </div>
          {messagesLoading ? <Loader label="Loading messages..." /> : messages.length === 0 ? (
            <EmptyState icon={MessageCircle} title="No messages yet" message="Sent WhatsApp messages will appear here." />
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Date</th><th>Recipient</th><th>Template</th><th>Message</th><th>Status</th><th>Sent by</th></tr></thead>
                <tbody>
                  {messages.map((m) => (
                    <tr key={m.id}>
                      <td className="muted">{fmtDateTime(m.created_at)}</td>
                      <td><strong>{m.customer_name || m.phone}</strong><div className="muted small">{m.phone}</div></td>
                      <td>{titleCase(m.template)}</td>
                      <td><span className="log-message" title={m.message}>{m.message}</span>{m.error && <div className="log-error">{m.error}</div>}</td>
                      <td><Badge status={m.status} /></td>
                      <td className="muted">{m.sent_by_name || 'System'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
