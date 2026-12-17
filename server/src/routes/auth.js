const express = require('express');
const bcrypt = require('bcryptjs');
const { db, nowIso } = require('../db');
const { authenticate, requireAdmin, signAdmin } = require('../auth');
const { activity } = require('../utils');

const router = express.Router();
const attempts = new Map();

function rateLimited(key) {
  const now = Date.now();
  const list = (attempts.get(key) || []).filter((t) => now - t < 15 * 60 * 1000);
  attempts.set(key, list);
  return list.length >= 8;
}
function recordAttempt(key, success) {
  if (success) { attempts.delete(key); return; }
  const list = attempts.get(key) || [];
  list.push(Date.now());
  attempts.set(key, list);
}

router.post('/login', async (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) return res.status(400).json({ error: 'Email and password are required' });
  const key = `${req.ip}:${String(email).toLowerCase()}`;
  if (rateLimited(key)) return res.status(429).json({ error: 'Too many attempts. Please try again later.' });
  const admin = await db.get('SELECT * FROM admins WHERE lower(email) = lower(?)', email);
  if (!admin || admin.status !== 'active' || !bcrypt.compareSync(password, admin.password_hash)) {
    recordAttempt(key, false);
    return res.status(401).json({ error: 'Invalid email or password' });
  }
  recordAttempt(key, true);
  await activity(admin.id, 'auth.login', 'admin', admin.id, 'Signed in to admin panel');
  res.json({
    token: await signAdmin(admin),
    admin: { id: admin.id, name: admin.name, email: admin.email, role: admin.role, phone: admin.phone }
  });
});

router.get('/me', authenticate, async (req, res) => {
  if (req.user.kind !== 'admin') return res.status(403).json({ error: 'Admin access required' });
  const admin = await db.get('SELECT id, name, email, role, phone, status, created_at FROM admins WHERE id = ?', req.user.id);
  if (!admin) return res.status(401).json({ error: 'Account not found' });
  res.json(admin);
});

router.post('/change-password', authenticate, async (req, res) => {
  if (req.user.kind !== 'admin') return res.status(403).json({ error: 'Admin panel access required' });
  const { current_password, new_password } = req.body || {};
  if (!new_password || new_password.length < 8) return res.status(400).json({ error: 'New password must be at least 8 characters' });
  const admin = await db.get('SELECT * FROM admins WHERE id = ?', req.user.id);
  if (!admin || !bcrypt.compareSync(current_password || '', admin.password_hash)) {
    return res.status(400).json({ error: 'Current password is incorrect' });
  }
  await db.run('UPDATE admins SET password_hash = ? WHERE id = ?', bcrypt.hashSync(new_password, 10), admin.id);
  await activity(admin.id, 'auth.password', 'admin', admin.id, 'Changed own password');
  res.json({ message: 'Password updated successfully' });
});

router.get('/team', authenticate, requireAdmin, async (req, res) => {
  const rows = await db.all('SELECT id, name, email, role, phone, status, created_at FROM admins ORDER BY id');
  res.json(rows);
});

router.post('/team', authenticate, requireAdmin, async (req, res) => {
  const { name, email, password, role, phone } = req.body || {};
  if (!name || !email || !password) return res.status(400).json({ error: 'Name, email and password are required' });
  if (password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters' });
  if (!['admin', 'staff'].includes(role || 'staff')) return res.status(400).json({ error: 'Invalid role' });
  const exists = await db.get('SELECT id FROM admins WHERE lower(email) = lower(?)', email);
  if (exists) return res.status(400).json({ error: 'Email already in use' });
  const info = await db.run(
    'INSERT INTO admins (name, email, password_hash, role, phone, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    name, email, bcrypt.hashSync(password, 10), role || 'staff', phone || '', 'active', nowIso()
  );
  const id = info.lastInsertRowid;
  await activity(req.user.id, 'team.create', 'admin', id, `Added ${name} as ${role || 'staff'}`);
  res.status(201).json(await db.get('SELECT id, name, email, role, phone, status, created_at FROM admins WHERE id = ?', id));
});

router.put('/team/:id', authenticate, requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  const target = await db.get('SELECT * FROM admins WHERE id = ?', id);
  if (!target) return res.status(404).json({ error: 'Team member not found' });
  const { name, role, status, phone, password } = req.body || {};
  if (id === req.user.id && (status === 'blocked' || role === 'staff')) {
    return res.status(400).json({ error: 'You cannot remove your own admin access' });
  }
  if (role && !['admin', 'staff'].includes(role)) return res.status(400).json({ error: 'Invalid role' });
  if (password && password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters' });
  await db.run('UPDATE admins SET name = ?, role = ?, status = ?, phone = ? WHERE id = ?',
    name || target.name, role || target.role, status || target.status, phone !== undefined ? phone : target.phone, id);
  if (password) await db.run('UPDATE admins SET password_hash = ? WHERE id = ?', bcrypt.hashSync(password, 10), id);
  await activity(req.user.id, 'team.update', 'admin', id, `Updated team member ${name || target.name}`);
  res.json(await db.get('SELECT id, name, email, role, phone, status, created_at FROM admins WHERE id = ?', id));
});

router.delete('/team/:id', authenticate, requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  if (id === req.user.id) return res.status(400).json({ error: 'You cannot delete your own account' });
  const target = await db.get('SELECT * FROM admins WHERE id = ?', id);
  if (!target) return res.status(404).json({ error: 'Team member not found' });
  await db.run('DELETE FROM admins WHERE id = ?', id);
  await activity(req.user.id, 'team.delete', 'admin', id, `Removed team member ${target.name}`);
  res.json({ message: 'Team member removed' });
});

module.exports = router;
