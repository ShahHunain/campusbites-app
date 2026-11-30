const env = process.env;
const isProd = env.NODE_ENV === 'production';

const config = {
  nodeEnv: env.NODE_ENV || 'development',
  appEnv: env.APP_ENV || 'local',
  version: env.APP_VERSION || 'dev',
  port: Number(env.PORT) || 4000,
  databaseUrl: env.DATABASE_URL || 'postgres://campusbites:campusbites@localhost:5432/campusbites',
  jwtSecret: env.JWT_SECRET || (isProd ? '' : 'dev-only-secret-change-me'),
  jwtExpiresIn: env.JWT_EXPIRES_IN || '8h',
  // How many proxies sit in front of the app (Docker Compose: nginx = 1; Kubernetes: ingress + nginx = 2)
  trustProxy: Number(env.TRUST_PROXY ?? 1),
  corsOrigin: env.CORS_ORIGIN || 'http://localhost:5173',
  cookieSecure: env.COOKIE_SECURE === 'true',
  rateLimitEnabled: env.RATE_LIMIT_ENABLED !== 'false',
  bcryptRounds: Number(env.BCRYPT_ROUNDS) || 10,
  logLevel: env.LOG_LEVEL || 'info',
};

// Fail fast: never run in production with a missing or weak signing secret
if (config.jwtSecret.length < 16) {
  throw new Error('JWT_SECRET must be set and at least 16 characters long');
}

module.exports = config;
