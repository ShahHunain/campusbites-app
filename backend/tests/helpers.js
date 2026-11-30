const request = require('supertest');
const { createApp } = require('../src/app');
const { pool } = require('../src/db');

const app = createApp();

async function resetDb() {
  await pool.query('TRUNCATE order_items, orders, menu_items, users RESTART IDENTITY CASCADE');
}

const newAgent = () => request.agent(app);

async function registerStudent(email = 'student@test.local', name = 'Test Student') {
  const agent = newAgent();
  const res = await agent.post('/api/auth/register').send({ name, email, password: 'Student12345' });
  if (res.status !== 201) throw new Error(`register failed: ${res.status} ${JSON.stringify(res.body)}`);
  // Registering does not log in, so sign in as a separate step
  const login = await agent.post('/api/auth/login').send({ email, password: 'Student12345' });
  if (login.status !== 200) throw new Error(`login failed: ${login.status}`);
  return agent;
}

async function loginAdmin() {
  const agent = newAgent();
  await agent.post('/api/auth/register').send({ name: 'Test Admin', email: 'admin@test.local', password: 'Admin12345' });
  await pool.query("UPDATE users SET role = 'admin' WHERE email = 'admin@test.local'");
  // Log in again so the session carries the admin role
  const res = await agent.post('/api/auth/login').send({ email: 'admin@test.local', password: 'Admin12345' });
  if (res.body.user.role !== 'admin') throw new Error('admin setup failed');
  return agent;
}

async function addMenuItem(overrides = {}) {
  const item = { name: 'Test Burger', description: 'Tasty', category: 'Mains', price: 400, available: true, ...overrides };
  const { rows } = await pool.query(
    'INSERT INTO menu_items (name, description, category, price, available) VALUES ($1,$2,$3,$4,$5) RETURNING *',
    [item.name, item.description, item.category, item.price, item.available]
  );
  return rows[0];
}

module.exports = { app, pool, request, resetDb, newAgent, registerStudent, loginAdmin, addMenuItem };
