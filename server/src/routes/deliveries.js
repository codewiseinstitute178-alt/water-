const express = require('express');
const { db, nowIso } = require('../db');
const { activity, notify, checkLowStock, todayStr, currentMonth } = require('../utils');

const router = express.Router();

function validate(body, customer) {
  if (!body.customer_id) return 'Customer is required';
  if (!customer) return 'Customer not found';
  const qty = Number(body.qty);
  if (!Number.isInteger(qty) || qty <= 0) return 'Bottle quantity must be a positive whole number';
  const empties = Number(body.empties_returned ?? 0);
  if (!Number.isInteger(empties) || empties < 0) return 'Empty bottles returned must be zero or more';
  if (body.status && !['delivered', 'pending'].includes(body.status)) return 'Invalid delivery status';
  if (body.delivery_date && !/^\d{4}-\d{2}-\d{2}$/.test(body.delivery_date)) return 'Invalid delivery date';
  const price = Number(body.unit_price ?? customer.bottle_price);
  if (Number.isNaN(price) || price <= 0) return 'Unit price must be greater than zero';
  return null;
}

router.get('/', async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(5, Number(req.query.limit) || 20));
  const offset = (page - 1) * limit;
  const clauses = [];
  const params = [];
  if (req.query.date) { clauses.push('d.delivery_date = ?'); params.push(req.query.date); }
  if (req.query.customer_id) { clauses.push('d.customer_id = ?'); params.push(Number(req.query.customer_id)); }
  if (req.query.employee_id || req.query.agent_id) { clauses.push('d.employee_id = ?'); params.push(Number(req.query.employee_id || req.query.agent_id)); }
  if (req.query.status && ['delivered', 'pending'].includes(req.query.status)) { clauses.push('d.status = ?'); params.push(req.query.status); }
  if (req.query.search) {
    clauses.push('(c.name LIKE ? OR c.code LIKE ? OR c.mobile LIKE ?)');
    const q = `%${req.query.search}%`;
    params.push(q, q, q);
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const total = (await db.get(`SELECT COUNT(*) AS c FROM deliveries d JOIN customers c ON c.id = d.customer_id ${where}`, ...params)).c;
  const rows = await db.all(`
    SELECT d.*, c.name AS customer_name, c.code AS customer_code, c.mobile AS customer_mobile, c.area AS customer_area,
      d.employee_id AS agent_id, e.name AS employee_name, e.name AS agent_name
    FROM deliveries d
    JOIN customers c ON c.id = d.customer_id
    LEFT JOIN employees e ON e.id = d.employee_id
    ${where}
    ORDER BY d.delivery_date DESC, d.id DESC
    LIMIT ? OFFSET ?
  `, ...params, limit, offset);
  const today = todayStr();
  const month = currentMonth();
  const summary = {
    today: await db.get("SELECT COALESCE(SUM(qty), 0) AS bottles, COUNT(*) AS count FROM deliveries WHERE status = 'delivered' AND delivery_date = ?", today),
    month: await db.get("SELECT COALESCE(SUM(qty), 0) AS bottles, COUNT(*) AS count FROM deliveries WHERE status = 'delivered' AND substr(delivery_date, 1, 7) = ?", month),
    pending: (await db.get("SELECT COUNT(*) AS count FROM deliveries WHERE status = 'pending'")).count
  };
  res.json({ rows, total, page, pages: Math.max(1, Math.ceil(total / limit)), summary });
});

router.post('/', async (req, res) => {
  const body = req.body || {};
  const customer = await db.get('SELECT * FROM customers WHERE id = ?', Number(body.customer_id));
  const err = validate(body, customer);
  if (err) return res.status(400).json({ error: err });
  if (customer.status !== 'active') return res.status(400).json({ error: 'Cannot create a delivery for an inactive customer' });
  const status = body.status || 'delivered';
  const qty = Number(body.qty);
  const empties = Number(body.empties_returned ?? 0);
  const unitPrice = Number(body.unit_price ?? customer.bottle_price);
  const deliveryDate = body.delivery_date || todayStr();
  const employeeId = body.employee_id ? Number(body.employee_id) : null;

  const id = await db.tx(async (t) => {
    if (status === 'delivered') {
      const inv = await t.get('SELECT * FROM inventory WHERE id = 1');
      if (!inv || inv.full_bottles < qty) {
        const e = new Error(`Not enough full bottles in inventory (available: ${inv ? inv.full_bottles : 0})`);
        e.status = 400;
        throw e;
      }
      await t.run('UPDATE inventory SET full_bottles = full_bottles - ?, empty_bottles = empty_bottles + ?, updated_at = ? WHERE id = 1',
        qty, empties, nowIso());
    }
    const info = await t.run(`
      INSERT INTO deliveries (customer_id, employee_id, qty, unit_price, delivery_date, empties_returned, status, notes, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, customer.id, employeeId, qty, unitPrice, deliveryDate, empties, status, body.notes || '', nowIso());
    return info.lastInsertRowid;
  });
  await notify('delivery', 'New delivery recorded', `${qty} bottles ${status === 'delivered' ? 'delivered to' : 'scheduled for'} ${customer.name}.`, 'admin');
  if (status === 'delivered') await notify('delivery', 'Delivery completed', `Your delivery of ${qty} bottles has been completed.`, 'customer', customer.id);
  await checkLowStock();
  const agent = employeeId ? await db.get('SELECT name FROM employees WHERE id = ?', employeeId) : null;
  await activity(req.user.id, 'delivery.create', 'delivery', id, `${qty} bottles for ${customer.name} (${status})${agent ? ` by ${agent.name}` : ''}`);
  res.status(201).json(await db.get('SELECT * FROM deliveries WHERE id = ?', id));
});

router.put('/:id', async (req, res) => {
  const id = Number(req.params.id);
  const existing = await db.get('SELECT * FROM deliveries WHERE id = ?', id);
  if (!existing) return res.status(404).json({ error: 'Delivery not found' });
  const body = { ...existing, ...req.body };
  const customer = await db.get('SELECT * FROM customers WHERE id = ?', Number(body.customer_id));
  const err = validate(body, customer);
  if (err) return res.status(400).json({ error: err });
  const newStatus = body.status || existing.status;
  if (newStatus === 'delivered' && existing.status !== 'delivered' && customer.status !== 'active') {
    return res.status(400).json({ error: 'Cannot approve a delivery for an inactive customer' });
  }
  const newQty = Number(body.qty);
  const newEmpties = Number(body.empties_returned ?? 0);
  const deltaFull = (newStatus === 'delivered' ? newQty : 0) - (existing.status === 'delivered' ? existing.qty : 0);
  const deltaEmpty = (newStatus === 'delivered' ? newEmpties : 0) - (existing.status === 'delivered' ? existing.empties_returned : 0);

  const inv = await db.get('SELECT * FROM inventory WHERE id = 1');
  if (inv.full_bottles - deltaFull < 0) {
    return res.status(400).json({ error: `Not enough full bottles in inventory (available: ${inv.full_bottles})` });
  }
  if (inv.empty_bottles + deltaEmpty < 0) {
    return res.status(400).json({ error: 'Empty bottle inventory cannot go negative' });
  }
  await db.tx(async (t) => {
    await t.run('UPDATE inventory SET full_bottles = full_bottles - ?, empty_bottles = empty_bottles + ?, updated_at = ? WHERE id = 1',
      deltaFull, deltaEmpty, nowIso());
    await t.run(`
      UPDATE deliveries SET customer_id = ?, employee_id = ?, qty = ?, unit_price = ?, delivery_date = ?, empties_returned = ?, status = ?, notes = ?
      WHERE id = ?
    `,
      customer.id,
      body.employee_id ? Number(body.employee_id) : null,
      newQty,
      Number(body.unit_price ?? customer.bottle_price),
      body.delivery_date || existing.delivery_date,
      newEmpties,
      newStatus,
      body.notes ?? existing.notes,
      id
    );
  });
  if (newStatus === 'delivered' && existing.status !== 'delivered') {
    await notify('delivery', 'Delivery completed', `Your delivery of ${newQty} bottles has been completed.`, 'customer', customer.id);
  }
  await checkLowStock();
  await activity(req.user.id, 'delivery.update', 'delivery', id, `Updated delivery for ${customer.name}`);
  res.json(await db.get('SELECT * FROM deliveries WHERE id = ?', id));
});

router.delete('/:id', async (req, res) => {
  const id = Number(req.params.id);
  const existing = await db.get('SELECT d.*, c.name AS customer_name FROM deliveries d JOIN customers c ON c.id = d.customer_id WHERE d.id = ?', id);
  if (!existing) return res.status(404).json({ error: 'Delivery not found' });
  await db.tx(async (t) => {
    if (existing.status === 'delivered') {
      await t.run('UPDATE inventory SET full_bottles = full_bottles + ?, empty_bottles = MAX(0, empty_bottles - ?), updated_at = ? WHERE id = 1',
        existing.qty, existing.empties_returned, nowIso());
    }
    await t.run('DELETE FROM deliveries WHERE id = ?', id);
  });
  await activity(req.user.id, 'delivery.delete', 'delivery', id, `Deleted delivery for ${existing.customer_name}`);
  res.json({ message: 'Delivery deleted and inventory restored' });
});

module.exports = router;
