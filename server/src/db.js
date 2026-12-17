const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { pathToFileURL } = require('url');

// Remote mode (Vercel): Turso cloud database. Local mode: a SQLite file through libSQL.
const REMOTE = Boolean(process.env.TURSO_DATABASE_URL);
const cleanEnv = (v) => String(v || '').replace(/^"|"$/g, '');
let DB_PATH = null;
let client;

if (REMOTE) {
  const { createClient } = require('@libsql/client/web');
  client = createClient({
    url: cleanEnv(process.env.TURSO_DATABASE_URL),
    authToken: cleanEnv(process.env.TURSO_AUTH_TOKEN)
  });
} else {
  const DATA_DIR = path.join(__dirname, '..', 'data');
  fs.mkdirSync(DATA_DIR, { recursive: true });
  DB_PATH = process.env.DB_PATH || path.join(DATA_DIR, 'water.db');
  const { createClient } = require('@libsql/client');
  client = createClient({ url: pathToFileURL(path.resolve(DB_PATH)).href });
}

const nowIso = () => new Date().toISOString();
const pad = (n) => String(n).padStart(2, '0');
const dateStr = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

const cleanArgs = (args) => args.map((a) => {
  if (a === undefined) return null;
  if (typeof a === 'boolean') return a ? 1 : 0;
  return a;
});
const plain = (rows) => rows.map((row) => ({ ...row }));

async function all(sql, ...args) {
  const r = await client.execute({ sql, args: cleanArgs(args) });
  return plain(r.rows);
}

async function get(sql, ...args) {
  const rows = await all(sql, ...args);
  return rows[0];
}

async function run(sql, ...args) {
  const r = await client.execute({ sql, args: cleanArgs(args) });
  return { changes: Number(r.rowsAffected || 0), lastInsertRowid: Number(r.lastInsertRowid || 0) };
}

async function exec(sql) {
  await client.executeMultiple(sql);
}

// Run several queries in one atomic write transaction.
async function tx(fn) {
  const t = await client.transaction('write');
  const wrap = {
    all: async (sql, ...args) => plain((await t.execute({ sql, args: cleanArgs(args) })).rows),
    get: async (sql, ...args) => {
      const rows = plain((await t.execute({ sql, args: cleanArgs(args) })).rows);
      return rows[0];
    },
    run: async (sql, ...args) => {
      const r = await t.execute({ sql, args: cleanArgs(args) });
      return { changes: Number(r.rowsAffected || 0), lastInsertRowid: Number(r.lastInsertRowid || 0) };
    }
  };
  try {
    const result = await fn(wrap);
    await t.commit();
    return result;
  } catch (err) {
    try { await t.rollback(); } catch {}
    throw err;
  }
}

const db = { all, get, run, exec, tx };

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS admins (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'admin',
    phone TEXT,
    status TEXT NOT NULL DEFAULT 'active',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS customers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT UNIQUE,
    name TEXT NOT NULL,
    mobile TEXT NOT NULL UNIQUE,
    whatsapp TEXT,
    address TEXT,
    area TEXT,
    bottle_price REAL NOT NULL DEFAULT 180,
    bottles_required INTEGER NOT NULL DEFAULT 4,
    status TEXT NOT NULL DEFAULT 'active',
    password_hash TEXT,
    joined_at TEXT NOT NULL,
    notes TEXT,
    created_at TEXT NOT NULL,
    agent_id INTEGER REFERENCES employees(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS employees (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    phone TEXT,
    area TEXT,
    status TEXT NOT NULL DEFAULT 'active',
    joined_at TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS deliveries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_id INTEGER NOT NULL REFERENCES customers(id),
    employee_id INTEGER REFERENCES employees(id) ON DELETE SET NULL,
    qty INTEGER NOT NULL,
    unit_price REAL NOT NULL,
    delivery_date TEXT NOT NULL,
    empties_returned INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'delivered',
    notes TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS payments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    receipt_no TEXT UNIQUE,
    customer_id INTEGER NOT NULL REFERENCES customers(id),
    amount REAL NOT NULL,
    method TEXT NOT NULL DEFAULT 'Cash',
    period TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'paid',
    payment_date TEXT NOT NULL,
    notes TEXT,
    created_at TEXT NOT NULL,
    agent_id INTEGER REFERENCES employees(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS inventory (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    full_bottles INTEGER NOT NULL DEFAULT 0,
    empty_bottles INTEGER NOT NULL DEFAULT 0,
    damaged_bottles INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS inventory_moves (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    type TEXT NOT NULL,
    qty INTEGER NOT NULL,
    field TEXT,
    note TEXT,
    admin_id INTEGER,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_id INTEGER NOT NULL REFERENCES customers(id),
    qty INTEGER NOT NULL,
    note TEXT,
    status TEXT NOT NULL DEFAULT 'pending',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS notifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    type TEXT NOT NULL,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    audience TEXT NOT NULL DEFAULT 'admin',
    customer_id INTEGER,
    is_read INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS whatsapp_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_id INTEGER,
    phone TEXT NOT NULL,
    template TEXT NOT NULL,
    message TEXT NOT NULL,
    status TEXT NOT NULL,
    error TEXT,
    sent_by INTEGER,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS activity_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    admin_id INTEGER,
    action TEXT NOT NULL,
    entity TEXT,
    entity_id INTEGER,
    details TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS password_resets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
    code TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS db_backups (
    name TEXT PRIMARY KEY,
    size INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    content TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_deliveries_customer ON deliveries(customer_id);
  CREATE INDEX IF NOT EXISTS idx_deliveries_date ON deliveries(delivery_date);
  CREATE INDEX IF NOT EXISTS idx_payments_customer ON payments(customer_id);
  CREATE INDEX IF NOT EXISTS idx_payments_period ON payments(period);
  CREATE INDEX IF NOT EXISTS idx_orders_customer ON orders(customer_id);
  CREATE INDEX IF NOT EXISTS idx_notifications_audience ON notifications(audience);
`;

async function ensureColumn(table, column, ddl) {
  const cols = await all(`PRAGMA table_info(${table})`);
  if (!cols.some((c) => c.name === column)) await exec(`ALTER TABLE ${table} ADD COLUMN ${ddl}`);
}

async function getSetting(key, fallback = null) {
  const row = await get('SELECT value FROM settings WHERE key = ?', key);
  if (!row) return fallback;
  try { return JSON.parse(row.value); } catch { return row.value; }
}

async function setSetting(key, value) {
  await run(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    key, JSON.stringify(value)
  );
}

const DEFAULT_TEMPLATES = {
  delivery_confirmation: {
    label: 'Delivery Confirmation',
    body: 'Hello {{name}}, your water delivery of {{qty}} bottles was completed on {{date}}. Thank you for choosing {{business}}.',
    meta_template: ''
  },
  monthly_bill: {
    label: 'Monthly Bill',
    body: 'Dear {{name}}, your bill for {{month}} is {{currency}} {{due}}. Payments received: {{currency}} {{paid}}. Outstanding balance: {{currency}} {{balance}}. — {{business}}',
    meta_template: ''
  },
  payment_reminder: {
    label: 'Payment Reminder',
    body: 'Dear {{name}}, you have an outstanding balance of {{currency}} {{balance}}. Please clear your dues at your earliest convenience. — {{business}}',
    meta_template: ''
  },
  order_notification: {
    label: 'Order Update',
    body: 'Dear {{name}}, your order for {{qty}} bottles is now {{status}}. — {{business}}',
    meta_template: ''
  },
  account_update: {
    label: 'Account Update',
    body: 'Dear {{name}}, your account status has been updated to {{status}}. — {{business}}',
    meta_template: ''
  },
  custom: {
    label: 'Custom Message',
    body: 'Hello {{name}},',
    meta_template: ''
  }
};

async function seedSettings() {
  if (!(await getSetting('business'))) {
    await setSetting('business', {
      name: 'AquaFlow Water Supply',
      tagline: 'Pure, safe & delivered on time',
      phone: '+92 300 1234567',
      email: 'info@aquaflow.pk',
      address: '12-C, Main Boulevard, Gulberg III',
      city: 'Lahore',
      currency: 'PKR',
      currency_symbol: 'Rs'
    });
  }
  if ((await getSetting('low_stock_threshold')) === null) await setSetting('low_stock_threshold', 150);
  if ((await getSetting('default_bottle_price')) === null) await setSetting('default_bottle_price', 180);
  if (!(await getSetting('jwt_secret'))) await setSetting('jwt_secret', crypto.randomBytes(48).toString('hex'));
  if (!(await getSetting('whatsapp'))) {
    await setSetting('whatsapp', {
      enabled: false,
      mode: 'simulation',
      phone_number_id: '',
      waba_id: '',
      access_token: '',
      templates: DEFAULT_TEMPLATES
    });
  }
}

async function ensureAdmin() {
  const admin = await get('SELECT id FROM admins WHERE email = ?', 'admin@aquaflow.pk');
  if (!admin) {
    await run(
      'INSERT INTO admins (name, email, password_hash, role, phone, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      'Noman Ahmed',
      'admin@aquaflow.pk',
      bcrypt.hashSync('Admin@123', 10),
      'admin',
      '+92 300 1234567',
      'active',
      nowIso()
    );
  }
}

async function seedDemoData() {
  if (await getSetting('seeded')) return;
  await seedSettings();
  await setSetting('seeded', true);

  if ((await get('SELECT COUNT(*) AS c FROM customers')).c > 0) return;

  const rnd = (() => {
    let s = 20261211;
    return () => {
      s |= 0; s = (s + 0x6D2B79F5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  })();
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
  const randInt = (min, max) => Math.floor(rnd() * (max - min + 1)) + min;

  const customerSeed = [
    ['Ahmed Raza', '03001234501', 'Gulberg III', 'House 24, Street 8, Gulberg III, Lahore', 180, 6, 'active'],
    ['Fatima Khan', '03001234502', 'DHA Phase 5', 'House 112, Sector C, DHA Phase 5, Lahore', 190, 8, 'active'],
    ['Bilal Hussain', '03001234503', 'Model Town', 'House 9, Block B, Model Town, Lahore', 170, 4, 'active'],
    ['Ayesha Siddiqui', '03001234504', 'Johar Town', 'House 41, Block J3, Johar Town, Lahore', 200, 10, 'active'],
    ['Usman Malik', '03001234505', 'Bahria Town', 'House 77, Sector B, Bahria Town, Lahore', 185, 6, 'active'],
    ['Zainab Ali', '03001234506', 'Cantt', 'Flat 3, Askari Heights, Lahore Cantt', 175, 4, 'active'],
    ['Hamza Sheikh', '03001234507', 'Wapda Town', 'House 15, Block D, Wapda Town, Lahore', 180, 6, 'active'],
    ['Mariam Yousaf', '03001234508', 'Iqbal Town', 'House 63, Karim Block, Iqbal Town, Lahore', 165, 4, 'active'],
    ['Imran Qureshi', '03001234509', 'DHA Phase 2', 'House 5, Street 12, DHA Phase 2, Lahore', 195, 8, 'active'],
    ['Sana Tariq', '03001234510', 'Gulberg II', 'House 88, Garden Block, Gulberg II, Lahore', 180, 5, 'inactive']
  ];

  const pwHash = bcrypt.hashSync('customer123', 10);
  const customerIds = [];
  const today = new Date();
  for (let i = 0; i < customerSeed.length; i++) {
    const c = customerSeed[i];
    const joined = new Date(today.getTime() - (55 - i * 4) * 86400000);
    const info = await run(
      `INSERT INTO customers (name, mobile, whatsapp, address, area, bottle_price, bottles_required, status, password_hash, joined_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      c[0], c[1], c[1], c[3], c[2], c[4], c[5], c[6], pwHash, dateStr(joined), nowIso()
    );
    const id = info.lastInsertRowid;
    await run('UPDATE customers SET code = ? WHERE id = ?', `CUS-${1000 + id}`, id);
    customerIds.push(id);
  }

  const employeeSeed = [
    ['Ali Hassan', '03211234501', 'Gulberg, Cantt'],
    ['Muhammad Asif', '03211234502', 'DHA, Bahria Town'],
    ['Shahid Mehmood', '03211234503', 'Model Town, Johar Town, Wapda Town, Iqbal Town']
  ];
  const employeeIds = [];
  for (const e of employeeSeed) {
    const info = await run(
      'INSERT INTO employees (name, phone, area, status, joined_at, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      e[0], e[1], e[2], 'active', '2025-06-01', nowIso()
    );
    employeeIds.push(info.lastInsertRowid);
  }

  const areaEmployee = (area) => {
    if (/Gulberg|Cantt/i.test(area)) return employeeIds[0];
    if (/DHA|Bahria/i.test(area)) return employeeIds[1];
    return employeeIds[2];
  };
  const seededCustomers = await all('SELECT id, area FROM customers');
  for (const c of seededCustomers) {
    await run('UPDATE customers SET agent_id = ? WHERE id = ?', areaEmployee(c.area || ''), c.id);
  }

  await run('INSERT OR REPLACE INTO inventory (id, full_bottles, empty_bottles, damaged_bottles, updated_at) VALUES (1, ?, ?, ?, ?)', 3000, 0, 0, nowIso());
  await run('INSERT INTO inventory_moves (type, qty, field, note, created_at) VALUES (?, ?, ?, ?, ?)', 'stock_in', 3000, 'full_bottles', 'Opening stock', nowIso());

  const customers = await all('SELECT * FROM customers ORDER BY id');
  let full = 3000;
  let empty = 0;

  for (let daysAgo = 45; daysAgo >= 0; daysAgo--) {
    const d = new Date(today.getTime() - daysAgo * 86400000);
    const ds = dateStr(d);
    const activeCustomers = customers.filter((c) => c.status === 'active');
    const count = randInt(3, 5);
    const chosen = [];
    while (chosen.length < count) {
      const c = pick(activeCustomers);
      if (!chosen.find((x) => x.id === c.id)) chosen.push(c);
    }
    for (const c of chosen) {
      const qty = randInt(3, Math.max(4, Math.min(c.bottles_required + 4, 14)));
      let returned = randInt(0, qty);
      if (rnd() > 0.55) returned = 0;
      const pendingToday = daysAgo === 0 && rnd() > 0.6;
      const status = pendingToday ? 'pending' : 'delivered';
      if (full < qty) continue;
      const createdAt = new Date(d);
      createdAt.setHours(8 + Math.floor(rnd() * 8), Math.floor(rnd() * 60), 0, 0);
      await run(
        `INSERT INTO deliveries (customer_id, employee_id, qty, unit_price, delivery_date, empties_returned, status, notes, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        c.id, areaEmployee(c.area), qty, c.bottle_price, ds,
        status === 'delivered' ? returned : 0, status,
        '', createdAt.toISOString()
      );
      if (status === 'delivered') {
        full -= qty;
        empty += returned;
      }
    }
  }

  await run('UPDATE inventory SET full_bottles = ?, empty_bottles = ?, damaged_bottles = ?, updated_at = ? WHERE id = 1', full, empty, 6, nowIso());
  await run('INSERT INTO inventory_moves (type, qty, field, note, created_at) VALUES (?, ?, ?, ?, ?)', 'damage', 6, 'full_bottles', 'Bottles damaged during transit', nowIso());

  const y = today.getFullYear();
  const m = today.getMonth() + 1;
  const months = [];
  for (let back = 1; back >= 0; back--) {
    const dt = new Date(y, m - 1 - back, 1);
    months.push({ year: dt.getFullYear(), month: dt.getMonth() + 1, key: `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}` });
  }
  const methods = ['Cash', 'Bank Transfer', 'Easypaisa', 'JazzCash', 'Online'];
  for (const mo of months) {
    for (const c of customers) {
      if (c.status !== 'active') continue;
      const due = (await get(
        "SELECT COALESCE(SUM(qty * unit_price), 0) AS v FROM deliveries WHERE customer_id = ? AND status = 'delivered' AND substr(delivery_date, 1, 7) = ?",
        c.id, mo.key
      )).v;
      if (due <= 0) continue;
      const ratio = rnd();
      let amount = 0;
      if (ratio > 0.82) amount = 0;
      else if (ratio > 0.45) amount = Math.round(due * (0.4 + rnd() * 0.5));
      else amount = due;
      if (amount <= 0) continue;
      const lastDay = mo.month === m ? today.getDate() : new Date(mo.year, mo.month, 0).getDate();
      const day = Math.min(lastDay, randInt(2, 20));
      const pdate = `${mo.key}-${pad(day)}`;
      await run(
        'INSERT INTO payments (customer_id, agent_id, amount, method, period, status, payment_date, notes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        c.id, c.agent_id, amount, pick(methods), mo.key, 'paid', pdate, '', nowIso()
      );
    }
  }
  const firstActive = customers.find((c) => c.status === 'active');
  if (firstActive) {
    await run(
      'INSERT INTO payments (customer_id, agent_id, amount, method, period, status, payment_date, notes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      firstActive.id, firstActive.agent_id, 500, 'Easypaisa', `${y}-${pad(m)}`, 'pending', dateStr(today), 'Awaiting confirmation', nowIso()
    );
  }

  const allPayments = await all('SELECT id, period FROM payments');
  for (const p of allPayments) {
    await run('UPDATE payments SET receipt_no = ? WHERE id = ?', `RCP-${String(p.period).replace('-', '')}-${1000 + p.id}`, p.id);
  }

  await run('INSERT INTO orders (customer_id, qty, note, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)', customerIds[0], 8, 'Please deliver in the evening.', 'pending', nowIso(), nowIso());
  await run('INSERT INTO orders (customer_id, qty, note, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)', customerIds[3], 12, 'Running low on stock, urgent.', 'processing', nowIso(), nowIso());
  await run('INSERT INTO orders (customer_id, qty, note, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)', customerIds[6], 6, '', 'completed', new Date(today.getTime() - 3 * 86400000).toISOString(), nowIso());

  await run('INSERT INTO notifications (type, title, message, audience, customer_id, is_read, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)', 'order', 'New order received', 'Ahmed Raza placed a new order for 8 bottles.', 'admin', null, 0, nowIso());
  await run('INSERT INTO notifications (type, title, message, audience, customer_id, is_read, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)', 'payment', 'Payment received', 'A payment was recorded successfully.', 'admin', null, 0, new Date(today.getTime() - 3600000).toISOString());
  await run('INSERT INTO notifications (type, title, message, audience, customer_id, is_read, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)', 'customer', 'New customer registered', 'Sana Tariq was added to the customer list.', 'admin', null, 1, new Date(today.getTime() - 86400000).toISOString());
  await run('INSERT INTO notifications (type, title, message, audience, customer_id, is_read, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)', 'delivery', 'Delivery completed', 'Your 8 bottle delivery has been completed.', 'customer', customerIds[0], 0, nowIso());

  await run('INSERT INTO whatsapp_messages (customer_id, phone, template, message, status, sent_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)', customerIds[0], '923001234501', 'delivery_confirmation', 'Hello Ahmed Raza, your water delivery was completed successfully. Thank you for choosing AquaFlow Water Supply.', 'simulated', 1, new Date(today.getTime() - 7200000).toISOString());

  await run('INSERT INTO activity_logs (admin_id, action, entity, entity_id, details, created_at) VALUES (?, ?, ?, ?, ?, ?)', 1, 'system.seed', 'system', null, 'Demo data initialized', nowIso());
}

async function backfillAgents() {
  const agents = await all("SELECT id, area FROM employees WHERE status = 'active' ORDER BY id");
  if (!agents.length) return;
  const unassigned = await all('SELECT id, area FROM customers WHERE agent_id IS NULL');
  for (const c of unassigned) {
    const needle = String(c.area || '').toLowerCase();
    const match = agents.find((a) => String(a.area || '').split(',')
      .map((s) => s.trim().toLowerCase())
      .some((token) => token && needle.includes(token)));
    await run('UPDATE customers SET agent_id = ? WHERE id = ?', (match || agents[0]).id, c.id);
  }
  await run(`
    UPDATE payments SET agent_id = (SELECT agent_id FROM customers WHERE customers.id = payments.customer_id)
    WHERE agent_id IS NULL
  `);
}

// Tables included in data backups (db_backups itself is not nested).
const BACKUP_TABLES = [
  'admins', 'employees', 'customers', 'inventory', 'inventory_moves', 'deliveries',
  'payments', 'orders', 'notifications', 'whatsapp_messages', 'activity_logs', 'settings', 'password_resets'
];

async function dumpDatabase() {
  const data = { app: 'Water Supply Manager', version: 2, created_at: nowIso(), tables: {} };
  for (const table of BACKUP_TABLES) {
    data.tables[table] = await all(`SELECT * FROM "${table}"`);
  }
  return data;
}

async function saveBackup(name) {
  const content = JSON.stringify(await dumpDatabase());
  await run(
    `INSERT INTO db_backups (name, size, created_at, content) VALUES (?, ?, ?, ?)
     ON CONFLICT(name) DO UPDATE SET size = excluded.size, created_at = excluded.created_at, content = excluded.content`,
    name, content.length, nowIso(), content
  );
  const names = (await all('SELECT name FROM db_backups')).map((f) => f.name);
  const dated = names.filter((n) => /^water-\d{4}-\d{2}-\d{2}\.json$/.test(n)).sort().reverse();
  for (const n of dated.slice(7)) await run('DELETE FROM db_backups WHERE name = ?', n);
  const safety = names.filter((n) => n.startsWith('water-before-restore-')).sort().reverse();
  for (const n of safety.slice(3)) await run('DELETE FROM db_backups WHERE name = ?', n);
  return content.length;
}

async function restoreDatabase(data) {
  if (!data || typeof data !== 'object' || !data.tables) throw new Error('Invalid backup file');
  await tx(async (t) => {
    for (const table of [...BACKUP_TABLES].reverse()) {
      if (Array.isArray(data.tables[table])) await t.run(`DELETE FROM "${table}"`);
    }
    for (const table of BACKUP_TABLES) {
      const rows = data.tables[table];
      if (!Array.isArray(rows) || !rows.length) continue;
      const info = await t.all(`PRAGMA table_info("${table}")`);
      const valid = new Set(info.map((c) => c.name));
      const cols = Object.keys(rows[0]).filter((c) => valid.has(c));
      if (!cols.length) continue;
      const sql = `INSERT INTO "${table}" (${cols.map((c) => `"${c}"`).join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`;
      for (const row of rows) {
        await t.run(sql, ...cols.map((c) => row[c]));
      }
    }
  });
}

async function runBackup() {
  try {
    const name = `water-${dateStr(new Date())}.json`;
    const existing = await get('SELECT name FROM db_backups WHERE name = ?', name);
    if (!existing) await saveBackup(name);
  } catch (e) {
    console.error('Backup failed:', e.message);
  }
}

let initPromise = null;
function init() {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    await exec(SCHEMA);
    await ensureColumn('customers', 'agent_id', 'agent_id INTEGER REFERENCES employees(id) ON DELETE SET NULL');
    await ensureColumn('payments', 'agent_id', 'agent_id INTEGER REFERENCES employees(id) ON DELETE SET NULL');
    await exec(`
      CREATE INDEX IF NOT EXISTS idx_customers_agent ON customers(agent_id);
      CREATE INDEX IF NOT EXISTS idx_payments_agent ON payments(agent_id);
    `);
    await seedSettings();
    await ensureAdmin();
    await seedDemoData();
    await backfillAgents();
    await runBackup();
    if (!process.env.VERCEL) {
      setInterval(runBackup, 12 * 60 * 60 * 1000).unref();
    }
  })().catch((err) => {
    console.error('Database init failed:', err);
    initPromise = null;
    throw err;
  });
  return initPromise;
}

module.exports = {
  db, client, DB_PATH, REMOTE, init, getSetting, setSetting,
  DEFAULT_TEMPLATES, nowIso, dateStr, saveBackup, restoreDatabase, dumpDatabase
};
