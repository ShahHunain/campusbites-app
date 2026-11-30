// Idempotent seed: safe to run on every deploy. Uses its own connection (no app config needed).
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
const menu = require('../data/menu.json');

const databaseUrl = process.env.DATABASE_URL || 'postgres://campusbites:campusbites@localhost:5432/campusbites';
const adminEmail = (process.env.SEED_ADMIN_EMAIL || 'admin@campusbites.local').toLowerCase();
const adminPassword = process.env.SEED_ADMIN_PASSWORD || 'Admin@12345'; // demo default: override outside local use
const demoUsers = process.env.SEED_DEMO_USERS !== 'false';

async function upsertUser(pool, { name, email, password, role }) {
  const hash = await bcrypt.hash(password, 10);
  await pool.query(
    `INSERT INTO users (name, email, password_hash, role) VALUES ($1, $2, $3, $4)
     ON CONFLICT (lower(email)) DO NOTHING`,
    [name, email, hash, role]
  );
}

async function main() {
  const pool = new Pool({ connectionString: databaseUrl });
  try {
    await upsertUser(pool, { name: 'Canteen Admin', email: adminEmail, password: adminPassword, role: 'admin' });
    if (demoUsers) {
      await upsertUser(pool, { name: 'Demo Student', email: 'student@campusbites.local', password: 'Student@12345', role: 'student' });
    }
    const { rows } = await pool.query('SELECT COUNT(*)::int AS n FROM menu_items');
    if (rows[0].n === 0) {
      for (const i of menu.items) {
        await pool.query(
          'INSERT INTO menu_items (name, description, category, price) VALUES ($1, $2, $3, $4)',
          [i.name, i.description, i.category, i.price]
        );
      }
      console.log(`Seeded ${menu.items.length} menu items`);
    }
    console.log('Seed complete');
  } finally {
    await pool.end();
  }
}

main().catch((err) => { console.error(err); process.exit(1); });
