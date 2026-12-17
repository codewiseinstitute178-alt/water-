// Copies all data from the local SQLite file into the Turso cloud database.
// Usage: node scripts/migrate-to-turso.js
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const envPath = path.join(__dirname, '..', '..', '.env.local');
for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
  const i = line.indexOf('=');
  if (i <= 0 || line.startsWith('#')) continue;
  const key = line.slice(0, i).trim();
  const value = line.slice(i + 1).trim().replace(/^"|"$/g, '');
  if (!process.env[key]) process.env[key] = value;
}
if (!process.env.TURSO_DATABASE_URL) {
  console.error('TURSO_DATABASE_URL is missing');
  process.exit(1);
}

const { createClient } = require('@libsql/client');
const localPath = path.join(__dirname, '..', 'data', 'water.db');
const local = createClient({ url: pathToFileURL(localPath).href });

const { db, init, restoreDatabase, dumpDatabase, saveBackup, dateStr } = require('../src/db');

(async () => {
  // Read every table from the local file database.
  const tables = [
    'admins', 'employees', 'customers', 'inventory', 'inventory_moves', 'deliveries',
    'payments', 'orders', 'notifications', 'whatsapp_messages', 'activity_logs', 'settings', 'password_resets'
  ];
  const data = { app: 'Water Supply Manager', version: 2, created_at: new Date().toISOString(), tables: {} };
  let total = 0;
  for (const table of tables) {
    const res = await local.execute(`SELECT * FROM "${table}"`);
    data.tables[table] = res.rows.map((r) => ({ ...r }));
    total += data.tables[table].length;
    console.log(`local ${table}: ${data.tables[table].length}`);
  }
  console.log('Local rows:', total);

  console.log('Preparing cloud database...');
  await init();

  console.log('Uploading local data to cloud...');
  await restoreDatabase(data);

  const check = await dumpDatabase();
  console.log('Cloud rows now:', Object.values(check.tables).reduce((a, rows) => a + rows.length, 0));
  const cloudCustomers = await db.all('SELECT id, name, mobile, status FROM customers ORDER BY id');
  const cloudAdmin = await db.get('SELECT email FROM admins WHERE email = ?', 'admin@aquaflow.pk');
  console.log('Cloud customers:', cloudCustomers.map((c) => `${c.id}:${c.name}:${c.status}`).join(', '));
  console.log('Cloud admin:', cloudAdmin && cloudAdmin.email);

  await saveBackup(`water-${dateStr(new Date())}.json`);
  console.log('Today backup saved in cloud.');
  process.exit(0);
})().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
