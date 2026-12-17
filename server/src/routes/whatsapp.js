const express = require('express');
const { db, getSetting, setSetting, DEFAULT_TEMPLATES, nowIso } = require('../db');
const { requireAdmin } = require('../auth');
const { activity, notify, buildWhatsAppMessage, normalizePhone, currentMonth } = require('../utils');

const router = express.Router();

async function publicConfig() {
  const cfg = (await getSetting('whatsapp', {})) || {};
  const token = cfg.access_token || '';
  return {
    enabled: !!cfg.enabled,
    mode: cfg.mode || 'simulation',
    phone_number_id: cfg.phone_number_id || '',
    waba_id: cfg.waba_id || '',
    language: cfg.language || 'en_US',
    access_token_masked: token ? `${'•'.repeat(Math.max(0, Math.min(20, token.length - 4)))}${token.slice(-4)}` : '',
    configured: !!(cfg.enabled && cfg.mode === 'cloud' && token && cfg.phone_number_id),
    templates: cfg.templates || DEFAULT_TEMPLATES
  };
}

router.get('/settings', async (req, res) => {
  res.json(await publicConfig());
});

router.put('/settings', requireAdmin, async (req, res) => {
  const existing = (await getSetting('whatsapp', {})) || {};
  const body = req.body || {};
  const templates = { ...DEFAULT_TEMPLATES };
  const incoming = body.templates && typeof body.templates === 'object' ? body.templates : existing.templates || {};
  Object.keys(DEFAULT_TEMPLATES).forEach((key) => {
    const base = { ...DEFAULT_TEMPLATES[key] };
    const current = incoming[key] || {};
    if (current.body) base.body = String(current.body);
    if (current.meta_template !== undefined) base.meta_template = String(current.meta_template || '');
    if (current.label) base.label = String(current.label);
    templates[key] = base;
  });
  const next = {
    enabled: body.enabled !== undefined ? !!body.enabled : !!existing.enabled,
    mode: ['cloud', 'simulation'].includes(body.mode) ? body.mode : existing.mode || 'simulation',
    phone_number_id: body.phone_number_id !== undefined ? String(body.phone_number_id).trim() : existing.phone_number_id || '',
    waba_id: body.waba_id !== undefined ? String(body.waba_id).trim() : existing.waba_id || '',
    language: body.language ? String(body.language).trim() : existing.language || 'en_US',
    access_token: body.access_token ? String(body.access_token).trim() : existing.access_token || '',
    templates
  };
  await setSetting('whatsapp', next);
  await activity(req.user.id, 'whatsapp.settings', 'settings', null, `WhatsApp mode set to ${next.mode}`);
  res.json(await publicConfig());
});

router.get('/messages', async (req, res) => {
  const rows = await db.all(`
    SELECT m.*, c.name AS customer_name, c.code AS customer_code, a.name AS sent_by_name
    FROM whatsapp_messages m
    LEFT JOIN customers c ON c.id = m.customer_id
    LEFT JOIN admins a ON a.id = m.sent_by
    ORDER BY m.id DESC LIMIT 100
  `);
  res.json(rows);
});

router.get('/preview', async (req, res) => {
  const customer = await db.get('SELECT * FROM customers WHERE id = ?', Number(req.query.customer_id));
  if (!customer) return res.status(400).json({ error: 'Customer is required' });
  const template = String(req.query.template || 'delivery_confirmation');
  const built = await buildWhatsAppMessage(template, customer, {
    month: req.query.month || currentMonth(),
    order_id: req.query.order_id ? Number(req.query.order_id) : undefined
  });
  res.json({ ...built, phone: normalizePhone(customer.whatsapp || customer.mobile) });
});

router.post('/send', async (req, res) => {
  const { customer_id, phone, template, custom_message, month } = req.body || {};
  const templateKey = String(template || 'custom');
  const customer = customer_id ? await db.get('SELECT * FROM customers WHERE id = ?', Number(customer_id)) : null;
  if (!customer && !phone) return res.status(400).json({ error: 'Select a customer or provide a phone number' });
  const sendPhone = normalizePhone(phone || customer.whatsapp || customer.mobile);
  if (sendPhone.length < 10) return res.status(400).json({ error: 'Invalid WhatsApp number' });
  const recipient = customer || { id: null, name: req.body?.name || 'Customer', status: 'active', mobile: phone, whatsapp: phone };
  let built = await buildWhatsAppMessage(templateKey, recipient, { month: month || currentMonth() });
  if (templateKey === 'custom') {
    built = { ...built, message: String(custom_message || built.message).trim() };
    if (!built.message) return res.status(400).json({ error: 'Enter a message to send' });
  }
  const cfg = (await getSetting('whatsapp', {})) || {};
  const canSendCloud = cfg.enabled && cfg.mode === 'cloud' && cfg.access_token && cfg.phone_number_id && built.metaTemplate;
  let status = 'simulated';
  let error = null;

  const finish = async () => {
    const info = await db.run(`
      INSERT INTO whatsapp_messages (customer_id, phone, template, message, status, error, sent_by, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `, customer ? customer.id : null, sendPhone, templateKey, built.message, status, error, req.user.id, nowIso());
    const logId = info.lastInsertRowid;
    await activity(req.user.id, 'whatsapp.send', 'whatsapp', logId, `${status} ${templateKey} message to ${sendPhone}`);
    if (status === 'failed') await notify('whatsapp', 'WhatsApp message failed', `Message to ${customer ? customer.name : sendPhone} could not be delivered: ${error}`, 'admin');
    res.json({
      id: logId,
      status,
      error,
      message: built.message,
      phone: sendPhone,
      mode: cfg.mode || 'simulation'
    });
  };

  if (!cfg.enabled || cfg.mode !== 'cloud') return finish();
  if (!canSendCloud) {
    status = 'simulated';
    error = 'Cloud API is not fully configured, or the template has no approved Meta template name. Message was simulated.';
    return finish();
  }

  const payload = built.metaTemplate
    ? {
        messaging_product: 'whatsapp',
        to: sendPhone,
        type: 'template',
        template: {
          name: built.metaTemplate,
          language: { code: cfg.language || 'en_US' },
          components: built.params.length ? [{ type: 'body', parameters: built.params.map((p) => ({ type: 'text', text: p })) }] : []
        }
      }
    : { messaging_product: 'whatsapp', to: sendPhone, type: 'text', text: { body: built.message } };

  try {
    const response = await fetch(`https://graph.facebook.com/v22.0/${cfg.phone_number_id}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${cfg.access_token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15000)
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      status = 'failed';
      error = data?.error?.message || `WhatsApp API responded with ${response.status}`;
    } else {
      status = 'sent';
    }
  } catch (e) {
    status = 'failed';
    error = e.name === 'TimeoutError' ? 'Request to WhatsApp timed out' : e.message;
  }
  return finish();
});

module.exports = router;
