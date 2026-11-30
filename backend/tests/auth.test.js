const { pool, resetDb, newAgent, registerStudent } = require('./helpers');

beforeEach(resetDb);
afterAll(() => pool.end());

describe('registration', () => {
  test('creates a student, never returns the password, and does NOT log the user in', async () => {
    const agent = newAgent();
    const res = await agent.post('/api/auth/register')
      .send({ name: 'Ayesha Khan', email: 'Ayesha@Example.com', password: 'Secret12345' });
    expect(res.status).toBe(201);
    expect(res.body.user).toEqual({ id: expect.any(Number), name: 'Ayesha Khan', email: 'ayesha@example.com', role: 'student' });
    expect(JSON.stringify(res.body)).not.toMatch(/password/i);
    expect(res.headers['set-cookie']).toBeUndefined(); // no session was created
    expect((await agent.get('/api/auth/me')).status).toBe(401);
  });

  test('rejects names with digits or symbols', async () => {
    for (const name of ['Ayesha123', 'Ali<script>', 'A1']) {
      const res = await newAgent().post('/api/auth/register').send({ name, email: 'n@test.local', password: 'Secret12345' });
      expect(res.status).toBe(400);
      expect(res.body.error.details.map((d) => d.field)).toContain('name');
    }
  });

  test('cannot register yourself as admin', async () => {
    const res = await newAgent().post('/api/auth/register')
      .send({ name: 'Sneaky', email: 's@test.local', password: 'Secret12345', role: 'admin' });
    expect(res.status).toBe(201);
    expect(res.body.user.role).toBe('student');
  });

  test('rejects weak passwords and bad emails with field details', async () => {
    const res = await newAgent().post('/api/auth/register').send({ name: 'A', email: 'nope', password: 'short' });
    expect(res.status).toBe(400);
    expect(res.body.error.details.map((d) => d.field)).toEqual(expect.arrayContaining(['name', 'email', 'password']));
  });

  test('rejects a duplicate email regardless of letter case', async () => {
    await registerStudent('dup@test.local');
    const res = await newAgent().post('/api/auth/register')
      .send({ name: 'Other', email: 'DUP@test.local', password: 'Secret12345' });
    expect(res.status).toBe(409);
  });
});

describe('login and logout', () => {
  test('logs in with correct credentials', async () => {
    await registerStudent('login@test.local');
    const res = await newAgent().post('/api/auth/login').send({ email: 'login@test.local', password: 'Student12345' });
    expect(res.status).toBe(200);
    expect(res.headers['set-cookie'][0]).toMatch(/token=/);
  });

  test('gives the same error for a wrong password and an unknown email', async () => {
    await registerStudent('who@test.local');
    const wrong = await newAgent().post('/api/auth/login').send({ email: 'who@test.local', password: 'WrongPass123' });
    const unknown = await newAgent().post('/api/auth/login').send({ email: 'nobody@test.local', password: 'WrongPass123' });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body.error.message).toBe(unknown.body.error.message);
  });

  test('/me needs a session, works while logged in and fails after logout', async () => {
    expect((await newAgent().get('/api/auth/me')).status).toBe(401);
    const agent = await registerStudent('me@test.local');
    const me = await agent.get('/api/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe('me@test.local');
    expect((await agent.post('/api/auth/logout')).status).toBe(200);
    expect((await agent.get('/api/auth/me')).status).toBe(401);
  });

  test('a tampered cookie is rejected', async () => {
    const res = await newAgent().get('/api/auth/me').set('Cookie', 'token=not.a.real.token');
    expect(res.status).toBe(401);
  });
});

describe('change password', () => {
  test('requires the current password, then the new one works and the old one does not', async () => {
    const agent = await registerStudent('pw@test.local');
    const bad = await agent.post('/api/auth/change-password').send({ currentPassword: 'Nope12345', newPassword: 'Brandnew123' });
    expect(bad.status).toBe(400);

    const ok = await agent.post('/api/auth/change-password').send({ currentPassword: 'Student12345', newPassword: 'Brandnew123' });
    expect(ok.status).toBe(200);
    expect((await newAgent().post('/api/auth/login').send({ email: 'pw@test.local', password: 'Student12345' })).status).toBe(401);
    expect((await newAgent().post('/api/auth/login').send({ email: 'pw@test.local', password: 'Brandnew123' })).status).toBe(200);
  });
});
