const express = require('express');
const bcrypt = require('bcryptjs');
const { db, nowIso, getSetting } = require('../db');
const { requireAdmin } = require('../auth');
const {
  activity, notify, duePaidMaps, getCustomerStats, getMonthBill,
  todayStr, monthLabel, canonicalMobile, isValidPakMobile
} = require('../utils');

const router = express.Router();

function validateCustomer(body, existing = null) {
  if (!body.name || !String(body.name).trim()) return 'Full name is required';
  const mobileChanged = !existing || canonicalMobile(body.mobile) !== canonicalMobile(existing.mobile);
  if (mobileChanged && (!body.mobile || !isValidPakMobile(body.mobile))) return 'Enter a valid 11-digit mobile number (e.g. 03001234567)';
  if (body.bottle_price !== undefined && (Number.isNaN(Number(body.bottle_price)) || Number(body.bottle_price) <= 0)) return 'Bottle price must be greater than zero';
  if (body.bottles_required !== undefined && (Number.isNaN(Number(body.bottles_required)) || Number(body.bottles_required) < 1)) return 'Bottles required must be at least 1';
  if (body.status && !['active', 'inactive', 'pending'].includes(body.status)) return 'Invalid account status';
  if (!existing && body.portal_password && String(body.portal_password).length < 6) return 'Portal password must be at least 6 characters';
  return null;
}

const CUSTOMER_SELECT = `
  SELECT c.id, c.code, c.name, c.mobile, c.whatsapp, c.address, c.area, c.bottle_price,
    c.bottles_required, c.status, c.joined_at, c.notes, c.created_at, c.agent_id, e.name AS agent_name
  FROM customers c LEFT JOIN employees e ON e.id = c.agent_id`;

router.get('/', async (req, res) => {
  const search = String(req.query.search || '').trim();
  const status = req.query.status;
  const params = [];
  let where = '1=1';
  if (search) {
    where += ' AND (c.name LIKE ? OR c.mobile LIKE ? OR c.code LIKE ? OR c.area LIKE ? OR e.name LIKE ?)';
    const q = `%${search}%`;
    params.push(q, q, q, q, q);
  }
  if (status && ['active', 'inactive', 'pending'].includes(status)) {
    where += ' AND c.status = ?';
    params.push(status);
  }
  if (req.query.agent_id) {
    where += ' AND c.agent_id = ?';
    params.push(Number(req.query.agent_id));
  }
  const customers = await db.all(`${CUSTOMER_SELECT} WHERE ${where} ORDER BY c.id DESC`, ...params);
  const aggregate = await db.all(`
    SELECT customer_id, SUM(qty) AS supplied, SUM(qty - empties_returned) AS empties, MAX(delivery_date) AS last_delivery
    FROM deliveries WHERE status = 'delivered' GROUP BY customer_id
  `);
  const aggMap = Object.fromEntries(aggregate.map((r) => [r.customer_id, r]));
  const balances = await duePaidMaps();
  const rows = customers.map((c) => ({
    ...c,
    bottles_supplied: aggMap[c.id]?.supplied || 0,
    empties_held: Math.max(0, aggMap[c.id]?.empties || 0),
    last_delivery: aggMap[c.id]?.last_delivery || null,
    pending_balance: balances[c.id]?.balance || 0
  }));
  res.json(rows);
});

router.get('/:id', async (req, res) => {
  const id = Number(req.params.id);
  const customer = await db.get(`${CUSTOMER_SELECT} WHERE c.id = ?`, id);
  if (!customer) return res.status(404).json({ error: 'Customer not found' });
  const stats = await getCustomerStats(id);
  const deliveries = await db.all(`
    SELECT d.*, e.name AS employee_name FROM deliveries d LEFT JOIN employees e ON e.id = d.employee_id
    WHERE d.customer_id = ? ORDER BY d.delivery_date DESC, d.id DESC LIMIT 10
  `, id);
  const payments = await db.all(`
    SELECT p.*, a.name AS agent_name FROM payments p LEFT JOIN employees a ON a.id = p.agent_id
    WHERE p.customer_id = ? ORDER BY p.payment_date DESC, p.id DESC LIMIT 10
  `, id);
  const orders = await db.all('SELECT * FROM orders WHERE customer_id = ? ORDER BY id DESC LIMIT 5', id);
  const months = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() - i);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const bill = await getMonthBill(id, key);
    months.push({ ...bill, label: monthLabel(key) });
  }
  res.json({ customer, stats, deliveries, payments, orders, months });
});

router.post('/', async (req, res) => {
  const err = validateCustomer(req.body);
  if (err) return res.status(400).json({ error: err });
  const body = req.body;
  const inputDigits = canonicalMobile(body.mobile);
  const exists = (await db.all('SELECT id, mobile FROM customers')).find((c) => canonicalMobile(c.mobile) === inputDigits);
  if (exists) return res.status(400).json({ error: 'A customer with this mobile number already exists' });
  const defaultPrice = await getSetting('default_bottle_price', 180);
  const password = body.portal_password ? String(body.portal_password) : 'customer123';
  const agentId = body.agent_id ? Number(body.agent_id) : null;
  if (agentId && !(await db.get('SELECT id FROM employees WHERE id = ?', agentId))) return res.status(400).json({ error: 'Assigned agent not found' });
  const info = await db.run(`
    INSERT INTO customers (name, mobile, whatsapp, address, area, bottle_price, bottles_required, status, password_hash, joined_at, notes, created_at, agent_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `,
    String(body.name).trim(),
    canonicalMobile(body.mobile),
    body.whatsapp ? canonicalMobile(body.whatsapp) : canonicalMobile(body.mobile),
    body.address || '',
    body.area || '',
    Number(body.bottle_price ?? defaultPrice),
    Number(body.bottles_required ?? 4),
    body.status || 'active',
    bcrypt.hashSync(password, 10),
    body.joined_at || todayStr(),
    body.notes || '',
    nowIso(),
    agentId
  );
  const id = info.lastInsertRowid;
  await db.run('UPDATE customers SET code = ? WHERE id = ?', `CUS-${1000 + id}`, id);
  await notify('customer', 'New customer registered', `${body.name} was added as a new customer.`, 'admin');
  await activity(req.user.id, 'customer.create', 'customer', id, `Added customer ${body.name}`);
  res.status(201).json(await db.get(`${CUSTOMER_SELECT} WHERE c.id = ?`, id));
});

router.put('/:id', async (req, res) => {
  const id = Number(req.params.id);
  const existing = await db.get('SELECT * FROM customers WHERE id = ?', id);
  if (!existing) return res.status(404).json({ error: 'Customer not found' });
  const body = { ...existing, ...req.body };
  const err = validateCustomer(body, existing);
  if (err) return res.status(400).json({ error: err });
  const inputDigits = canonicalMobile(body.mobile);
  const duplicate = (await db.all('SELECT id, mobile FROM customers WHERE id <> ?', id))
    .find((c) => canonicalMobile(c.mobile) === inputDigits);
  if (duplicate) return res.status(400).json({ error: 'A customer with this mobile number already exists' });
  const agentId = body.agent_id === '' || body.agent_id === null ? null : Number(body.agent_id ?? existing.agent_id);
  if (agentId && !(await db.get('SELECT id FROM employees WHERE id = ?', agentId))) return res.status(400).json({ error: 'Assigned agent not found' });
  await db.run(`
    UPDATE customers SET name = ?, mobile = ?, whatsapp = ?, address = ?, area = ?, bottle_price = ?, bottles_required = ?, status = ?, joined_at = ?, notes = ?, agent_id = ?
    WHERE id = ?
  `,
    body.name ?? existing.name,
    canonicalMobile(body.mobile ?? existing.mobile),
    body.whatsapp ? canonicalMobile(body.whatsapp) : '',
    body.address ?? existing.address,
    body.area ?? existing.area,
    Number(body.bottle_price ?? existing.bottle_price),
    Number(body.bottles_required ?? existing.bottles_required),
    body.status ?? existing.status,
    body.joined_at ?? existing.joined_at,
    body.notes ?? existing.notes,
    agentId,
    id
  );
  if (body.portal_password && String(body.portal_password).length >= 6) {
    await db.run('UPDATE customers SET password_hash = ? WHERE id = ?', bcrypt.hashSync(String(body.portal_password), 10), id);
  }
  if (body.status && body.status !== existing.status) {
    await notify('customer', 'Account status updated', `${existing.name}'s account is now ${body.status}.`, 'admin');
  }
  await activity(req.user.id, 'customer.update', 'customer', id, `Updated customer ${body.name || existing.name}`);
  res.json(await db.get(`${CUSTOMER_SELECT} WHERE c.id = ?`, id));
});

router.delete('/:id', requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  const customer = await db.get('SELECT * FROM customers WHERE id = ?', id);
  if (!customer) return res.status(404).json({ error: 'Customer not found' });
  const counts = {
    deliveries: (await db.get('SELECT COUNT(*) AS c FROM deliveries WHERE customer_id = ?', id)).c,
    payments: (await db.get('SELECT COUNT(*) AS c FROM payments WHERE customer_id = ?', id)).c
  };
  await db.tx(async (t) => {
    await t.run('DELETE FROM password_resets WHERE customer_id = ?', id);
    await t.run('DELETE FROM whatsapp_messages WHERE customer_id = ?', id);
    await t.run('DELETE FROM notifications WHERE customer_id = ?', id);
    await t.run('DELETE FROM orders WHERE customer_id = ?', id);
    await t.run('DELETE FROM payments WHERE customer_id = ?', id);
    await t.run('DELETE FROM deliveries WHERE customer_id = ?', id);
    await t.run('DELETE FROM customers WHERE id = ?', id);
  });
  await activity(req.user.id, 'customer.delete', 'customer', id, `Deleted customer ${customer.name} (${counts.deliveries} deliveries, ${counts.payments} payments)`);
  res.json({ message: 'Customer and related records deleted' });
});

module.exports = router;
