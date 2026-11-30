const express = require('express');
const bcrypt = require('bcryptjs');
const rateLimit = require('express-rate-limit');
const { z } = require('zod');
const config = require('../config');
const { pool } = require('../db');
const { HttpError, asyncHandler } = require('../errors');
const validate = require('../validate');
const { requireAuth, setSessionCookie, clearSessionCookie } = require('../auth');
const { loginFailures } = require('../metrics');

const router = express.Router();

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: () => !config.rateLimitEnabled,
  message: { error: { message: 'Too many attempts, please try again later' } },
});

const email = z.string().trim().toLowerCase().email('Enter a valid email').max(120);
const newPassword = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(72, 'Password must be at most 72 characters')
  .regex(/[A-Za-z]/, 'Password must contain a letter')
  .regex(/[0-9]/, 'Password must contain a number');

const registerSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Name is too short')
    .max(80)
    .regex(/^[A-Za-z]+(?: [A-Za-z]+)*$/, 'Name can only contain letters and spaces'),
  email,
  password: newPassword,
});
const loginSchema = z.object({ email, password: z.string().min(1).max(72) });
const changePasswordSchema = z.object({ currentPassword: z.string().min(1).max(72), newPassword });

const toUser = (r) => ({ id: r.id, name: r.name, email: r.email, role: r.role });
// Used to keep response time similar whether or not the email exists
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', config.bcryptRounds);

router.post('/register', limiter, validate(registerSchema), asyncHandler(async (req, res) => {
  const { name, email: mail, password } = req.valid.body;
  const hash = await bcrypt.hash(password, config.bcryptRounds);
  try {
    // Role is never taken from the request: new accounts are always students
    const { rows } = await pool.query(
      'INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3) RETURNING id, name, email, role',
      [name, mail, hash]
    );
    // Creating an account does not log the user in: they sign in as a separate step
    res.status(201).json({ user: toUser(rows[0]) });
  } catch (err) {
    if (err.code === '23505') throw new HttpError(409, 'An account with this email already exists');
    throw err;
  }
}));

router.post('/login', limiter, validate(loginSchema), asyncHandler(async (req, res) => {
  const { email: mail, password } = req.valid.body;
  const { rows } = await pool.query(
    'SELECT id, name, email, role, password_hash FROM users WHERE lower(email) = $1',
    [mail]
  );
  const user = rows[0];
  const ok = await bcrypt.compare(password, user ? user.password_hash : DUMMY_HASH);
  if (!user || !ok) {
    loginFailures.inc();
    throw new HttpError(401, 'Invalid email or password');
  }
  setSessionCookie(res, user);
  res.json({ user: toUser(user) });
}));

router.post('/logout', (req, res) => {
  clearSessionCookie(res);
  res.json({ message: 'Logged out' });
});

router.get('/me', requireAuth, asyncHandler(async (req, res) => {
  const { rows } = await pool.query('SELECT id, name, email, role FROM users WHERE id = $1', [req.user.id]);
  if (!rows[0]) throw new HttpError(401, 'Account no longer exists');
  res.json({ user: toUser(rows[0]) });
}));

router.post('/change-password', requireAuth, validate(changePasswordSchema), asyncHandler(async (req, res) => {
  const { currentPassword, newPassword: next } = req.valid.body;
  const { rows } = await pool.query('SELECT password_hash FROM users WHERE id = $1', [req.user.id]);
  if (!rows[0] || !(await bcrypt.compare(currentPassword, rows[0].password_hash))) {
    throw new HttpError(400, 'Current password is incorrect');
  }
  const hash = await bcrypt.hash(next, config.bcryptRounds);
  await pool.query('UPDATE users SET password_hash = $1 WHERE id = $2', [hash, req.user.id]);
  res.json({ message: 'Password updated' });
}));

module.exports = router;
