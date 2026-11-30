const config = require('./config');
const logger = require('./logger');
const { pool } = require('./db');
const { createApp } = require('./app');

const server = createApp().listen(config.port, () => {
  logger.info({ port: config.port, env: config.appEnv, version: config.version }, 'CampusBites API started');
});

// Graceful shutdown so rolling updates in Kubernetes do not drop in-flight requests
function shutdown(signal) {
  logger.info({ signal }, 'shutting down');
  server.close(async () => {
    await pool.end();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
