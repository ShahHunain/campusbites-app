const { pool, resetDb, newAgent, registerStudent, loginAdmin, addMenuItem } = require('./helpers');

beforeEach(resetDb);
afterAll(() => pool.end());

describe('placing orders', () => {
  test('requires login', async () => {
    const item = await addMenuItem();
    const res = await newAgent().post('/api/orders').send({ items: [{ menuItemId: item.id, quantity: 1 }] });
    expect(res.status).toBe(401);
  });

  test('admin (canteen staff) accounts cannot place orders', async () => {
    const item = await addMenuItem();
    const admin = await loginAdmin();
    const res = await admin.post('/api/orders').send({ items: [{ menuItemId: item.id, quantity: 1 }] });
    expect(res.status).toBe(403);
    const { rows } = await pool.query('SELECT COUNT(*)::int AS n FROM orders');
    expect(rows[0].n).toBe(0);
  });

  test('calculates the total on the server and snapshots prices', async () => {
    const burger = await addMenuItem({ name: 'Burger', price: 400 });
    const chai = await addMenuItem({ name: 'Chai', price: 60 });
    const student = await registerStudent();

    const res = await student.post('/api/orders').send({
      items: [{ menuItemId: burger.id, quantity: 2 }, { menuItemId: chai.id, quantity: 1 }],
      note: 'Less spicy please',
    });
    expect(res.status).toBe(201);
    expect(res.body.data.total).toBe(400 * 2 + 60);
    expect(res.body.data.status).toBe('placed');
    expect(res.body.data.note).toBe('Less spicy please');

    // Changing the menu price later must not change the old order
    await pool.query('UPDATE menu_items SET price = 999 WHERE id = $1', [burger.id]);
    const again = await student.get(`/api/orders/${res.body.data.id}`);
    expect(again.body.data.total).toBe(860);
    expect(again.body.data.items.find((i) => i.name === 'Burger').unitPrice).toBe(400);
  });

  test('ignores any price sent by the client', async () => {
    const item = await addMenuItem({ price: 400 });
    const student = await registerStudent();
    const res = await student.post('/api/orders').send({ items: [{ menuItemId: item.id, quantity: 1, price: 1 }] });
    expect(res.status).toBe(201);
    expect(res.body.data.total).toBe(400);
  });

  test('merges duplicate lines for the same item', async () => {
    const item = await addMenuItem({ price: 100 });
    const student = await registerStudent();
    const res = await student.post('/api/orders').send({
      items: [{ menuItemId: item.id, quantity: 2 }, { menuItemId: item.id, quantity: 3 }],
    });
    expect(res.body.data.items).toHaveLength(1);
    expect(res.body.data.items[0].quantity).toBe(5);
    expect(res.body.data.total).toBe(500);
  });

  test('rejects empty orders, unknown items, unavailable items and bad quantities', async () => {
    const ok = await addMenuItem();
    const off = await addMenuItem({ name: 'Sold out', available: false });
    const student = await registerStudent();
    const post = (items) => student.post('/api/orders').send({ items });

    expect((await post([])).status).toBe(400);
    expect((await post([{ menuItemId: 9999, quantity: 1 }])).status).toBe(400);
    expect((await post([{ menuItemId: off.id, quantity: 1 }])).status).toBe(400);
    expect((await post([{ menuItemId: ok.id, quantity: 0 }])).status).toBe(400);
    expect((await post([{ menuItemId: ok.id, quantity: 21 }])).status).toBe(400);
    expect((await post([{ menuItemId: ok.id, quantity: 15 }, { menuItemId: ok.id, quantity: 15 }])).status).toBe(400);
    const { rows } = await pool.query('SELECT COUNT(*)::int AS n FROM orders');
    expect(rows[0].n).toBe(0); // nothing half-saved
  });
});

describe('viewing orders', () => {
  test('students see only their own orders, admins see all, with pagination', async () => {
    const item = await addMenuItem();
    const alice = await registerStudent('alice@test.local', 'Alice');
    const bob = await registerStudent('bob@test.local', 'Bob');
    const admin = await loginAdmin();
    const body = { items: [{ menuItemId: item.id, quantity: 1 }] };
    await alice.post('/api/orders').send(body);
    await alice.post('/api/orders').send(body);
    const bobOrder = await bob.post('/api/orders').send(body);

    const mine = await alice.get('/api/orders');
    expect(mine.body.total).toBe(2);
    expect(mine.body.data.every((o) => o.customer.name === 'Alice')).toBe(true);

    const all = await admin.get('/api/orders?limit=2&page=1');
    expect(all.body).toMatchObject({ total: 3, page: 1, limit: 2 });
    expect(all.body.data).toHaveLength(2);

    // Alice cannot open Bob's order, and gets no hint that it exists
    expect((await alice.get(`/api/orders/${bobOrder.body.data.id}`)).status).toBe(404);
    expect((await admin.get(`/api/orders/${bobOrder.body.data.id}`)).status).toBe(200);
  });

  test('admins can filter by status', async () => {
    const item = await addMenuItem();
    const student = await registerStudent();
    const admin = await loginAdmin();
    const o = await student.post('/api/orders').send({ items: [{ menuItemId: item.id, quantity: 1 }] });
    await admin.patch(`/api/orders/${o.body.data.id}/status`).send({ status: 'preparing' });
    expect((await admin.get('/api/orders?status=preparing')).body.total).toBe(1);
    expect((await admin.get('/api/orders?status=placed')).body.total).toBe(0);
  });
});

describe('cancelling and status changes', () => {
  async function placedOrder(student) {
    const item = await addMenuItem();
    const res = await student.post('/api/orders').send({ items: [{ menuItemId: item.id, quantity: 1 }] });
    return res.body.data.id;
  }

  test('a student can cancel their own order while it is still placed', async () => {
    const student = await registerStudent();
    const id = await placedOrder(student);
    const res = await student.post(`/api/orders/${id}/cancel`);
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('cancelled');
  });

  test('cannot cancel once the kitchen has started, or someone else\'s order', async () => {
    const student = await registerStudent();
    const other = await registerStudent('other@test.local');
    const admin = await loginAdmin();
    const id = await placedOrder(student);
    expect((await other.post(`/api/orders/${id}/cancel`)).status).toBe(404);
    await admin.patch(`/api/orders/${id}/status`).send({ status: 'preparing' });
    expect((await student.post(`/api/orders/${id}/cancel`)).status).toBe(409);
  });

  test('admin moves an order through the valid flow', async () => {
    const student = await registerStudent();
    const admin = await loginAdmin();
    const id = await placedOrder(student);
    for (const status of ['preparing', 'ready', 'collected']) {
      const res = await admin.patch(`/api/orders/${id}/status`).send({ status });
      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe(status);
    }
  });

  test('invalid jumps and changes to finished orders are rejected', async () => {
    const student = await registerStudent();
    const admin = await loginAdmin();
    const id = await placedOrder(student);
    expect((await admin.patch(`/api/orders/${id}/status`).send({ status: 'collected' })).status).toBe(409);
    await admin.patch(`/api/orders/${id}/status`).send({ status: 'cancelled' });
    expect((await admin.patch(`/api/orders/${id}/status`).send({ status: 'preparing' })).status).toBe(409);
    expect((await admin.patch(`/api/orders/${id}/status`).send({ status: 'bogus' })).status).toBe(400);
  });

  test('students cannot change status', async () => {
    const student = await registerStudent();
    const id = await placedOrder(student);
    expect((await student.patch(`/api/orders/${id}/status`).send({ status: 'ready' })).status).toBe(403);
  });
});

describe('admin summary', () => {
  test('counts orders and revenue, excluding cancelled ones', async () => {
    const item = await addMenuItem({ price: 100 });
    const student = await registerStudent();
    const admin = await loginAdmin();
    const body = { items: [{ menuItemId: item.id, quantity: 2 }] };
    await student.post('/api/orders').send(body);
    await student.post('/api/orders').send(body);
    const cancelled = await student.post('/api/orders').send(body);
    await student.post(`/api/orders/${cancelled.body.data.id}/cancel`);

    const res = await admin.get('/api/admin/summary');
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ totalOrders: 2, revenue: 400, byStatus: { placed: 2, cancelled: 1 } });
  });

  test('is admin-only and validates the date', async () => {
    const student = await registerStudent();
    const admin = await loginAdmin();
    expect((await student.get('/api/admin/summary')).status).toBe(403);
    expect((await admin.get('/api/admin/summary?date=yesterday')).status).toBe(400);
    const empty = await admin.get('/api/admin/summary?date=2020-01-01');
    expect(empty.body.data).toMatchObject({ date: '2020-01-01', totalOrders: 0, revenue: 0 });
  });
});
