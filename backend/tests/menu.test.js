const { pool, resetDb, newAgent, registerStudent, loginAdmin, addMenuItem } = require('./helpers');

beforeEach(resetDb);
afterAll(() => pool.end());

describe('public menu', () => {
  test('lists only available items', async () => {
    await addMenuItem({ name: 'Visible' });
    await addMenuItem({ name: 'Hidden', available: false });
    const res = await newAgent().get('/api/menu');
    expect(res.status).toBe(200);
    expect(res.body.data.map((i) => i.name)).toEqual(['Visible']);
  });

  test('filters by category and searches by text', async () => {
    await addMenuItem({ name: 'Chicken Biryani', category: 'Mains' });
    await addMenuItem({ name: 'Chai', category: 'Drinks', description: 'Hot tea' });
    const cat = await newAgent().get('/api/menu?category=Drinks');
    expect(cat.body.data.map((i) => i.name)).toEqual(['Chai']);
    const q = await newAgent().get('/api/menu?q=biryani');
    expect(q.body.data.map((i) => i.name)).toEqual(['Chicken Biryani']);
  });

  test('search treats % and _ as plain text, not wildcards', async () => {
    await addMenuItem({ name: 'Plain Item' });
    const res = await newAgent().get('/api/menu?q=%25');
    expect(res.body.data).toEqual([]);
  });
});

describe('admin menu management', () => {
  const payload = { name: 'Zinger', description: 'Crispy', category: 'Mains', price: 420 };

  test('anonymous users get 401 and students get 403', async () => {
    expect((await newAgent().post('/api/menu').send(payload)).status).toBe(401);
    const student = await registerStudent();
    expect((await student.post('/api/menu').send(payload)).status).toBe(403);
  });

  test('admin can create an item, and bad data is rejected', async () => {
    const admin = await loginAdmin();
    const ok = await admin.post('/api/menu').send(payload);
    expect(ok.status).toBe(201);
    expect(ok.body.data).toMatchObject({ name: 'Zinger', price: 420, available: true });
    const bad = await admin.post('/api/menu').send({ ...payload, price: -5 });
    expect(bad.status).toBe(400);
    const bad2 = await admin.post('/api/menu').send({ ...payload, price: '12' });
    expect(bad2.status).toBe(400);
  });

  test('admin can edit and disable an item; students no longer see it', async () => {
    const admin = await loginAdmin();
    const item = await addMenuItem({ name: 'Old name', price: 100 });
    const upd = await admin.put(`/api/menu/${item.id}`).send({ ...payload, price: 450, available: false });
    expect(upd.status).toBe(200);
    expect(upd.body.data).toMatchObject({ name: 'Zinger', price: 450, available: false });

    expect((await newAgent().get('/api/menu')).body.data).toEqual([]);
    const all = await admin.get('/api/menu?includeUnavailable=true');
    expect(all.body.data).toHaveLength(1);
  });

  test('updating a missing item returns 404', async () => {
    const admin = await loginAdmin();
    expect((await admin.put('/api/menu/9999').send(payload)).status).toBe(404);
  });

  test('includeUnavailable is admin-only', async () => {
    const student = await registerStudent();
    expect((await student.get('/api/menu?includeUnavailable=true')).status).toBe(403);
    expect((await newAgent().get('/api/menu?includeUnavailable=true')).status).toBe(403);
  });
});
