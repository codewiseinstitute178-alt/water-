const express = require('express');
const { db, nowIso } = require('../db');
const { requireAdmin } = require('../auth');
const { activity, todayStr } = require('../utils');

const router = express.Router();

router.get('/', async (req, res) => {
  const employees = await db.all('SELECT * FROM employees ORDER BY id DESC');
  const aggregate = await db.all(`
    SELECT employee_id,
      COUNT(*) AS deliveries,
      SUM(CASE WHEN status = 'delivered' THEN 1 ELSE 0 END) AS completed,
      SUM(CASE WHEN status = 'delivered' THEN qty ELSE 0 END) AS bottles,
      COUNT(DISTINCT customer_id) AS customers,
      MAX(delivery_date) AS last_delivery,
      COALESCE(SUM(CASE WHEN status = 'delivered' THEN qty * unit_price ELSE 0 END), 0) AS revenue
    FROM deliveries WHERE employee_id IS NOT NULL GROUP BY employee_id
  `);
  const map = Object.fromEntries(aggregate.map((a) => [a.employee_id, a]));
  const assigned = await db.all('SELECT agent_id, COUNT(*) AS c FROM customers WHERE agent_id IS NOT NULL GROUP BY agent_id');
  const assignedMap = Object.fromEntries(assigned.map((a) => [a.agent_id, a.c]));
  res.json(employees.map((e) => ({
    ...e,
    deliveries: map[e.id]?.deliveries || 0,
    completed: map[e.id]?.completed || 0,
    bottles: map[e.id]?.bottles || 0,
    customers: map[e.id]?.customers || 0,
    assigned_customers: assignedMap[e.id] || 0,
    revenue: map[e.id]?.revenue || 0,
    last_delivery: map[e.id]?.last_delivery || null
  })));
});

router.post('/', async (req, res) => {
  const { name, phone, area, status, joined_at } = req.body || {};
  if (!name || !String(name).trim()) return res.status(400).json({ error: 'Agent name is required' });
  if (status && !['active', 'inactive'].includes(status)) return res.status(400).json({ error: 'Invalid status' });
  const info = await db.run('INSERT INTO employees (name, phone, area, status, joined_at, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    String(name).trim(), phone || '', area || '', status || 'active', joined_at || todayStr(), nowIso());
  const id = info.lastInsertRowid;
  await activity(req.user.id, 'employee.create', 'employee', id, `Added delivery agent ${name}`);
  res.status(201).json(await db.get('SELECT * FROM employees WHERE id = ?', id));
});

router.put('/:id', async (req, res) => {
  const id = Number(req.params.id);
  const existing = await db.get('SELECT * FROM employees WHERE id = ?', id);
  if (!existing) return res.status(404).json({ error: 'Agent not found' });
  const { name, phone, area, status, joined_at } = req.body || {};
  if (!name || !String(name).trim()) return res.status(400).json({ error: 'Agent name is required' });
  if (status && !['active', 'inactive'].includes(status)) return res.status(400).json({ error: 'Invalid status' });
  await db.run('UPDATE employees SET name = ?, phone = ?, area = ?, status = ?, joined_at = ? WHERE id = ?',
    String(name).trim(), phone ?? existing.phone, area ?? existing.area, status || existing.status, joined_at || existing.joined_at, id);
  await activity(req.user.id, 'employee.update', 'employee', id, `Updated delivery agent ${name}`);
  res.json(await db.get('SELECT * FROM employees WHERE id = ?', id));
});

router.delete('/:id', requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  const existing = await db.get('SELECT * FROM employees WHERE id = ?', id);
  if (!existing) return res.status(404).json({ error: 'Agent not found' });
  await db.run('DELETE FROM employees WHERE id = ?', id);
  await activity(req.user.id, 'employee.delete', 'employee', id, `Deleted delivery agent ${existing.name}`);
  res.json({ message: 'Agent removed' });
});

module.exports = router;
