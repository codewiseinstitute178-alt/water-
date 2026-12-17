const express = require('express');
const bcrypt = require('bcryptjs');
const { db, nowIso, getSetting } = require('../db');
const { authenticate, requireCustomer, signCustomer } = require('../auth');
const {
  activity, notify, getCustomerStats, getMonthBill, monthLabel, currentMonth, normalizePhone, canonicalMobile, isValidPakMobile
} = require('../utils');

const digits10 = canonicalMobile;

const router = express.Router();
const attempts = new Map();

router.post('/login', async (req, res) => {
  const { mobile, password } = req.body || {};
  if (!mobile || !password) return res.status(400).json({ error: 'Mobile number and password are required' });
  const key = `${req.ip}:${canonicalMobile(mobile)}`;
  const now = Date.now();
  const list = (attempts.get(key) || []).filter((t) => now - t < 15 * 60 * 1000);
  if (list.length >= 8) return res.status(429).json({ error: 'Too many attempts. Please try again later.' });
  const inputDigits = canonicalMobile(mobile);
  const customer = (await db.all('SELECT * FROM customers'))
    .find((c) => canonicalMobile(c.mobile) === inputDigits);
  if (!customer || customer.status !== 'active' || !customer.password_hash || !bcrypt.compareSync(password, customer.password_hash)) {
    list.push(now);
    attempts.set(key, list);
    return res.status(401).json({ error: 'Invalid mobile number or password' });
  }
  attempts.delete(key);
  await activity(null, 'portal.login', 'customer', customer.id, 'Customer signed in to portal');
  res.json({
    token: await signCustomer(customer),
    customer: { id: customer.id, code: customer.code, name: customer.name, mobile: customer.mobile, area: customer.area }
  });
});

router.post('/register', async (req, res) => {
  const { name, mobile, password, address, area } = req.body || {};
  if (!name || !String(name).trim()) return res.status(400).json({ error: 'Full name is required' });
  if (!isValidPakMobile(mobile)) return res.status(400).json({ error: 'Enter a valid 11-digit mobile number (e.g. 03001234567)' });
  if (!password || String(password).length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters' });
  const inputDigits = digits10(mobile);
  const existing = (await db.all('SELECT id, mobile FROM customers')).find((c) => digits10(c.mobile) === inputDigits);
  if (existing) return res.status(400).json({ error: 'This mobile number is already registered. Please sign in.' });
  const defaultPrice = await getSetting('default_bottle_price', 180);
  const requireApproval = (await getSetting('registration_approval', true)) !== false;
  const status = requireApproval ? 'pending' : 'active';
  const info = await db.run(`
    INSERT INTO customers (name, mobile, whatsapp, address, area, bottle_price, bottles_required, status, password_hash, joined_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `,
    String(name).trim(),
    canonicalMobile(mobile),
    canonicalMobile(mobile),
    String(address || '').trim(),
    String(area || '').trim(),
    Number(defaultPrice),
    4,
    status,
    bcrypt.hashSync(String(password), 10),
    nowIso().slice(0, 10),
    nowIso()
  );
  const id = info.lastInsertRowid;
  await db.run('UPDATE customers SET code = ? WHERE id = ?', `CUS-${1000 + id}`, id);
  if (status === 'pending') {
    await notify('customer', 'New registration pending approval', `${String(name).trim()} registered and is waiting for approval.`, 'admin');
    await activity(null, 'portal.register', 'customer', id, `${String(name).trim()} registered and is waiting for approval`);
    return res.status(201).json({
      pending: true,
      message: 'Account created. An administrator will approve it before you can sign in.'
    });
  }
  await notify('customer', 'New customer registered', `${String(name).trim()} created a portal account.`, 'admin');
  await activity(null, 'portal.register', 'customer', id, `${String(name).trim()} registered a portal account`);
  const customer = await db.get('SELECT * FROM customers WHERE id = ?', id);
  res.status(201).json({
    token: await signCustomer(customer),
    customer: { id: customer.id, code: customer.code, name: customer.name, mobile: customer.mobile, area: customer.area }
  });
});

router.post('/forgot-password', async (req, res) => {
  const { mobile } = req.body || {};
  const inputDigits = digits10(mobile);
  if (inputDigits.length < 10) return res.status(400).json({ error: 'Enter a valid mobile number' });
  const customer = (await db.all('SELECT * FROM customers')).find((c) => digits10(c.mobile) === inputDigits);
  if (!customer) return res.status(404).json({ error: 'No account found with this mobile number' });
  if (customer.status !== 'active') return res.status(400).json({ error: 'This account is not active. Please contact administration.' });
  const code = String(Math.floor(100000 + Math.random() * 900000));
  const expires = new Date(Date.now() + 15 * 60 * 1000).toISOString();
  await db.run('DELETE FROM password_resets WHERE customer_id = ?', customer.id);
  await db.run('INSERT INTO password_resets (customer_id, code, expires_at, created_at) VALUES (?, ?, ?, ?)',
    customer.id, code, expires, nowIso());
  const cfg = (await getSetting('whatsapp', {})) || {};
  const cloud = cfg.enabled && cfg.mode === 'cloud' && cfg.access_token && cfg.phone_number_id;
  if (cloud) {
    const business = (await getSetting('business', {})) || {};
    fetch(`https://graph.facebook.com/v22.0/${cfg.phone_number_id}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${cfg.access_token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: normalizePhone(customer.whatsapp || customer.mobile),
        type: 'text',
        text: { body: `Your ${business.name || 'Water Supply'} password reset code is ${code}. It expires in 15 minutes.` }
      }),
      signal: AbortSignal.timeout(15000)
    }).catch(() => {});
  }
  await activity(null, 'portal.forgot', 'customer', customer.id, 'Requested a password reset code');
  res.json({
    message: cloud ? 'A reset code has been sent to your WhatsApp number.' : 'Use the code below to reset your password.',
    dev_code: cloud ? undefined : code
  });
});

router.post('/reset-password', async (req, res) => {
  const { mobile, code, password } = req.body || {};
  const inputDigits = digits10(mobile);
  if (inputDigits.length < 10) return res.status(400).json({ error: 'Enter a valid mobile number' });
  if (!code) return res.status(400).json({ error: 'Enter the reset code' });
  if (!password || String(password).length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters' });
  const customer = (await db.all('SELECT * FROM customers')).find((c) => digits10(c.mobile) === inputDigits);
  if (!customer) return res.status(404).json({ error: 'No account found with this mobile number' });
  const reset = await db.get('SELECT * FROM password_resets WHERE customer_id = ? ORDER BY id DESC LIMIT 1', customer.id);
  if (!reset || reset.code !== String(code).trim()) return res.status(400).json({ error: 'Invalid reset code' });
  if (new Date(reset.expires_at).getTime() < Date.now()) return res.status(400).json({ error: 'This reset code has expired. Please request a new one.' });
  await db.run('UPDATE customers SET password_hash = ? WHERE id = ?', bcrypt.hashSync(String(password), 10), customer.id);
  await db.run('DELETE FROM password_resets WHERE customer_id = ?', customer.id);
  await activity(null, 'portal.reset', 'customer', customer.id, 'Reset portal password');
  res.json({ message: 'Password updated. You can sign in with your new password.' });
});

router.use(authenticate, requireCustomer);

async function getCustomer(req, res) {
  const customer = await db.get('SELECT id, code, name, mobile, whatsapp, address, area, bottle_price, bottles_required, status, joined_at FROM customers WHERE id = ?', req.user.id);
  if (!customer) {
    res.status(401).json({ error: 'Customer account not found' });
    return null;
  }
  return customer;
}

router.get('/business', async (req, res) => {
  const business = (await getSetting('business', {})) || {};
  res.json({
    name: business.name || 'AquaFlow Water Supply',
    tagline: business.tagline || 'Pure, safe & delivered on time',
    phone: business.phone || '',
    email: business.email || '',
    address: business.address || '',
    city: business.city || ''
  });
});

router.get('/me', async (req, res) => {
  const customer = await getCustomer(req, res);
  if (!customer) return;
  const stats = await getCustomerStats(customer.id);
  res.json({ customer, stats, currentMonth: currentMonth() });
});

router.put('/profile', async (req, res) => {
  const customer = await getCustomer(req, res);
  if (!customer) return;
  const { address, area, whatsapp } = req.body || {};
  const hasWhatsapp = whatsapp !== undefined && String(whatsapp).trim() !== '';
  if (hasWhatsapp && !isValidPakMobile(whatsapp)) {
    return res.status(400).json({ error: 'Please enter a valid 11-digit WhatsApp number (e.g. 03001234567)' });
  }
  const nextWhatsapp = whatsapp === undefined ? customer.whatsapp : (hasWhatsapp ? canonicalMobile(whatsapp) : '');
  await db.run('UPDATE customers SET address = ?, area = ?, whatsapp = ? WHERE id = ?',
    address ?? customer.address, area ?? customer.area, nextWhatsapp, customer.id);
  await activity(null, 'portal.profile', 'customer', customer.id, 'Customer updated profile details');
  res.json(await db.get('SELECT id, code, name, mobile, whatsapp, address, area, bottle_price, bottles_required, status, joined_at FROM customers WHERE id = ?', customer.id));
});

router.put('/password', async (req, res) => {
  const customer = await getCustomer(req, res);
  if (!customer) return;
  const { current_password, new_password } = req.body || {};
  if (!new_password || String(new_password).length < 6) {
    return res.status(400).json({ error: 'New password must be at least 6 characters' });
  }
  const row = await db.get('SELECT password_hash FROM customers WHERE id = ?', customer.id);
  if (!row || !row.password_hash || !bcrypt.compareSync(String(current_password || ''), row.password_hash)) {
    return res.status(400).json({ error: 'Current password is incorrect' });
  }
  await db.run('UPDATE customers SET password_hash = ? WHERE id = ?', bcrypt.hashSync(String(new_password), 10), customer.id);
  await db.run('DELETE FROM password_resets WHERE customer_id = ?', customer.id);
  await activity(null, 'portal.password', 'customer', customer.id, 'Changed portal password');
  res.json({ message: 'Password updated successfully' });
});

router.get('/overview', async (req, res) => {
  const customer = await getCustomer(req, res);
  if (!customer) return;
  const stats = await getCustomerStats(customer.id);
  const bill = await getMonthBill(customer.id, currentMonth());
  const deliveries = await db.all(`
    SELECT d.*, e.name AS employee_name FROM deliveries d LEFT JOIN employees e ON e.id = d.employee_id
    WHERE d.customer_id = ? ORDER BY d.delivery_date DESC, d.id DESC LIMIT 6
  `, customer.id);
  const orders = await db.all('SELECT * FROM orders WHERE customer_id = ? ORDER BY id DESC LIMIT 4', customer.id);
  const notices = await db.all(
    "SELECT * FROM notifications WHERE audience = 'customer' AND (customer_id = ? OR customer_id IS NULL) ORDER BY id DESC LIMIT 5",
    customer.id
  );
  const unread = (await db.get(
    "SELECT COUNT(*) AS c FROM notifications WHERE audience = 'customer' AND is_read = 0 AND (customer_id = ? OR customer_id IS NULL)",
    customer.id
  )).c;
  res.json({
    customer, stats, bill: { ...bill, label: monthLabel(bill.month) },
    deliveries, orders, notifications: notices, unread,
    activeOrders: orders.filter((o) => ['pending', 'processing'].includes(o.status)).length
  });
});

router.get('/deliveries', async (req, res) => {
  const customer = await getCustomer(req, res);
  if (!customer) return;
  const rows = await db.all(`
    SELECT d.*, e.name AS employee_name FROM deliveries d LEFT JOIN employees e ON e.id = d.employee_id
    WHERE d.customer_id = ? ORDER BY d.delivery_date DESC, d.id DESC LIMIT 200
  `, customer.id);
  const stats = await getCustomerStats(customer.id);
  res.json({ rows, stats });
});

router.get('/bills', async (req, res) => {
  const customer = await getCustomer(req, res);
  if (!customer) return;
  const rows = [];
  for (let i = 11; i >= 0; i--) {
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() - i);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const bill = await getMonthBill(customer.id, key);
    if (bill.due > 0 || bill.paid > 0 || i === 0) {
      rows.push({ ...bill, label: monthLabel(key) });
    }
  }
  rows.reverse();
  const stats = await getCustomerStats(customer.id);
  res.json({ rows, stats });
});

router.get('/payments', async (req, res) => {
  const customer = await getCustomer(req, res);
  if (!customer) return;
  const rows = await db.all('SELECT * FROM payments WHERE customer_id = ? ORDER BY payment_date DESC, id DESC LIMIT 200', customer.id);
  const stats = await getCustomerStats(customer.id);
  res.json({ rows, stats });
});

router.get('/orders', async (req, res) => {
  const customer = await getCustomer(req, res);
  if (!customer) return;
  const rows = await db.all('SELECT * FROM orders WHERE customer_id = ? ORDER BY id DESC LIMIT 100', customer.id);
  res.json(rows);
});

router.post('/orders', async (req, res) => {
  const customer = await getCustomer(req, res);
  if (!customer) return;
  if (customer.status !== 'active') return res.status(400).json({ error: 'Your account is not active. Please contact administration.' });
  const qty = Number(req.body?.qty);
  if (!Number.isInteger(qty) || qty <= 0 || qty > 100) return res.status(400).json({ error: 'Order quantity must be between 1 and 100 bottles' });
  const active = (await db.get("SELECT COUNT(*) AS c FROM orders WHERE customer_id = ? AND status IN ('pending', 'processing')", customer.id)).c;
  if (active >= 3) return res.status(400).json({ error: 'You already have active orders. Please wait for them to be processed.' });
  const info = await db.run('INSERT INTO orders (customer_id, qty, note, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
    customer.id, qty, String(req.body?.note || '').slice(0, 500), 'pending', nowIso(), nowIso());
  const id = info.lastInsertRowid;
  await notify('order', 'New order from customer portal', `${customer.name} ordered ${qty} bottles.`, 'admin');
  await notify('order', 'Order received', `Your order for ${qty} bottles has been received and is pending confirmation.`, 'customer', customer.id);
  await activity(null, 'portal.order', 'order', id, `${customer.name} submitted an order for ${qty} bottles`);
  res.status(201).json(await db.get('SELECT * FROM orders WHERE id = ?', id));
});

router.post('/contact', async (req, res) => {
  const customer = await getCustomer(req, res);
  if (!customer) return;
  const message = String(req.body?.message || '').trim();
  if (message.length < 3) return res.status(400).json({ error: 'Please write a message' });
  if (message.length > 1000) return res.status(400).json({ error: 'Message is too long' });
  await notify('contact', 'Message from customer', `${customer.name} (${customer.code}): ${message}`, 'admin');
  await notify('contact', 'Message sent', 'Your message has been sent to administration.', 'customer', customer.id);
  await activity(null, 'portal.contact', 'customer', customer.id, 'Customer sent a contact message');
  const wa = (await getSetting('whatsapp', {})) || {};
  res.status(201).json({ message: 'Your message has been sent to administration', whatsapp_mode: wa.mode || 'simulation' });
});

module.exports = router;
