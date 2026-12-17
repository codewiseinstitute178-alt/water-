const express = require('express');
const os = require('os');
const { db, getSetting, setSetting, saveBackup, restoreDatabase, dumpDatabase, nowIso } = require('../db');
const { requireAdmin } = require('../auth');
const { activity, todayStr, canonicalMobile } = require('../utils');

const router = express.Router();
const BACKUP_RE = /^water-\d{4}-\d{2}-\d{2}\.json$/;

async function settingsPayload() {
  return {
    business: (await getSetting('business', {})) || {},
    low_stock_threshold: await getSetting('low_stock_threshold', 150),
    default_bottle_price: await getSetting('default_bottle_price', 180),
    registration_approval: (await getSetting('registration_approval', true)) !== false
  };
}

router.get('/', async (req, res) => {
  res.json(await settingsPayload());
});

router.put('/', requireAdmin, async (req, res) => {
  const body = req.body || {};
  const business = (await getSetting('business', {})) || {};
  const nextBusiness = {
    ...business,
    ...(body.business && typeof body.business === 'object' ? body.business : {})
  };
  if (!nextBusiness.name || !String(nextBusiness.name).trim()) {
    return res.status(400).json({ error: 'Business name is required' });
  }
  if (body.low_stock_threshold !== undefined && (Number(body.low_stock_threshold) < 0 || Number.isNaN(Number(body.low_stock_threshold)))) {
    return res.status(400).json({ error: 'Low stock threshold must be zero or more' });
  }
  if (body.default_bottle_price !== undefined && (Number(body.default_bottle_price) <= 0 || Number.isNaN(Number(body.default_bottle_price)))) {
    return res.status(400).json({ error: 'Default bottle price must be greater than zero' });
  }
  await setSetting('business', nextBusiness);
  if (body.low_stock_threshold !== undefined) await setSetting('low_stock_threshold', Number(body.low_stock_threshold));
  if (body.default_bottle_price !== undefined) await setSetting('default_bottle_price', Number(body.default_bottle_price));
  if (body.registration_approval !== undefined) await setSetting('registration_approval', body.registration_approval !== false);
  await activity(req.user.id, 'settings.update', 'settings', null, 'Updated business settings');
  res.json(await settingsPayload());
});

router.get('/access', requireAdmin, (req, res) => {
  const port = req.socket.localPort || process.env.PORT || 5000;
  const lan = Object.values(os.networkInterfaces())
    .flat()
    .filter((n) => n && n.family === 'IPv4' && !n.internal)
    .map((n) => ({ ip: n.address, url: `http://${n.address}:${port}` }));
  res.json({
    port,
    current_host: req.headers.host || `localhost:${port}`,
    lan_urls: lan,
    admin_path: '/login',
    portal_path: '/portal/login'
  });
});

// Download a full data backup (JSON) of the current database.
router.get('/backup', requireAdmin, async (req, res) => {
  const data = await dumpDatabase();
  await activity(req.user.id, 'settings.backup', 'settings', null, 'Downloaded database backup');
  const filename = `water-backup-${todayStr()}.json`;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(JSON.stringify(data));
});

router.get('/backups', requireAdmin, async (req, res) => {
  const rows = await db.all('SELECT name, size, created_at FROM db_backups ORDER BY name DESC');
  res.json(rows.filter((r) => BACKUP_RE.test(r.name)));
});

router.get('/backups/:file', requireAdmin, async (req, res) => {
  const file = req.params.file;
  if (!BACKUP_RE.test(file)) return res.status(400).json({ error: 'Invalid backup file' });
  const row = await db.get('SELECT content FROM db_backups WHERE name = ?', file);
  if (!row) return res.status(404).json({ error: 'Backup not found' });
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', `attachment; filename="${file}"`);
  res.send(row.content);
});

const DEMO_MOBILES = [
  '03001234501', '03001234502', '03001234503', '03001234504', '03001234505',
  '03001234506', '03001234507', '03001234508', '03001234509', '03001234510'
];

router.post('/clear-demo', requireAdmin, async (req, res) => {
  const ids = (await db.all('SELECT id, name FROM customers'))
    .filter((c) => DEMO_MOBILES.includes(canonicalMobile(c.mobile)));
  if (!ids.length) return res.json({ removed: 0, message: 'No demo customers found' });
  await db.tx(async (t) => {
    for (const table of ['password_resets', 'whatsapp_messages', 'notifications', 'orders', 'payments', 'deliveries']) {
      for (const c of ids) await t.run(`DELETE FROM ${table} WHERE customer_id = ?`, c.id);
    }
    for (const c of ids) await t.run('DELETE FROM customers WHERE id = ?', c.id);
  });
  await activity(req.user.id, 'settings.clear_demo', 'settings', null, `Removed ${ids.length} demo customers and their records`);
  res.json({ removed: ids.length, message: `${ids.length} demo customers and their records were removed` });
});

router.post('/backups/restore', requireAdmin, async (req, res) => {
  const file = String(req.body?.file || '');
  if (!BACKUP_RE.test(file)) return res.status(400).json({ error: 'Invalid backup file' });
  const row = await db.get('SELECT content FROM db_backups WHERE name = ?', file);
  if (!row) return res.status(404).json({ error: 'Backup not found' });
  let data;
  try {
    data = JSON.parse(row.content);
    if (!data || !data.tables) throw new Error('Missing tables');
  } catch {
    return res.status(400).json({ error: 'Backup file is damaged and cannot be restored' });
  }
  const stamp = nowIso().replace(/[:.]/g, '-');
  await saveBackup(`water-before-restore-${stamp}.json`);
  try {
    await restoreDatabase(data);
  } catch (e) {
    return res.status(500).json({ error: `Could not restore backup: ${e.message}` });
  }
  await activity(req.user.id, 'settings.restore', 'settings', null, `Restored backup ${file}`);
  res.json({ message: `Backup ${file} restored` });
});

module.exports = router;
