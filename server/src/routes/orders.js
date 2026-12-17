const express = require('express');
const { db, nowIso } = require('../db');
const { requireAdmin } = require('../auth');
const { activity, notify, checkLowStock, todayStr } = require('../utils');

const router = express.Router();
const STATUSES = ['pending', 'processing', 'completed', 'cancelled'];

router.get('/', async (req, res) => {
  const status = req.query.status;
  const params = [];
  const clauses = [];
  if (status && STATUSES.includes(status)) {
    clauses.push('o.status = ?');
    params.push(status);
  }
  if (req.query.agent_id) {
    clauses.push('c.agent_id = ?');
    params.push(Number(req.query.agent_id));
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = await db.all(`
    SELECT o.*, c.name AS customer_name, c.code AS customer_code, c.mobile AS customer_mobile, c.area AS customer_area,
      c.bottle_price, c.agent_id, a.name AS agent_name
    FROM orders o JOIN customers c ON c.id = o.customer_id LEFT JOIN employees a ON a.id = c.agent_id
    ${where} ORDER BY CASE o.status WHEN 'pending' THEN 0 WHEN 'processing' THEN 1 ELSE 2 END, o.id DESC
  `, ...params);
  const counts = { pending: 0, processing: 0, completed: 0, cancelled: 0 };
  (await db.all('SELECT status, COUNT(*) AS c FROM orders GROUP BY status')).forEach((r) => { counts[r.status] = r.c; });
  res.json({ rows, counts });
});

router.post('/', async (req, res) => {
  const { customer_id, qty, note } = req.body || {};
  const customer = await db.get('SELECT * FROM customers WHERE id = ?', Number(customer_id));
  if (!customer) return res.status(400).json({ error: 'Customer is required' });
  const quantity = Number(qty);
  if (!Number.isInteger(quantity) || quantity <= 0) return res.status(400).json({ error: 'Order quantity must be a positive whole number' });
  const info = await db.run('INSERT INTO orders (customer_id, qty, note, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
    customer.id, quantity, note || '', 'pending', nowIso(), nowIso());
  const id = info.lastInsertRowid;
  await notify('order', 'New order received', `${customer.name} placed an order for ${quantity} bottles.`, 'admin');
  await activity(req.user.id, 'order.create', 'order', id, `Created order for ${customer.name} (${quantity} bottles)`);
  res.status(201).json(await db.get('SELECT * FROM orders WHERE id = ?', id));
});

router.put('/:id', async (req, res) => {
  const id = Number(req.params.id);
  const order = await db.get('SELECT o.*, c.name AS customer_name, c.status AS customer_status FROM orders o JOIN customers c ON c.id = o.customer_id WHERE o.id = ?', id);
  if (!order) return res.status(404).json({ error: 'Order not found' });
  const { status, qty, note } = req.body || {};
  if (status && !STATUSES.includes(status)) return res.status(400).json({ error: 'Invalid order status' });
  if (['processing', 'completed'].includes(status) && order.status === 'pending' && order.customer_status !== 'active') {
    return res.status(400).json({ error: 'Cannot approve an order for an inactive customer' });
  }
  if (qty !== undefined && (!Number.isInteger(Number(qty)) || Number(qty) <= 0)) return res.status(400).json({ error: 'Invalid quantity' });
  await db.run('UPDATE orders SET status = ?, qty = ?, note = ?, updated_at = ? WHERE id = ?',
    status || order.status, qty !== undefined ? Number(qty) : order.qty, note !== undefined ? note : order.note, nowIso(), id);
  if (status && status !== order.status) {
    await notify('order', 'Order updated', `Your order #${id} is now ${status}.`, 'customer', order.customer_id);
    await activity(req.user.id, 'order.update', 'order', id, `Order for ${order.customer_name} marked ${status}`);
  }
  res.json(await db.get('SELECT * FROM orders WHERE id = ?', id));
});

router.post('/:id/fulfill', async (req, res) => {
  const id = Number(req.params.id);
  const order = await db.get(`
    SELECT o.*, c.name AS customer_name, c.code AS customer_code, c.bottle_price, c.status AS customer_status, c.agent_id
    FROM orders o JOIN customers c ON c.id = o.customer_id WHERE o.id = ?
  `, id);
  if (!order) return res.status(404).json({ error: 'Order not found' });
  if (['completed', 'cancelled'].includes(order.status)) return res.status(400).json({ error: `Order is already ${order.status}` });
  if (order.customer_status !== 'active') return res.status(400).json({ error: 'Cannot fulfil an order for an inactive customer' });
  const inv = await db.get('SELECT * FROM inventory WHERE id = 1');
  if (inv.full_bottles < order.qty) return res.status(400).json({ error: `Not enough full bottles in inventory (available: ${inv.full_bottles})` });
  const employeeId = req.body?.employee_id ? Number(req.body.employee_id) : order.agent_id || null;
  const deliveryDate = req.body?.delivery_date || todayStr();
  const deliveryId = await db.tx(async (t) => {
    await t.run('UPDATE inventory SET full_bottles = full_bottles - ?, updated_at = ? WHERE id = 1', order.qty, nowIso());
    const info = await t.run(`
      INSERT INTO deliveries (customer_id, employee_id, qty, unit_price, delivery_date, empties_returned, status, notes, created_at)
      VALUES (?, ?, ?, ?, ?, 0, 'delivered', ?, ?)
    `, order.customer_id, employeeId, order.qty, order.bottle_price, deliveryDate, `Fulfilled order #${id}`, nowIso());
    await t.run("UPDATE orders SET status = 'completed', updated_at = ? WHERE id = ?", nowIso(), id);
    return info.lastInsertRowid;
  });
  await notify('delivery', 'Delivery completed', `Your order for ${order.qty} bottles has been delivered.`, 'customer', order.customer_id);
  await notify('order', 'Order fulfilled', `Order #${id} for ${order.customer_name} was fulfilled.`, 'admin');
  await checkLowStock();
  await activity(req.user.id, 'order.fulfill', 'order', id, `Fulfilled order #${id} as delivery #${deliveryId}`);
  res.json({ message: 'Order fulfilled', delivery_id: deliveryId });
});

router.delete('/:id', requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  const order = await db.get('SELECT * FROM orders WHERE id = ?', id);
  if (!order) return res.status(404).json({ error: 'Order not found' });
  await db.run('DELETE FROM orders WHERE id = ?', id);
  await activity(req.user.id, 'order.delete', 'order', id, `Deleted order #${id}`);
  res.json({ message: 'Order deleted' });
});

module.exports = router;
