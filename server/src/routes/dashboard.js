const express = require('express');
const { db } = require('../db');
const { getInventoryState, duePaidMaps, todayStr, currentMonth, monthLabel, pad } = require('../utils');

const router = express.Router();

router.get('/', async (req, res) => {
  const today = todayStr();
  const month = currentMonth();
  const customers = await db.get("SELECT COUNT(*) AS total, SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active FROM customers");
  const bottles = (await db.get("SELECT COALESCE(SUM(qty), 0) AS v FROM deliveries WHERE status = 'delivered'")).v;
  const todayBottles = (await db.get("SELECT COALESCE(SUM(qty), 0) AS v FROM deliveries WHERE status = 'delivered' AND delivery_date = ?", today)).v;
  const monthBottles = (await db.get("SELECT COALESCE(SUM(qty), 0) AS v FROM deliveries WHERE status = 'delivered' AND substr(delivery_date, 1, 7) = ?", month)).v;
  const received = (await db.get("SELECT COALESCE(SUM(amount), 0) AS v FROM payments WHERE status = 'paid'")).v;
  const monthRevenue = (await db.get("SELECT COALESCE(SUM(amount), 0) AS v FROM payments WHERE status = 'paid' AND substr(payment_date, 1, 7) = ?", month)).v;
  const balances = await duePaidMaps();
  const pendingPayments = Object.values(balances).reduce((sum, row) => sum + row.balance, 0);
  const customersWithDues = Object.values(balances).filter((row) => row.balance > 0).length;
  const pendingOrders = (await db.get("SELECT COUNT(*) AS c FROM orders WHERE status IN ('pending', 'processing')")).c;
  const inventory = await getInventoryState();

  const supplyChart = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const row = await db.get("SELECT COALESCE(SUM(qty), 0) AS bottles FROM deliveries WHERE status = 'delivered' AND delivery_date = ?", key);
    supplyChart.push({ date: key, label: d.toLocaleDateString('en-GB', { weekday: 'short' }), bottles: row.bottles });
  }

  const revenueChart = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() - i);
    const key = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
    const row = await db.get("SELECT COALESCE(SUM(amount), 0) AS revenue FROM payments WHERE status = 'paid' AND substr(payment_date, 1, 7) = ?", key);
    revenueChart.push({ month: key, label: d.toLocaleDateString('en-GB', { month: 'short' }), revenue: row.revenue });
  }

  const methods = await db.all("SELECT method, COALESCE(SUM(amount), 0) AS amount FROM payments WHERE status = 'paid' GROUP BY method ORDER BY amount DESC");
  const recentDeliveries = await db.all(`
    SELECT d.id, d.qty, d.delivery_date, d.status, d.empties_returned, c.name AS customer_name, c.code AS customer_code,
      e.name AS employee_name, e.name AS agent_name
    FROM deliveries d JOIN customers c ON c.id = d.customer_id LEFT JOIN employees e ON e.id = d.employee_id
    ORDER BY d.id DESC LIMIT 6
  `);
  const recentPayments = await db.all(`
    SELECT p.id, p.amount, p.method, p.payment_date, p.status, c.name AS customer_name, a.name AS agent_name
    FROM payments p JOIN customers c ON c.id = p.customer_id LEFT JOIN employees a ON a.id = p.agent_id
    ORDER BY p.id DESC LIMIT 5
  `);
  const topCustomers = (await db.all(`
    SELECT c.id, c.name, c.code, c.area, COALESCE(SUM(d.qty), 0) AS bottles
    FROM customers c LEFT JOIN deliveries d ON d.customer_id = c.id AND d.status = 'delivered'
    GROUP BY c.id ORDER BY bottles DESC LIMIT 5
  `)).map((c) => ({ ...c, balance: balances[c.id] ? balances[c.id].balance : 0 }));
  const employees = await db.get("SELECT COUNT(*) AS total, SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active FROM employees");
  const topAgents = await db.all(`
    SELECT e.id, e.name, e.area, e.status,
      COUNT(d.id) AS deliveries,
      COALESCE(SUM(d.qty), 0) AS bottles,
      COALESCE(SUM(d.qty * d.unit_price), 0) AS revenue
    FROM employees e
    LEFT JOIN deliveries d ON d.employee_id = e.id AND d.status = 'delivered' AND substr(d.delivery_date, 1, 7) = ?
    GROUP BY e.id ORDER BY bottles DESC, e.name ASC LIMIT 5
  `, month);
  const todayCollections = (await db.get("SELECT COALESCE(SUM(amount), 0) AS v FROM payments WHERE status = 'paid' AND payment_date = ?", today)).v;
  const deliveriesToday = (await db.get("SELECT COUNT(*) AS c FROM deliveries WHERE delivery_date = ?", today)).c;

  res.json({
    stats: {
      totalCustomers: customers.total || 0,
      activeCustomers: customers.active || 0,
      totalBottles: bottles,
      todayBottles,
      monthBottles,
      totalReceived: received,
      pendingPayments,
      monthRevenue,
      customersWithDues,
      pendingOrders,
      activeEmployees: employees.active || 0,
      totalEmployees: employees.total || 0,
      todayCollections,
      deliveriesToday
    },
    inventory,
    supplyChart,
    revenueChart,
    methods,
    recentDeliveries,
    recentPayments,
    topCustomers,
    topAgents,
    currentMonthLabel: monthLabel(month)
  });
});

module.exports = router;
