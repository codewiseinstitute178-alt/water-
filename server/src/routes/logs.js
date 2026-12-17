const express = require('express');
const { db } = require('../db');

const router = express.Router();

router.get('/', async (req, res) => {
  const clauses = [];
  const params = [];
  if (req.query.search) {
    clauses.push('(l.action LIKE ? OR l.details LIKE ? OR a.name LIKE ?)');
    const q = `%${req.query.search}%`;
    params.push(q, q, q);
  }
  if (req.query.entity) {
    clauses.push('l.entity = ?');
    params.push(req.query.entity);
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = await db.all(`
    SELECT l.*, a.name AS admin_name, a.role AS admin_role
    FROM activity_logs l LEFT JOIN admins a ON a.id = l.admin_id
    ${where} ORDER BY l.id DESC LIMIT 300
  `, ...params);
  const entities = (await db.all('SELECT DISTINCT entity FROM activity_logs WHERE entity IS NOT NULL ORDER BY entity')).map((r) => r.entity);
  res.json({ rows, entities });
});

module.exports = router;
