const { db, getSetting, DEFAULT_TEMPLATES, nowIso } = require('./db');

const pad = (n) => String(n).padStart(2, '0');
const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const currentMonth = () => todayStr().slice(0, 7);

function monthLabel(key) {
  if (!key) return '';
  const [y, m] = key.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
}

function displayDate(value) {
  if (!value) return '';
  const d = new Date(`${String(value).slice(0, 10)}T00:00:00`);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

function normalizePhone(input) {
  let digits = String(input || '').replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('0')) digits = `92${digits.slice(1)}`;
  return digits;
}

// Canonical local mobile form (e.g. 03001234567) so +92, 92 and 0 forms all match.
function canonicalMobile(input) {
  let digits = String(input || '').replace(/\D/g, '');
  if (digits.startsWith('0092')) digits = digits.slice(4);
  else if (digits.startsWith('92') && digits.length >= 11) digits = digits.slice(2);
  if (digits && !digits.startsWith('0')) digits = `0${digits}`;
  return digits;
}

function isValidPakMobile(input) {
  return /^03\d{9}$/.test(canonicalMobile(input));
}

function money(n) {
  return new Intl.NumberFormat('en-PK', { maximumFractionDigits: 0 }).format(Number(n || 0));
}

async function transaction(fn) {
  return db.tx(fn);
}

async function activity(adminId, action, entity = null, entityId = null, details = '') {
  await db.run('INSERT INTO activity_logs (admin_id, action, entity, entity_id, details, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    adminId || null, action, entity, entityId, details, nowIso());
}

async function notify(type, title, message, audience = 'admin', customerId = null) {
  await db.run('INSERT INTO notifications (type, title, message, audience, customer_id, is_read, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)',
    type, title, message, audience, customerId, nowIso());
}

async function checkLowStock() {
  const inv = await db.get('SELECT * FROM inventory WHERE id = 1');
  const threshold = Number(await getSetting('low_stock_threshold', 150));
  if (inv && inv.full_bottles <= threshold) {
    const recent = await db.get(
      "SELECT id FROM notifications WHERE type = 'stock' AND audience = 'admin' AND created_at > datetime('now', '-1 day')"
    );
    if (!recent) {
      await notify('stock', 'Low bottle stock', `Only ${inv.full_bottles} full bottles remain in inventory. Please restock soon.`, 'admin');
    }
    return true;
  }
  return false;
}

async function getInventoryState() {
  const inv = (await db.get('SELECT * FROM inventory WHERE id = 1')) || { full_bottles: 0, empty_bottles: 0, damaged_bottles: 0 };
  const withCustomers = (await db.get(
    "SELECT COALESCE(SUM(qty - empties_returned), 0) AS v FROM deliveries WHERE status = 'delivered'"
  )).v;
  const supplied = (await db.get("SELECT COALESCE(SUM(qty), 0) AS v FROM deliveries WHERE status = 'delivered'")).v;
  const returned = (await db.get("SELECT COALESCE(SUM(empties_returned), 0) AS v FROM deliveries WHERE status = 'delivered'")).v;
  const received = (await db.get("SELECT COALESCE(SUM(qty), 0) AS v FROM inventory_moves WHERE type = 'stock_in'")).v;
  const threshold = Number(await getSetting('low_stock_threshold', 150));
  return {
    full: inv.full_bottles,
    empty: inv.empty_bottles,
    damaged: inv.damaged_bottles,
    withCustomers,
    total: inv.full_bottles + inv.empty_bottles + inv.damaged_bottles + withCustomers,
    supplied,
    returned,
    received,
    lowStock: inv.full_bottles <= threshold,
    threshold
  };
}

async function duePaidMaps() {
  const dues = await db.all(
    "SELECT customer_id, COALESCE(SUM(qty * unit_price), 0) AS due FROM deliveries WHERE status = 'delivered' GROUP BY customer_id"
  );
  const paids = await db.all(
    "SELECT customer_id, COALESCE(SUM(amount), 0) AS paid FROM payments WHERE status = 'paid' GROUP BY customer_id"
  );
  const map = {};
  dues.forEach((r) => { map[r.customer_id] = { due: r.due, paid: 0 }; });
  paids.forEach((r) => {
    if (!map[r.customer_id]) map[r.customer_id] = { due: 0, paid: 0 };
    map[r.customer_id].paid = r.paid;
  });
  Object.values(map).forEach((v) => { v.balance = Math.max(0, v.due - v.paid); });
  return map;
}

async function getCustomerStats(customerId) {
  const bottles = (await db.get(
    "SELECT COALESCE(SUM(qty), 0) AS v FROM deliveries WHERE customer_id = ? AND status = 'delivered'", customerId
  )).v;
  const empties = (await db.get(
    "SELECT COALESCE(SUM(qty - empties_returned), 0) AS v FROM deliveries WHERE customer_id = ? AND status = 'delivered'", customerId
  )).v;
  const due = (await db.get(
    "SELECT COALESCE(SUM(qty * unit_price), 0) AS v FROM deliveries WHERE customer_id = ? AND status = 'delivered'", customerId
  )).v;
  const paid = (await db.get(
    "SELECT COALESCE(SUM(amount), 0) AS v FROM payments WHERE customer_id = ? AND status = 'paid'", customerId
  )).v;
  const lastDelivery = await db.get(
    "SELECT delivery_date FROM deliveries WHERE customer_id = ? AND status = 'delivered' ORDER BY delivery_date DESC LIMIT 1", customerId
  );
  return {
    bottlesSupplied: bottles,
    emptiesHeld: Math.max(0, empties),
    due,
    paid,
    balance: Math.max(0, due - paid),
    lastDelivery: lastDelivery ? lastDelivery.delivery_date : null
  };
}

async function getMonthBill(customerId, month) {
  const key = month || currentMonth();
  const due = (await db.get(
    "SELECT COALESCE(SUM(qty * unit_price), 0) AS v FROM deliveries WHERE customer_id = ? AND status = 'delivered' AND substr(delivery_date, 1, 7) = ?",
    customerId, key
  )).v;
  const bottles = (await db.get(
    "SELECT COALESCE(SUM(qty), 0) AS v FROM deliveries WHERE customer_id = ? AND status = 'delivered' AND substr(delivery_date, 1, 7) = ?",
    customerId, key
  )).v;
  const paid = (await db.get(
    "SELECT COALESCE(SUM(amount), 0) AS v FROM payments WHERE customer_id = ? AND status = 'paid' AND period = ?",
    customerId, key
  )).v;
  return { month: key, bottles, due, paid, balance: Math.max(0, due - paid), status: due === 0 ? 'no_bill' : paid >= due ? 'paid' : paid > 0 ? 'partial' : 'unpaid' };
}

async function getBillingRows(month, search = '', agentId = null) {
  const key = month || currentMonth();
  let customers = await db.all(`
    SELECT c.id, c.code, c.name, c.mobile, c.area, c.bottle_price, c.status, c.agent_id, e.name AS agent_name
    FROM customers c LEFT JOIN employees e ON e.id = c.agent_id ORDER BY c.name
  `);
  if (agentId) customers = customers.filter((c) => Number(c.agent_id) === Number(agentId));
  const deliveryRows = await db.all(
    "SELECT customer_id, SUM(qty) AS bottles, SUM(qty * unit_price) AS due FROM deliveries WHERE status = 'delivered' AND substr(delivery_date, 1, 7) = ? GROUP BY customer_id",
    key
  );
  const paymentRows = await db.all(
    "SELECT customer_id, SUM(amount) AS paid FROM payments WHERE status = 'paid' AND period = ? GROUP BY customer_id",
    key
  );
  const dMap = Object.fromEntries(deliveryRows.map((r) => [r.customer_id, r]));
  const pMap = Object.fromEntries(paymentRows.map((r) => [r.customer_id, r]));
  let rows = customers.map((c) => {
    const d = dMap[c.id] || { bottles: 0, due: 0 };
    const p = pMap[c.id] || { paid: 0 };
    const balance = Math.max(0, d.due - p.paid);
    return {
      customer_id: c.id,
      code: c.code,
      name: c.name,
      mobile: c.mobile,
      area: c.area,
      account_status: c.status,
      agent_id: c.agent_id,
      agent_name: c.agent_name,
      bottles: d.bottles,
      due: d.due,
      paid: p.paid,
      balance,
      status: d.due === 0 && p.paid === 0 ? 'no_bill' : p.paid >= d.due && d.due > 0 ? 'paid' : p.paid > 0 ? 'partial' : 'unpaid'
    };
  });
  if (search) {
    const q = search.toLowerCase();
    rows = rows.filter((r) => `${r.name} ${r.mobile} ${r.code} ${r.area || ''}`.toLowerCase().includes(q));
  }
  const summary = rows.reduce((acc, r) => ({
    bottles: acc.bottles + r.bottles,
    due: acc.due + r.due,
    paid: acc.paid + r.paid,
    balance: acc.balance + r.balance
  }), { bottles: 0, due: 0, paid: 0, balance: 0 });
  return { month: key, monthLabel: monthLabel(key), rows, summary };
}

async function buildWhatsAppMessage(templateKey, customer, extra = {}) {
  const business = (await getSetting('business', {})) || {};
  const config = (await getSetting('whatsapp', { templates: DEFAULT_TEMPLATES })) || { templates: DEFAULT_TEMPLATES };
  const tpl = (config.templates && config.templates[templateKey]) || DEFAULT_TEMPLATES[templateKey] || DEFAULT_TEMPLATES.custom;
  const currency = business.currency_symbol || 'Rs';
  const agentRow = customer.agent_id
    ? await db.get('SELECT name FROM employees WHERE id = ?', customer.agent_id)
    : await db.get('SELECT e.name FROM employees e JOIN customers c ON c.agent_id = e.id WHERE c.id = ?', customer.id);
  const defaults = {
    name: customer.name,
    agent: agentRow ? agentRow.name : '',
    business: business.name || 'AquaFlow Water Supply',
    currency,
    qty: '',
    date: '',
    month: '',
    due: money(0),
    paid: money(0),
    balance: money(0),
    status: customer.status
  };
  const vars = { ...defaults };
  if (templateKey === 'delivery_confirmation') {
    const delivery = extra.delivery_id
      ? await db.get('SELECT * FROM deliveries WHERE id = ?', extra.delivery_id)
      : await db.get("SELECT * FROM deliveries WHERE customer_id = ? AND status = 'delivered' ORDER BY delivery_date DESC, id DESC LIMIT 1", customer.id);
    if (delivery) {
      vars.qty = delivery.qty;
      vars.date = displayDate(delivery.delivery_date);
    }
  } else if (templateKey === 'monthly_bill') {
    const bill = await getMonthBill(customer.id, extra.month || currentMonth());
    vars.month = monthLabel(bill.month);
    vars.due = money(bill.due);
    vars.paid = money(bill.paid);
    vars.balance = money(bill.balance);
  } else if (templateKey === 'payment_reminder') {
    const stats = await getCustomerStats(customer.id);
    const bill = await getMonthBill(customer.id, extra.month || currentMonth());
    const balance = Math.max(stats.balance, bill.balance);
    vars.balance = money(balance);
    vars.due = money(bill.due);
    vars.paid = money(bill.paid);
    vars.month = monthLabel(bill.month);
  } else if (templateKey === 'order_notification') {
    const order = extra.order_id
      ? await db.get('SELECT * FROM orders WHERE id = ?', extra.order_id)
      : await db.get('SELECT * FROM orders WHERE customer_id = ? ORDER BY id DESC LIMIT 1', customer.id);
    if (order) {
      vars.qty = order.qty;
      vars.status = order.status;
    }
  } else if (templateKey === 'account_update') {
    vars.status = extra.status || customer.status;
  }
  const params = [];
  const message = String(tpl.body || '').replace(/{{\s*(\w+)\s*}}/g, (_, key) => {
    const value = vars[key] !== undefined && vars[key] !== '' ? String(vars[key]) : '';
    params.push(value);
    return value;
  });
  return { message, params, metaTemplate: tpl.meta_template || '', label: tpl.label || templateKey };
}

function parseRange(from, to) {
  const valid = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '');
  const end = valid(to) ? to : todayStr();
  const start = valid(from) ? from : (() => {
    const d = new Date(); d.setDate(d.getDate() - 29); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  })();
  return { from: start, to: end };
}

module.exports = {
  todayStr, currentMonth, monthLabel, displayDate, normalizePhone, canonicalMobile, isValidPakMobile, money,
  transaction, activity, notify, checkLowStock, getInventoryState,
  duePaidMaps, getCustomerStats, getMonthBill, getBillingRows,
  buildWhatsAppMessage, parseRange, pad
};
