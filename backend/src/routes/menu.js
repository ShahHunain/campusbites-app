const express = require('express');
const { z } = require('zod');
const { pool } = require('../db');
const { HttpError, asyncHandler } = require('../errors');
const validate = require('../validate');
const { optionalAuth, requireAuth, requireRole } = require('../auth');

const router = express.Router();

const listSchema = z.object({
  category: z.string().trim().max(40).optional(),
  q: z.string().trim().max(60).optional(),
  includeUnavailable: z.enum(['true', 'false']).optional().transform((v) => v === 'true'),
});
const itemSchema = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(300).default(''),
  category: z.string().trim().min(2).max(40),
  price: z.number().int().min(0).max(100000),
  available: z.boolean().default(true),
});
const idSchema = z.object({ id: z.coerce.number().int().positive() });

const toItem = (r) => ({
  id: r.id, name: r.name, description: r.description, category: r.category, price: r.price, available: r.available,
});

router.get('/', optionalAuth, validate(listSchema, 'query'), asyncHandler(async (req, res) => {
  const { category, q, includeUnavailable } = req.valid.query;
  if (includeUnavailable && (!req.user || req.user.role !== 'admin')) {
    throw new HttpError(403, 'Only admins can list unavailable items');
  }
  const where = [];
  const params = [];
  if (!includeUnavailable) where.push('available = true');
  if (category) { params.push(category); where.push(`category = $${params.length}`); }
  if (q) {
    params.push(`%${q.replace(/[\\%_]/g, '\\$&')}%`);
    where.push(`(name ILIKE $${params.length} OR description ILIKE $${params.length})`);
  }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const { rows } = await pool.query(
    `SELECT id, name, description, category, price, available FROM menu_items ${clause} ORDER BY category, name`,
    params
  );
  res.json({ data: rows.map(toItem) });
}));

router.post('/', requireAuth, requireRole('admin'), validate(itemSchema), asyncHandler(async (req, res) => {
  const { name, description, category, price, available } = req.valid.body;
  const { rows } = await pool.query(
    `INSERT INTO menu_items (name, description, category, price, available)
     VALUES ($1, $2, $3, $4, $5) RETURNING id, name, description, category, price, available`,
    [name, description, category, price, available]
  );
  res.status(201).json({ data: toItem(rows[0]) });
}));

router.put('/:id', requireAuth, requireRole('admin'), validate(idSchema, 'params'), validate(itemSchema),
  asyncHandler(async (req, res) => {
    const { name, description, category, price, available } = req.valid.body;
    const { rows } = await pool.query(
      `UPDATE menu_items SET name=$1, description=$2, category=$3, price=$4, available=$5, updated_at=now()
       WHERE id=$6 RETURNING id, name, description, category, price, available`,
      [name, description, category, price, available, req.valid.params.id]
    );
    if (!rows[0]) throw new HttpError(404, 'Menu item not found');
    res.json({ data: toItem(rows[0]) });
  }));

module.exports = router;
