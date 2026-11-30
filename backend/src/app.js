const fs = require('fs');
const os = require('os');
const path = require('path');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const pinoHttp = require('pino-http');
const swaggerUi = require('swagger-ui-express');
const YAML = require('yaml');
const config = require('./config');
const logger = require('./logger');
const { pool } = require('./db');
const { register, metricsMiddleware } = require('./metrics');
const { notFound, errorHandler } = require('./errors');

const openapi = YAML.parse(fs.readFileSync(path.join(__dirname, '..', 'openapi.yaml'), 'utf8'));

function createApp() {
  const app = express();
  app.set('trust proxy', config.trustProxy); // so req.ip (used for rate limiting) is the real client

  app.use(helmet());
  app.use(cors({ origin: config.corsOrigin.split(',').map((s) => s.trim()), credentials: true }));
  app.use(pinoHttp({
    logger,
    autoLogging: { ignore: (req) => req.url === '/health' || req.url === '/metrics' },
  }));
  app.use(metricsMiddleware);
  app.use(express.json({ limit: '10kb' }));
  app.use(cookieParser());

  // Liveness: is the process up?  Readiness: can it reach the database?
  app.get('/health', (req, res) => res.json({ status: 'ok' }));
  app.get('/ready', async (req, res) => {
    try {
      await pool.query('SELECT 1');
      res.json({ status: 'ready' });
    } catch {
      res.status(503).json({ status: 'database unavailable' });
    }
  });
  app.get('/metrics', async (req, res) => {
    res.set('Content-Type', register.contentType);
    res.end(await register.metrics());
  });
  app.get('/api/info', (req, res) => {
    res.json({ version: config.version, environment: config.appEnv, pod: os.hostname() });
  });
  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openapi));

  const mount = (base, router) => app.use(base, (req, _res, next) => { req.metricsBase = base; next(); }, router);
  mount('/api/auth', require('./routes/auth'));
  mount('/api/menu', require('./routes/menu'));
  mount('/api/orders', require('./routes/orders'));
  mount('/api/admin', require('./routes/admin'));

  app.use(notFound);
  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
