const express = require('express');
const ExcelJS = require('exceljs');
const PDFDocument = require('pdfkit');
const { db, getSetting } = require('../db');
const { duePaidMaps, parseRange, monthLabel, displayDate, money } = require('../utils');

const router = express.Router();
const TYPES = ['sales', 'customers', 'supply', 'payments', 'pending', 'employees'];

function summaryItem(label, value, format = 'number') {
  return { label, value, format };
}

async function buildReport(type, opts = {}) {
  const business = (await getSetting('business', {})) || {};
  const currency = business.currency_symbol || 'Rs';
  const { from, to } = parseRange(opts.from, opts.to);
  const group = ['day', 'week', 'month'].includes(opts.group) ? opts.group : 'day';
  const groupLabel = group === 'day' ? 'Daily' : group === 'week' ? 'Weekly' : 'Monthly';
  const agentId = opts.agent ? Number(opts.agent) : null;
  const agentSuffix = agentId ? ' AND d.employee_id = ?' : '';
  const rangeParams = agentId ? [from, to, agentId] : [from, to];

  if (type === 'sales') {
    const expr = group === 'month'
      ? "substr(delivery_date, 1, 7)"
      : group === 'week'
        ? "strftime('%Y-W%W', delivery_date)"
        : 'delivery_date';
    const rows = await db.all(`
      SELECT ${expr} AS period,
        COUNT(*) AS deliveries,
        COALESCE(SUM(qty), 0) AS bottles,
        COALESCE(SUM(empties_returned), 0) AS empties,
        COALESCE(SUM(qty * unit_price), 0) AS revenue
      FROM deliveries d
      WHERE status = 'delivered' AND delivery_date BETWEEN ? AND ?${agentSuffix}
      GROUP BY period ORDER BY period ASC
    `, ...rangeParams);
    const totals = rows.reduce((a, r) => ({
      bottles: a.bottles + r.bottles, revenue: a.revenue + r.revenue,
      deliveries: a.deliveries + r.deliveries, empties: a.empties + r.empties
    }), { bottles: 0, revenue: 0, deliveries: 0, empties: 0 });
    return {
      type, title: `${groupLabel} Sales Report`,
      subtitle: `${displayDate(from)} — ${displayDate(to)}`,
      range: { from, to, group },
      columns: [
        { key: 'period', label: 'Period', width: 130, format: group === 'day' ? 'date' : 'text' },
        { key: 'deliveries', label: 'Deliveries', width: 100, align: 'right' },
        { key: 'bottles', label: 'Bottles', width: 100, align: 'right' },
        { key: 'empties', label: 'Empties Returned', width: 140, align: 'right' },
        { key: 'revenue', label: `Revenue (${currency})`, width: 140, align: 'right', format: 'money' }
      ],
      rows,
      summary: [
        summaryItem('Bottles supplied', totals.bottles),
        summaryItem('Revenue', totals.revenue, 'money'),
        summaryItem('Deliveries', totals.deliveries),
        summaryItem('Empties returned', totals.empties)
      ]
    };
  }

  if (type === 'customers') {
    const balances = await duePaidMaps();
    const aggregate = await db.all(`SELECT customer_id, SUM(qty) AS bottles, MAX(delivery_date) AS last_delivery FROM deliveries WHERE status = 'delivered' GROUP BY customer_id`);
    const map = Object.fromEntries(aggregate.map((r) => [r.customer_id, r]));
    const customers = await db.all(`
      SELECT c.id, c.code, c.name, c.mobile, c.area, c.status, c.bottle_price, c.agent_id, e.name AS agent
      FROM customers c LEFT JOIN employees e ON e.id = c.agent_id
      ${agentId ? 'WHERE c.agent_id = ?' : ''} ORDER BY c.name
    `, ...(agentId ? [agentId] : []));
    const rows = customers.map((c) => ({
      code: c.code,
      name: c.name,
      mobile: c.mobile,
      area: c.area || '-',
      agent: c.agent || 'Unassigned',
      status: c.status,
      bottles: map[c.id]?.bottles || 0,
      balance: balances[c.id]?.balance || 0
    }));
    return {
      type, title: 'Customer Report', subtitle: 'All registered customers',
      range: { from, to },
      columns: [
        { key: 'code', label: 'Customer ID', width: 90 },
        { key: 'name', label: 'Customer', width: 140 },
        { key: 'mobile', label: 'Mobile', width: 105 },
        { key: 'area', label: 'Area', width: 120 },
        { key: 'agent', label: 'Agent', width: 110 },
        { key: 'status', label: 'Status', width: 75 },
        { key: 'bottles', label: 'Bottles Supplied', width: 100, align: 'right' },
        { key: 'balance', label: `Pending (${currency})`, width: 100, align: 'right', format: 'money' }
      ],
      rows,
      summary: [
        summaryItem('Total customers', rows.length),
        summaryItem('Active customers', rows.filter((r) => r.status === 'active').length),
        summaryItem('Bottles supplied', rows.reduce((a, r) => a + r.bottles, 0)),
        summaryItem('Outstanding amount', rows.reduce((a, r) => a + r.balance, 0), 'money')
      ]
    };
  }

  if (type === 'supply') {
    const rows = await db.all(`
      SELECT d.delivery_date AS period, c.name AS customer, e.name AS employee, d.qty AS bottles,
        d.empties_returned AS empties, d.status, d.qty * d.unit_price AS amount
      FROM deliveries d JOIN customers c ON c.id = d.customer_id LEFT JOIN employees e ON e.id = d.employee_id
      WHERE d.delivery_date BETWEEN ? AND ?${agentSuffix}
      ORDER BY d.delivery_date DESC, d.id DESC
    `, ...rangeParams);
    const delivered = rows.filter((r) => r.status === 'delivered');
    return {
      type, title: 'Bottle Supply Report', subtitle: `${displayDate(from)} — ${displayDate(to)}`,
      range: { from, to },
      columns: [
        { key: 'period', label: 'Date', width: 100, format: 'date' },
        { key: 'customer', label: 'Customer', width: 135 },
        { key: 'employee', label: 'Agent', width: 115 },
        { key: 'bottles', label: 'Bottles', width: 80, align: 'right' },
        { key: 'empties', label: 'Empties', width: 80, align: 'right' },
        { key: 'status', label: 'Status', width: 90 },
        { key: 'amount', label: `Value (${currency})`, width: 110, align: 'right', format: 'money' }
      ],
      rows,
      summary: [
        summaryItem('Delivered bottles', delivered.reduce((a, r) => a + r.bottles, 0)),
        summaryItem('Deliveries', rows.length),
        summaryItem('Empties returned', delivered.reduce((a, r) => a + r.empties, 0)),
        summaryItem('Pending deliveries', rows.filter((r) => r.status === 'pending').length)
      ]
    };
  }

  if (type === 'payments') {
    const rows = await db.all(`
      SELECT p.payment_date AS period, p.receipt_no, c.name AS customer, a.name AS agent, p.method,
        p.period AS billing_period, p.amount, p.status
      FROM payments p JOIN customers c ON c.id = p.customer_id LEFT JOIN employees a ON a.id = p.agent_id
      WHERE p.status = 'paid' AND p.payment_date BETWEEN ? AND ?${agentId ? ' AND p.agent_id = ?' : ''}
      ORDER BY p.payment_date DESC, p.id DESC
    `, ...rangeParams);
    const total = rows.reduce((a, r) => a + r.amount, 0);
    return {
      type, title: 'Payment Collection Report', subtitle: `${displayDate(from)} — ${displayDate(to)}`,
      range: { from, to },
      columns: [
        { key: 'period', label: 'Date', width: 100, format: 'date' },
        { key: 'receipt_no', label: 'Receipt', width: 130 },
        { key: 'customer', label: 'Customer', width: 140 },
        { key: 'agent', label: 'Agent', width: 110 },
        { key: 'method', label: 'Method', width: 95 },
        { key: 'billing_period', label: 'Billing Month', width: 105, format: 'month' },
        { key: 'amount', label: `Amount (${currency})`, width: 100, align: 'right', format: 'money' }
      ],
      rows,
      summary: [
        summaryItem('Total collected', total, 'money'),
        summaryItem('Payments recorded', rows.length),
        summaryItem('Average payment', rows.length ? Math.round(total / rows.length) : 0, 'money'),
        summaryItem('Billing month', rows.length ? monthLabel(rows[0].billing_period) : '—', 'text')
      ]
    };
  }

  if (type === 'pending') {
    const balances = await duePaidMaps();
    const last = await db.all("SELECT customer_id, MAX(delivery_date) AS last_delivery FROM deliveries WHERE status = 'delivered' GROUP BY customer_id");
    const lastMap = Object.fromEntries(last.map((r) => [r.customer_id, r.last_delivery]));
    const customers = await db.all(`
      SELECT c.id, c.code, c.name, c.mobile, c.area, c.agent_id, e.name AS agent
      FROM customers c LEFT JOIN employees e ON e.id = c.agent_id
      ${agentId ? 'WHERE c.agent_id = ?' : ''}
    `, ...(agentId ? [agentId] : []));
    const rows = customers
      .map((c) => ({ ...c, due: balances[c.id]?.due || 0, paid: balances[c.id]?.paid || 0, balance: balances[c.id]?.balance || 0, last_delivery: lastMap[c.id] || null }))
      .filter((r) => r.balance > 0)
      .sort((a, b) => b.balance - a.balance);
    return {
      type, title: 'Pending Payments Report', subtitle: 'All outstanding customer balances',
      range: { from, to },
      columns: [
        { key: 'name', label: 'Customer', width: 135 },
        { key: 'mobile', label: 'Mobile', width: 105 },
        { key: 'agent', label: 'Agent', width: 105 },
        { key: 'due', label: `Total Billed (${currency})`, width: 100, align: 'right', format: 'money' },
        { key: 'paid', label: `Total Paid (${currency})`, width: 100, align: 'right', format: 'money' },
        { key: 'balance', label: `Outstanding (${currency})`, width: 105, align: 'right', format: 'money' },
        { key: 'last_delivery', label: 'Last Delivery', width: 100, format: 'date' }
      ],
      rows,
      summary: [
        summaryItem('Total outstanding', rows.reduce((a, r) => a + r.balance, 0), 'money'),
        summaryItem('Customers with dues', rows.length),
        summaryItem('Total billed', rows.reduce((a, r) => a + r.due, 0), 'money'),
        summaryItem('Total collected', rows.reduce((a, r) => a + r.paid, 0), 'money')
      ]
    };
  }

  // delivery agents
  const rowsRaw = await db.all(`
    SELECT e.id, e.name AS agent, e.phone, e.area, e.status,
      COUNT(d.id) AS deliveries,
      COALESCE(SUM(CASE WHEN d.status = 'delivered' THEN d.qty ELSE 0 END), 0) AS bottles,
      COUNT(DISTINCT CASE WHEN d.status = 'delivered' THEN d.customer_id END) AS customers,
      COALESCE(SUM(CASE WHEN d.status = 'delivered' THEN d.qty * d.unit_price ELSE 0 END), 0) AS revenue,
      SUM(CASE WHEN d.status = 'pending' THEN 1 ELSE 0 END) AS pending_deliveries
    FROM employees e
    LEFT JOIN deliveries d ON d.employee_id = e.id AND d.delivery_date BETWEEN ? AND ?
    ${agentId ? 'WHERE e.id = ?' : ''}
    GROUP BY e.id ORDER BY bottles DESC
  `, ...(agentId ? [from, to, agentId] : [from, to]));
  return {
    type, title: 'Delivery Agent Performance Report', subtitle: `${displayDate(from)} — ${displayDate(to)}`,
    range: { from, to },
    columns: [
      { key: 'agent', label: 'Agent', width: 120 },
      { key: 'phone', label: 'Contact', width: 100 },
      { key: 'area', label: 'Delivery Areas', width: 140 },
      { key: 'deliveries', label: 'Deliveries', width: 80, align: 'right' },
      { key: 'bottles', label: 'Bottles', width: 80, align: 'right' },
      { key: 'customers', label: 'Customers', width: 80, align: 'right' },
      { key: 'revenue', label: `Revenue (${currency})`, width: 100, align: 'right', format: 'money' }
    ],
    rows: rowsRaw,
    summary: [
      summaryItem('Deliveries completed', rowsRaw.reduce((a, r) => a + (r.deliveries - (r.pending_deliveries || 0)), 0)),
      summaryItem('Bottles delivered', rowsRaw.reduce((a, r) => a + r.bottles, 0)),
      summaryItem('Revenue generated', rowsRaw.reduce((a, r) => a + r.revenue, 0), 'money'),
      summaryItem('Active agents', rowsRaw.filter((r) => r.status === 'active').length)
    ]
  };
}

router.get('/:type/export', async (req, res) => {
  const type = req.params.type;
  if (!TYPES.includes(type)) return res.status(400).json({ error: 'Unknown report type' });
  const format = req.query.format === 'pdf' ? 'pdf' : 'xlsx';
  const report = await buildReport(type, { from: req.query.from, to: req.query.to, group: req.query.group, agent: req.query.agent });
  const business = (await getSetting('business', {})) || {};
  const fileBase = `${type}-report-${report.range.from}-to-${report.range.to}`;

  if (format === 'xlsx') {
    const wb = new ExcelJS.Workbook();
    wb.creator = business.name || 'Water Supply Manager';
    const ws = wb.addWorksheet(report.title.slice(0, 28));
    const colCount = report.columns.length;
    ws.mergeCells(1, 1, 1, colCount);
    ws.getCell(1, 1).value = business.name || 'AquaFlow Water Supply';
    ws.getCell(1, 1).font = { size: 16, bold: true, color: { argb: 'FF0B3B8C' } };
    ws.mergeCells(2, 1, 2, colCount);
    ws.getCell(2, 1).value = report.title;
    ws.getCell(2, 1).font = { size: 12, bold: true, color: { argb: 'FF0F172A' } };
    ws.mergeCells(3, 1, 3, colCount);
    ws.getCell(3, 1).value = `${report.subtitle}   |   Generated: ${new Date().toLocaleString('en-GB')}`;
    ws.getCell(3, 1).font = { size: 9, italic: true, color: { argb: 'FF64748B' } };
    ws.getRow(1).height = 26;
    ws.getRow(2).height = 20;

    report.columns.forEach((col, i) => {
      ws.getColumn(i + 1).width = Math.max(12, Math.round(col.width / 7));
      const cell = ws.getCell(5, i + 1);
      cell.value = col.label;
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 9 };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0B3B8C' } };
      cell.alignment = { vertical: 'middle', horizontal: col.align === 'right' ? 'right' : 'left' };
      cell.border = { bottom: { style: 'thin', color: { argb: 'FF1D4ED8' } } };
    });
    ws.getRow(5).height = 22;

    report.rows.forEach((row, ri) => {
      report.columns.forEach((col, ci) => {
        const cell = ws.getCell(6 + ri, ci + 1);
        let value = row[col.key];
        if (col.format === 'date' && value) value = displayDate(value);
        if (col.format === 'month' && value) value = monthLabel(value);
        cell.value = value === null || value === undefined ? '' : value;
        cell.font = { size: 9, color: { argb: 'FF334155' } };
        cell.alignment = { vertical: 'middle', horizontal: col.align === 'right' ? 'right' : 'left' };
        cell.border = { bottom: { style: 'hair', color: { argb: 'FFE2E8F0' } } };
        if (col.format === 'money') cell.numFmt = '#,##0';
        if (ri % 2 === 1) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
      });
    });

    const summaryStart = 7 + report.rows.length;
    report.summary.forEach((s, i) => {
      const labelCell = ws.getCell(summaryStart + i, 1);
      labelCell.value = s.label;
      labelCell.font = { bold: true, size: 9, color: { argb: 'FF475569' } };
      const valueCell = ws.getCell(summaryStart + i, 2);
      valueCell.value = s.format === 'text' ? s.value : s.value;
      valueCell.font = { bold: true, size: 9, color: { argb: 'FF0F172A' } };
      if (s.format === 'money') valueCell.numFmt = '#,##0';
    });

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${fileBase}.xlsx"`);
    await wb.xlsx.write(res);
    res.end();
    return;
  }

  // PDF (A4 landscape)
  const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 40, bufferPages: true });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${fileBase}.pdf"`);
  doc.pipe(res);
  const pageW = 842;
  const left = 40;
  const right = pageW - 40;
  const usable = right - left;

  doc.rect(0, 0, pageW, 62).fill('#0B3B8C');
  doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(16).text(business.name || 'AquaFlow Water Supply', left, 16);
  doc.font('Helvetica').fontSize(8).fillColor('#BFDBFE')
    .text(`${business.phone || ''}  |  ${business.email || ''}  |  ${business.address || ''}${business.city ? ', ' + business.city : ''}`, left, 38);
  doc.font('Helvetica-Bold').fontSize(14).fillColor('#ffffff').text(report.title, 500, 18, { width: 302, align: 'right' });
  doc.font('Helvetica').fontSize(8).fillColor('#BFDBFE').text(report.subtitle, 500, 38, { width: 302, align: 'right' });

  const scale = usable / report.columns.reduce((a, c) => a + c.width, 0);
  const cols = report.columns.map((c) => ({ ...c, width: c.width * scale }));
  let y = 80;

  const drawHeader = () => {
    doc.rect(left, y, usable, 20).fill('#EFF6FF');
    let x = left;
    cols.forEach((col) => {
      doc.fillColor('#0B3B8C').font('Helvetica-Bold').fontSize(7.5)
        .text(col.label, x + 4, y + 6, { width: col.width - 8, align: col.align === 'right' ? 'right' : 'left', lineBreak: false });
      x += col.width;
    });
    y += 20;
  };
  drawHeader();

  const fmt = (row, col) => {
    let value = row[col.key];
    if (col.format === 'date' && value) value = displayDate(value);
    if (col.format === 'month' && value) value = monthLabel(value);
    if (col.format === 'money') value = value === null || value === undefined ? '' : new Intl.NumberFormat('en-PK').format(value);
    if (value === null || value === undefined) value = '';
    return String(value);
  };
  const fitText = (text, width) => {
    let t = text;
    while (doc.widthOfString(t) > width && t.length > 0) t = t.slice(0, -2);
    return t === text ? t : `${t.slice(0, Math.max(0, t.length - 2))}..`;
  };

  report.rows.forEach((row, index) => {
    if (y > 520) {
      doc.addPage();
      y = 50;
      drawHeader();
    }
    if (index % 2 === 1) doc.rect(left, y, usable, 17).fill('#F8FAFC');
    let x = left;
    cols.forEach((col) => {
      doc.fillColor('#334155').font('Helvetica').fontSize(7.5)
        .text(fitText(fmt(row, col), col.width - 8), x + 4, y + 5, { width: col.width - 8, align: col.align === 'right' ? 'right' : 'left', lineBreak: false });
      x += col.width;
    });
    y += 17;
  });

  if (!report.rows.length) {
    doc.fillColor('#94a3b8').font('Helvetica-Oblique').fontSize(9).text('No records found for this period.', left, y + 10);
    y += 30;
  }

  y += 12;
  if (y > 460) {
    doc.addPage();
    y = 50;
  }
  doc.rect(left, y, usable, 46).fill('#F1F5F9');
  const colW = usable / report.summary.length;
  report.summary.forEach((s, i) => {
    const x = left + i * colW;
    doc.fillColor('#64748b').font('Helvetica').fontSize(7).text(s.label.toUpperCase(), x + 10, y + 10, { width: colW - 20 });
    const display = s.format === 'money'
      ? `${business.currency_symbol || 'Rs'} ${new Intl.NumberFormat('en-PK').format(s.value)}`
      : s.format === 'text' ? String(s.value) : new Intl.NumberFormat('en-PK').format(s.value);
    doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(11).text(display, x + 10, y + 24, { width: colW - 20 });
  });

  const pageRange = doc.bufferedPageRange();
  for (let i = 0; i < pageRange.count; i++) {
    doc.switchToPage(pageRange.start + i);
    doc.fillColor('#94a3b8').font('Helvetica').fontSize(7)
      .text(`Generated ${new Date().toLocaleString('en-GB')}  |  Water Supply Manager`, left, 538, { width: usable - 60 });
    doc.text(`Page ${i + 1} of ${pageRange.count}`, right - 80, 538, { width: 80, align: 'right' });
  }
  doc.end();
});

router.get('/:type', async (req, res) => {
  const type = req.params.type;
  if (!TYPES.includes(type)) return res.status(400).json({ error: 'Unknown report type' });
  res.json(await buildReport(type, { from: req.query.from, to: req.query.to, group: req.query.group, agent: req.query.agent }));
});

module.exports = router;
