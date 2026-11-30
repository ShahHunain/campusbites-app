const jwt = require('jsonwebtoken');
const config = require('./config');
const { HttpError } = require('./errors');

const COOKIE = 'token';
const cookieOptions = () => ({
  httpOnly: true,
  sameSite: 'lax',
  secure: config.cookieSecure,
  path: '/',
});

function setSessionCookie(res, user) {
  const token = jwt.sign({ role: user.role, name: user.name }, config.jwtSecret, {
    subject: String(user.id),
    expiresIn: config.jwtExpiresIn,
  });
  res.cookie(COOKIE, token, { ...cookieOptions(), maxAge: 8 * 60 * 60 * 1000 });
}

function clearSessionCookie(res) {
  res.clearCookie(COOKIE, cookieOptions());
}

function readUser(req) {
  const token = req.cookies && req.cookies[COOKIE];
  if (!token) return null;
  try {
    const p = jwt.verify(token, config.jwtSecret);
    return { id: Number(p.sub), role: p.role, name: p.name };
  } catch {
    return null;
  }
}

function optionalAuth(req, res, next) {
  req.user = readUser(req);
  next();
}

function requireAuth(req, res, next) {
  req.user = readUser(req);
  if (!req.user) return next(new HttpError(401, 'Please log in to continue'));
  return next();
}

const requireRole = (role) => (req, res, next) => {
  if (!req.user) return next(new HttpError(401, 'Please log in to continue'));
  if (req.user.role !== role) return next(new HttpError(403, 'You do not have permission to do that'));
  return next();
};

module.exports = { setSessionCookie, clearSessionCookie, optionalAuth, requireAuth, requireRole };
