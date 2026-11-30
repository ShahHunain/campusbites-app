const { pool, resetDb, newAgent, registerStudent, addMenuItem } = require('./helpers');

beforeEach(resetDb);
afterAll(() => pool.end());

describe('platform endpoints', () => {
  test('/health and /ready respond', async () => {
    expect((await newAgent().get('/health')).body).toEqual({ status: 'ok' });
    expect((await newAgent().get('/ready')).body).toEqual({ status: 'ready' });
  });

  test('/api/info reports version, environment and pod', async () => {
    const res = await newAgent().get('/api/info');
    expect(res.body).toEqual({ version: expect.any(String), environment: expect.any(String), pod: expect.any(String) });
  });

  test('/metrics exposes request, order and login metrics', async () => {
    const item = await addMenuItem();
    const student = await registerStudent();
    await student.post('/api/orders').send({ items: [{ menuItemId: item.id, quantity: 1 }] });
    await newAgent().post('/api/auth/login').send({ email: 'nobody@test.local', password: 'WrongPass123' });
    const res = await newAgent().get('/metrics');
    expect(res.status).toBe(200);
    expect(res.text).toMatch(/http_request_duration_seconds_count\{method="POST",route="\/api\/orders",status_code="201"\}/);
    // Failed requests must carry the full route too, because alerts depend on them
    expect(res.text).toMatch(/http_request_duration_seconds_count\{method="POST",route="\/api\/auth\/login",status_code="401"\}/);
    expect(res.text).toMatch(/orders_placed_total [1-9]/);
    expect(res.text).toMatch(/login_failures_total [1-9]/);
  });

  test('API documentation page is served', async () => {
    const res = await newAgent().get('/api/docs/');
    expect(res.status).toBe(200);
    expect(res.text).toContain('swagger');
  });

  test('sets security headers and hides the framework', async () => {
    const res = await newAgent().get('/health');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  test('unknown routes and malformed JSON return clean JSON errors', async () => {
    const missing = await newAgent().get('/api/nothing-here');
    expect(missing.status).toBe(404);
    expect(missing.body.error.message).toBeDefined();
    const bad = await newAgent().post('/api/auth/login').set('Content-Type', 'application/json').send('{ not json');
    expect(bad.status).toBe(400);
    expect(bad.body.error.message).toMatch(/invalid json/i);
  });
});
