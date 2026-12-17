const express = require('express');
const PDFDocument = require('pdfkit');
const { db, nowIso, getSetting } = require('../db');
const { requireAdmin } = require('../auth');
const {
  activity, notify, todayStr, currentMonth, getBillingRows,
  getMonthBill, monthLabel, displayDate, money
} = require('../utils');

const router = express.Router();
const METHODS = ['Cash', 'Bank Transfer', 'Easypaisa', 'JazzCash', 'Online'];

// Keep an empty or missing agent as null (never 0, which fails the foreign key).
function resolveAgentId(value, fallback) {
  const raw = value === undefined || value === '' ? fallback : value;
  if (raw === null || raw === undefined || raw === '') return null;
  const num = Number(raw);
  return Number.isFinite(num) && num > 0 ? num : null;
}

function validate(body, customer) {
  if (!body.customer_id) return 'Customer is required';
  if (!customer) return 'Customer not found';
  const amount = Number(body.amount);
  if (Number.isNaN(amount) || amount <= 0) return 'Payment amount must be greater than zero';
  if (!METHODS.includes(body.method || 'Cash')) return 'Invalid payment method';
  const period = body.period || currentMonth();
  if (!/^\d{4}-\d{2}$/.test(period)) return 'Billing period must be in YYYY-MM format';
  if (body.status && !['paid', 'pending'].includes(body.status)) return 'Invalid payment status';
  if (body.payment_date && !/^\d{4}-\d{2}-\d{2}$/.test(body.payment_date)) return 'Invalid payment date';
  return null;
}

router.get('/billing', async (req, res) => {
  const month = req.query.month || currentMonth();
  if (!/^\d{4}-\d{2}$/.test(month)) return res.status(400).json({ error: 'Month must be in YYYY-MM format' });
  const data = await getBillingRows(month, String(req.query.search || ''), req.query.agent_id || null);
  res.json(data);
});

router.get('/', async (req, res) => {
  const clauses = [];
  const params = [];
  if (req.query.customer_id) { clauses.push('p.customer_id = ?'); params.push(Number(req.query.customer_id)); }
  if (req.query.period) { clauses.push('p.period = ?'); params.push(req.query.period); }
  if (req.query.status && ['paid', 'pending'].includes(req.query.status)) { clauses.push('p.status = ?'); params.push(req.query.status); }
  if (req.query.method) { clauses.push('p.method = ?'); params.push(req.query.method); }
  if (req.query.agent_id) { clauses.push('p.agent_id = ?'); params.push(Number(req.query.agent_id)); }
  if (req.query.search) {
    clauses.push('(c.name LIKE ? OR c.code LIKE ? OR p.receipt_no LIKE ? OR c.mobile LIKE ? OR a.name LIKE ?)');
    const q = `%${req.query.search}%`;
    params.push(q, q, q, q, q);
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = await db.all(`
    SELECT p.*, c.name AS customer_name, c.code AS customer_code, c.mobile AS customer_mobile, a.name AS agent_name
    FROM payments p JOIN customers c ON c.id = p.customer_id LEFT JOIN employees a ON a.id = p.agent_id
    ${where} ORDER BY p.payment_date DESC, p.id DESC LIMIT 500
  `, ...params);
  const month = currentMonth();
  const summary = {
    receivedThisMonth: (await db.get("SELECT COALESCE(SUM(amount), 0) AS v FROM payments WHERE status = 'paid' AND substr(payment_date, 1, 7) = ?", month)).v,
    pendingAmount: (await db.get("SELECT COALESCE(SUM(amount), 0) AS v FROM payments WHERE status = 'pending'")).v,
    pendingCount: (await db.get("SELECT COUNT(*) AS c FROM payments WHERE status = 'pending'")).c,
    monthLabel: monthLabel(month)
  };
  res.json({ rows, summary, methods: METHODS });
});

router.post('/', async (req, res) => {
  const body = req.body || {};
  const customer = await db.get('SELECT * FROM customers WHERE id = ?', Number(body.customer_id));
  const err = validate(body, customer);
  if (err) return res.status(400).json({ error: err });
  const period = body.period || currentMonth();
  const status = body.status || 'paid';
  if (status === 'paid' && customer.status !== 'active') return res.status(400).json({ error: 'Cannot record a paid payment for an inactive customer' });
  const paymentDate = body.payment_date || todayStr();
  const agentId = resolveAgentId(body.agent_id, customer.agent_id);
  if (agentId && !(await db.get('SELECT id FROM employees WHERE id = ?', agentId))) return res.status(400).json({ error: 'Agent not found' });
  const info = await db.run(`
    INSERT INTO payments (customer_id, agent_id, amount, method, period, status, payment_date, notes, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `, customer.id, agentId, Number(body.amount), body.method || 'Cash', period, status, paymentDate, body.notes || '', nowIso());
  const id = info.lastInsertRowid;
  const receiptNo = `RCP-${period.replace('-', '')}-${1000 + id}`;
  await db.run('UPDATE payments SET receipt_no = ? WHERE id = ?', receiptNo, id);
  const currency = (await getSetting('business', {})).currency_symbol || 'Rs';
  await notify('payment', status === 'paid' ? 'Payment received' : 'Pending payment recorded',
    `${customer.name}: ${currency} ${money(body.amount)} via ${body.method || 'Cash'} for ${monthLabel(period)}.`, 'admin');
  if (status === 'paid') {
    await notify('payment', 'Payment received', `We received your payment of ${currency} ${money(body.amount)} for ${monthLabel(period)}. Thank you.`, 'customer', customer.id);
  }
  await activity(req.user.id, 'payment.create', 'payment', id, `${status === 'paid' ? 'Received' : 'Pending'} payment of ${body.amount} from ${customer.name}`);
  res.status(201).json(await db.get('SELECT * FROM payments WHERE id = ?', id));
});

router.put('/:id', async (req, res) => {
  const id = Number(req.params.id);
  const existing = await db.get('SELECT * FROM payments WHERE id = ?', id);
  if (!existing) return res.status(404).json({ error: 'Payment not found' });
  const body = { ...existing, ...req.body };
  const customer = await db.get('SELECT * FROM customers WHERE id = ?', Number(body.customer_id));
  const err = validate(body, customer);
  if (err) return res.status(400).json({ error: err });
  if ((body.status || 'paid') === 'paid' && existing.status !== 'paid' && customer.status !== 'active') {
    return res.status(400).json({ error: 'Cannot approve a payment for an inactive customer' });
  }
  const agentId = resolveAgentId(req.body?.agent_id, existing.agent_id);
  if (agentId && !(await db.get('SELECT id FROM employees WHERE id = ?', agentId))) return res.status(400).json({ error: 'Agent not found' });
  await db.run('UPDATE payments SET customer_id = ?, agent_id = ?, amount = ?, method = ?, period = ?, status = ?, payment_date = ?, notes = ? WHERE id = ?',
    customer.id, agentId, Number(body.amount), body.method || 'Cash', body.period, body.status || 'paid', body.payment_date || todayStr(), body.notes ?? existing.notes, id);
  await activity(req.user.id, 'payment.update', 'payment', id, `Updated payment for ${customer.name}`);
  res.json(await db.get('SELECT * FROM payments WHERE id = ?', id));
});

router.delete('/:id', requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  const existing = await db.get('SELECT p.*, c.name AS customer_name FROM payments p JOIN customers c ON c.id = p.customer_id WHERE p.id = ?', id);
  if (!existing) return res.status(404).json({ error: 'Payment not found' });
  await db.run('DELETE FROM payments WHERE id = ?', id);
  await activity(req.user.id, 'payment.delete', 'payment', id, `Deleted payment ${existing.receipt_no} for ${existing.customer_name}`);
  res.json({ message: 'Payment deleted' });
});

router.get('/:id/receipt.pdf', async (req, res) => {
  const id = Number(req.params.id);
  const payment = await db.get(`
    SELECT p.*, c.name AS customer_name, c.code AS customer_code, c.mobile, c.address, c.area, a.name AS agent_name
    FROM payments p JOIN customers c ON c.id = p.customer_id LEFT JOIN employees a ON a.id = p.agent_id WHERE p.id = ?
  `, id);
  if (!payment) return res.status(404).json({ error: 'Payment not found' });
  const business = (await getSetting('business', {})) || {};
  const currency = business.currency_symbol || 'Rs';
  const bill = await getMonthBill(payment.customer_id, payment.period);
  const doc = new PDFDocument({ size: 'A4', margin: 50 });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="Receipt-${payment.receipt_no}.pdf"`);
  doc.pipe(res);

  doc.rect(0, 0, 595, 130).fill('#0B3B8C');
  doc.fillColor('#ffffff').fontSize(22).font('Helvetica-Bold').text(business.name || 'AquaFlow Water Supply', 50, 44);
  doc.fontSize(9).font('Helvetica').fillColor('#BFDBFE').text(business.tagline || 'Pure, safe & delivered on time', 50, 74);
  doc.fontSize(8).fillColor('#DBEAFE').text(`${business.address || ''}${business.city ? ', ' + business.city : ''}`, 50, 90);
  doc.text(`${business.phone || ''}  |  ${business.email || ''}`, 50, 102);
  doc.fontSize(26).font('Helvetica-Bold').fillColor('#ffffff').text('RECEIPT', 380, 52, { width: 165, align: 'right' });
  doc.fontSize(9).font('Helvetica').fillColor('#BFDBFE').text(payment.receipt_no, 380, 86, { width: 165, align: 'right' });

  doc.fillColor('#0f172a').fontSize(10).font('Helvetica-Bold').text('BILLED TO', 50, 165);
  doc.font('Helvetica').fillColor('#334155').fontSize(10);
  doc.text(payment.customer_name, 50, 182);
  doc.fillColor('#64748b').fontSize(9);
  doc.text(`${payment.customer_code}  |  ${payment.mobile}`, 50, 198);
  if (payment.address) doc.text(payment.address, 50, 212, { width: 240 });

  doc.fillColor('#0f172a').fontSize(10).font('Helvetica-Bold').text('PAYMENT DETAILS', 340, 165);
  doc.fontSize(9).font('Helvetica');
  const detail = [
    ['Receipt no', payment.receipt_no],
    ['Payment date', displayDate(payment.payment_date)],
    ['Billing period', monthLabel(payment.period)],
    ['Method', payment.method],
    ['Collected by', payment.agent_name || '—'],
    ['Status', payment.status === 'paid' ? 'PAID' : 'PENDING']
  ];
  detail.forEach(([label, value], i) => {
    doc.fillColor('#64748b').text(label, 340, 184 + i * 18);
    doc.fillColor('#0f172a').text(String(value), 430, 184 + i * 18, { width: 125, align: 'right' });
  });

  const tableTop = 280;
  doc.rect(50, tableTop, 495, 28).fill('#EFF6FF');
  doc.fillColor('#0B3B8C').font('Helvetica-Bold').fontSize(9).text('DESCRIPTION', 62, tableTop + 9);
  doc.text('AMOUNT', 480, tableTop + 9, { width: 55, align: 'right' });
  doc.font('Helvetica').fillColor('#334155').fontSize(9);
  doc.text(`Water bottle payment — ${monthLabel(payment.period)}`, 62, tableTop + 46, { width: 300 });
  doc.text(`${currency} ${money(payment.amount)}`, 480, tableTop + 46, { width: 55, align: 'right' });
  doc.moveTo(50, tableTop + 70).lineTo(545, tableTop + 70).strokeColor('#e2e8f0').stroke();
  doc.font('Helvetica-Bold').fontSize(11).fillColor('#0f172a').text('TOTAL PAID', 62, tableTop + 82);
  doc.fontSize(14).fillColor('#0B5FFF').text(`${currency} ${money(payment.amount)}`, 430, tableTop + 80, { width: 105, align: 'right' });

  const billTop = tableTop + 140;
  doc.rect(50, billTop, 495, 90).fill('#F8FAFC').strokeColor('#E2E8F0').stroke();
  doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(9).text('PERIOD SUMMARY', 62, billTop + 12);
  doc.font('Helvetica').fontSize(9).fillColor('#475569');
  doc.text(`Bottles delivered: ${bill.bottles}`, 62, billTop + 32);
  doc.text(`Bill amount: ${currency} ${money(bill.due)}`, 62, billTop + 48);
  doc.text(`Paid for period: ${currency} ${money(bill.paid)}`, 62, billTop + 64);
  doc.fillColor(bill.balance > 0 ? '#DC2626' : '#059669').font('Helvetica-Bold')
    .text(`Remaining balance: ${currency} ${money(bill.balance)}`, 300, billTop + 64);

  doc.font('Helvetica').fontSize(8).fillColor('#94a3b8')
    .text('This is a computer-generated receipt and does not require a signature.', 50, 760, { width: 495, align: 'center' });
  doc.text('Thank you for choosing us.', 50, 774, { width: 495, align: 'center' });
  doc.end();
});

module.exports = router;
