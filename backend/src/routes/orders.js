const express = require('express');
const { z } = require('zod');
const { pool } = require('../db');
const { HttpError, asyncHandler } = require('../errors');
const validate = require('../validate');
const { requireAuth, requireRole } = require('../auth');
const { ordersPlaced } = require('../metrics');

const router = express.Router();

const STATUSES = ['placed', 'preparing', 'ready', 'collected', 'cancelled'];
// Allowed status changes. Anything else is rejected with 409.
const TRANSITIONS = {
  placed: ['preparing', 'cancelled'],
  preparing: ['ready', 'cancelled'],
  ready: ['collected'],
  collected: [],
  cancelled: [],
};

const createSchema = z.object({
  items: z.array(z.object({
    menuItemId: z.number().int().positive(),
    quantity: z.number().int().min(1).max(20),
  })).min(1, 'Your order is empty').max(30),
  note: z.string().trim().max(200).optional(),
});
const idSchema = z.object({ id: z.coerce.number().int().positive() });
const listSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
  status: z.enum(STATUSES).optional(),
});
const statusSchema = z.object({ status: z.enum(STATUSES) });

const SELECT_ORDERS = `
  SELECT o.id, o.status, o.total, o.note, o.created_at, o.updated_at, u.id AS user_id, u.name AS user_name,
    COALESCE(json_agg(json_build_object(
      'menuItemId', oi.menu_item_id, 'name', oi.name, 'unitPrice', oi.unit_price, 'quantity', oi.quantity
    ) ORDER BY oi.id) FILTER (WHERE oi.id IS NOT NULL), '[]') AS items
  FROM orders o
  JOIN users u ON u.id = o.user_id
  LEFT JOIN order_items oi ON oi.order_id = o.id`;

const toOrder = (r) => ({
  id: r.id,
  status: r.status,
  total: r.total,
  note: r.note,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
  customer: { id: r.user_id, name: r.user_name },
  items: r.items,
});

async function fetchOrders(db, clause, params, limit, offset) {
  const lim = limit ? ` LIMIT ${Number(limit)} OFFSET ${Number(offset)}` : '';
  const { rows } = await db.query(
    `${SELECT_ORDERS} ${clause} GROUP BY o.id, u.id ORDER BY o.created_at DESC, o.id DESC${lim}`,
    params
  );
  return rows.map(toOrder);
}

// Load an order the current user is allowed to see (admins: any; students: only their own)
async function loadVisibleOrder(user, id) {
  const params = [id];
  let clause = 'WHERE o.id = $1';
  if (user.role !== 'admin') { params.push(user.id); clause += ' AND o.user_id = $2'; }
  const [order] = await fetchOrders(pool, clause, params);
  if (!order) throw new HttpError(404, 'Order not found');
  return order;
}

router.post('/', requireAuth, validate(createSchema), asyncHandler(async (req, res) => {
  // Canteen staff run the kitchen; ordering is for student accounts
  if (req.user.role !== 'student') throw new HttpError(403, 'Only student accounts can place orders');
  const { items, note } = req.valid.body;

  // Merge duplicate lines for the same item
  const wanted = new Map();
  for (const { menuItemId, quantity } of items) {
    wanted.set(menuItemId, (wanted.get(menuItemId) || 0) + quantity);
  }
  for (const [id, qty] of wanted) {
    if (qty > 20) throw new HttpError(400, `Too many of item ${id} (max 20)`);
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows: menu } = await client.query(
      'SELECT id, name, price, available FROM menu_items WHERE id = ANY($1::int[])',
      [[...wanted.keys()]]
    );
    const byId = new Map(menu.map((m) => [m.id, m]));
    const lines = [];
    for (const [id, quantity] of wanted) {
      const item = byId.get(id);
      if (!item) throw new HttpError(400, `Menu item ${id} does not exist`);
      if (!item.available) throw new HttpError(400, `${item.name} is not available right now`);
      lines.push({ id, name: item.name, unitPrice: item.price, quantity });
    }
    // Prices always come from the database, never from the client
    const total = lines.reduce((sum, l) => sum + l.unitPrice * l.quantity, 0);
    const { rows: [order] } = await client.query(
      'INSERT INTO orders (user_id, total, note) VALUES ($1, $2, $3) RETURNING id',
      [req.user.id, total, note || null]
    );
    await client.query(
      `INSERT INTO order_items (order_id, menu_item_id, name, unit_price, quantity)
       SELECT $1, * FROM unnest($2::int[], $3::text[], $4::int[], $5::int[])`,
      [order.id, lines.map((l) => l.id), lines.map((l) => l.name), lines.map((l) => l.unitPrice), lines.map((l) => l.quantity)]
    );
    await client.query('COMMIT');
    ordersPlaced.inc();
    const [created] = await fetchOrders(pool, 'WHERE o.id = $1', [order.id]);
    res.status(201).json({ data: created });
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}));

router.get('/', requireAuth, validate(listSchema, 'query'), asyncHandler(async (req, res) => {
  const { page, limit, status } = req.valid.query;
  const where = [];
  const params = [];
  if (req.user.role !== 'admin') { params.push(req.user.id); where.push(`o.user_id = $${params.length}`); }
  if (status) { params.push(status); where.push(`o.status = $${params.length}`); }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const { rows: [{ count }] } = await pool.query(`SELECT COUNT(*)::int AS count FROM orders o ${clause}`, params);
  const data = await fetchOrders(pool, clause, params, limit, (page - 1) * limit);
  res.json({ data, page, limit, total: count });
}));

router.get('/:id', requireAuth, validate(idSchema, 'params'), asyncHandler(async (req, res) => {
  res.json({ data: await loadVisibleOrder(req.user, req.valid.params.id) });
}));

router.post('/:id/cancel', requireAuth, validate(idSchema, 'params'), asyncHandler(async (req, res) => {
  const order = await loadVisibleOrder(req.user, req.valid.params.id);
  // Students may only cancel before the kitchen starts; admins use the status endpoint
  const { rowCount } = await pool.query(
    "UPDATE orders SET status = 'cancelled', updated_at = now() WHERE id = $1 AND status = 'placed'",
    [order.id]
  );
  if (!rowCount) throw new HttpError(409, `An order that is ${order.status} cannot be cancelled`);
  res.json({ data: await loadVisibleOrder(req.user, order.id) });
}));

router.patch('/:id/status', requireAuth, requireRole('admin'), validate(idSchema, 'params'), validate(statusSchema),
  asyncHandler(async (req, res) => {
    const order = await loadVisibleOrder(req.user, req.valid.params.id);
    const next = req.valid.body.status;
    if (!TRANSITIONS[order.status].includes(next)) {
      throw new HttpError(409, `Cannot change an order from ${order.status} to ${next}`);
    }
    // Conditional update guards against two admins changing the same order at once
    const { rowCount } = await pool.query(
      'UPDATE orders SET status = $1, updated_at = now() WHERE id = $2 AND status = $3',
      [next, order.id, order.status]
    );
    if (!rowCount) throw new HttpError(409, 'The order was changed by someone else, please refresh');
    res.json({ data: await loadVisibleOrder(req.user, order.id) });
  }));

module.exports = router;
