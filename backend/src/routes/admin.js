const express = require('express');
const { z } = require('zod');
const { pool } = require('../db');
const { asyncHandler } = require('../errors');
const validate = require('../validate');
const { requireAuth, requireRole } = require('../auth');

const router = express.Router();

const summarySchema = z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD').optional() });

router.get('/summary', requireAuth, requireRole('admin'), validate(summarySchema, 'query'), asyncHandler(async (req, res) => {
  const { rows } = await pool.query(
    `SELECT to_char(d.day, 'YYYY-MM-DD') AS date, o.status, COUNT(o.id)::int AS orders, COALESCE(SUM(o.total), 0)::int AS amount
     FROM (SELECT COALESCE($1::date, CURRENT_DATE) AS day) d
     LEFT JOIN orders o ON o.created_at >= d.day AND o.created_at < d.day + 1
     GROUP BY d.day, o.status`,
    [req.valid.query.date || null]
  );
  const byStatus = {};
  let totalOrders = 0;
  let revenue = 0;
  for (const r of rows) {
    if (!r.status) continue;
    byStatus[r.status] = r.orders;
    if (r.status !== 'cancelled') { totalOrders += r.orders; revenue += r.amount; }
  }
  res.json({ data: { date: rows[0].date, totalOrders, revenue, byStatus } });
}));

module.exports = router;
