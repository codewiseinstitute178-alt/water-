const express = require('express');
const { db } = require('../db');
const { activity } = require('../utils');

const router = express.Router();

router.get('/', async (req, res) => {
  const audience = req.user.kind === 'customer' ? 'customer' : 'admin';
  const clauses = ['audience = ?'];
  const params = [audience];
  if (req.user.kind === 'customer') {
    clauses.push('(customer_id = ? OR customer_id IS NULL)');
    params.push(req.user.id);
  }
  const rows = await db.all(`SELECT * FROM notifications WHERE ${clauses.join(' AND ')} ORDER BY id DESC LIMIT 60`, ...params);
  const unread = rows.filter((r) => !r.is_read).length;
  res.json({ rows, unread });
});

router.put('/read-all', async (req, res) => {
  if (req.user.kind === 'customer') {
    await db.run("UPDATE notifications SET is_read = 1 WHERE audience = 'customer' AND (customer_id = ? OR customer_id IS NULL)", req.user.id);
  } else {
    await db.run("UPDATE notifications SET is_read = 1 WHERE audience = 'admin'");
  }
  res.json({ message: 'All notifications marked as read' });
});

router.put('/:id/read', async (req, res) => {
  const audience = req.user.kind === 'customer' ? 'customer' : 'admin';
  await db.run('UPDATE notifications SET is_read = 1 WHERE id = ? AND audience = ?', Number(req.params.id), audience);
  res.json({ message: 'Notification marked as read' });
});

router.delete('/clear', async (req, res) => {
  const audience = req.user.kind === 'customer' ? 'customer' : 'admin';
  await db.run('DELETE FROM notifications WHERE audience = ? AND is_read = 1', audience);
  await activity(req.user.kind === 'admin' ? req.user.id : null, 'notifications.clear', 'notification', null, 'Cleared read notifications');
  res.json({ message: 'Read notifications cleared' });
});

module.exports = router;
