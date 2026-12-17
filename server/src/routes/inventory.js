const express = require('express');
const { db, nowIso } = require('../db');
const { activity, notify, checkLowStock, getInventoryState } = require('../utils');

const router = express.Router();

router.get('/', async (req, res) => {
  const state = await getInventoryState();
  const moves = await db.all(`
    SELECT m.*, a.name AS admin_name FROM inventory_moves m LEFT JOIN admins a ON a.id = m.admin_id
    ORDER BY m.id DESC LIMIT 50
  `);
  res.json({ ...state, moves });
});

router.post('/stock-in', async (req, res) => {
  const qty = Number(req.body?.qty);
  if (!Number.isInteger(qty) || qty <= 0) return res.status(400).json({ error: 'Quantity must be a positive whole number' });
  await db.tx(async (t) => {
    await t.run('UPDATE inventory SET full_bottles = full_bottles + ?, updated_at = ? WHERE id = 1', qty, nowIso());
    await t.run('INSERT INTO inventory_moves (type, qty, field, note, admin_id, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      'stock_in', qty, 'full_bottles', req.body?.note || 'Stock received', req.user.id, nowIso());
  });
  await activity(req.user.id, 'inventory.stock_in', 'inventory', 1, `Received ${qty} full bottles`);
  res.json(await getInventoryState());
});

router.post('/damage', async (req, res) => {
  const qty = Number(req.body?.qty);
  const source = req.body?.source === 'empty' ? 'empty' : 'full';
  if (!Number.isInteger(qty) || qty <= 0) return res.status(400).json({ error: 'Quantity must be a positive whole number' });
  const inv = await db.get('SELECT * FROM inventory WHERE id = 1');
  const available = source === 'full' ? inv.full_bottles : inv.empty_bottles;
  if (available < qty) return res.status(400).json({ error: `Not enough ${source} bottles available (${available})` });
  await db.tx(async (t) => {
    if (source === 'full') {
      await t.run('UPDATE inventory SET full_bottles = full_bottles - ?, damaged_bottles = damaged_bottles + ?, updated_at = ? WHERE id = 1', qty, qty, nowIso());
    } else {
      await t.run('UPDATE inventory SET empty_bottles = empty_bottles - ?, damaged_bottles = damaged_bottles + ?, updated_at = ? WHERE id = 1', qty, qty, nowIso());
    }
    await t.run('INSERT INTO inventory_moves (type, qty, field, note, admin_id, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      'damage', qty, `${source}_bottles`, req.body?.note || 'Damaged bottles recorded', req.user.id, nowIso());
  });
  await notify('stock', 'Damaged bottles recorded', `${qty} ${source} bottles were marked as damaged.`, 'admin');
  await checkLowStock();
  await activity(req.user.id, 'inventory.damage', 'inventory', 1, `${qty} ${source} bottles damaged`);
  res.json(await getInventoryState());
});

router.post('/adjust', async (req, res) => {
  const field = req.body?.field;
  const delta = Number(req.body?.delta);
  const columns = { full: 'full_bottles', empty: 'empty_bottles', damaged: 'damaged_bottles' };
  if (!columns[field]) return res.status(400).json({ error: 'Invalid inventory field' });
  if (!Number.isInteger(delta) || delta === 0) return res.status(400).json({ error: 'Adjustment must be a non-zero whole number' });
  const inv = await db.get('SELECT * FROM inventory WHERE id = 1');
  if (inv[columns[field]] + delta < 0) return res.status(400).json({ error: 'Inventory cannot go negative' });
  await db.run(`UPDATE inventory SET ${columns[field]} = ${columns[field]} + ?, updated_at = ? WHERE id = 1`, delta, nowIso());
  await db.run('INSERT INTO inventory_moves (type, qty, field, note, admin_id, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    'adjustment', Math.abs(delta), columns[field], req.body?.note || `Adjusted by ${delta}`, req.user.id, nowIso());
  await checkLowStock();
  await activity(req.user.id, 'inventory.adjust', 'inventory', 1, `Adjusted ${field} inventory by ${delta}`);
  res.json(await getInventoryState());
});

module.exports = router;
