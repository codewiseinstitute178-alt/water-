const express = require('express');
const { db } = require('../db');

const router = express.Router();

router.get('/', async (req, res) => {
  const customers = await db.all(`
    SELECT id, code, name, mobile, whatsapp, address, area, joined_at, created_at
    FROM customers WHERE status = 'pending' ORDER BY id DESC
  `);

  const orders = await db.all(`
    SELECT o.*, c.name AS customer_name, c.code AS customer_code, c.mobile AS customer_mobile, c.area AS customer_area,
      c.status AS customer_status, c.bottle_price, c.agent_id, a.name AS agent_name
    FROM orders o JOIN customers c ON c.id = o.customer_id LEFT JOIN employees a ON a.id = c.agent_id
    WHERE o.status = 'pending' ORDER BY o.id DESC
  `);

  const deliveries = await db.all(`
    SELECT d.*, c.name AS customer_name, c.code AS customer_code, c.mobile AS customer_mobile, c.area AS customer_area,
      c.status AS customer_status, e.name AS employee_name
    FROM deliveries d JOIN customers c ON c.id = d.customer_id LEFT JOIN employees e ON e.id = d.employee_id
    WHERE d.status = 'pending' ORDER BY d.delivery_date DESC, d.id DESC
  `);

  const payments = await db.all(`
    SELECT p.*, c.name AS customer_name, c.code AS customer_code, c.mobile AS customer_mobile, c.area AS customer_area,
      c.status AS customer_status, a.name AS agent_name
    FROM payments p JOIN customers c ON c.id = p.customer_id LEFT JOIN employees a ON a.id = p.agent_id
    WHERE p.status = 'pending' ORDER BY p.payment_date DESC, p.id DESC
  `);

  res.json({
    customers,
    orders,
    deliveries,
    payments,
    counts: {
      customers: customers.length,
      orders: orders.length,
      deliveries: deliveries.length,
      payments: payments.length,
      total: customers.length + orders.length + deliveries.length + payments.length
    }
  });
});

module.exports = router;
