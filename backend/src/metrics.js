const client = require('prom-client');

const register = new client.Registry();
client.collectDefaultMetrics({ register });

const httpDuration = new client.Histogram({
  name: 'http_request_duration_seconds',
  help: 'HTTP request duration in seconds',
  labelNames: ['method', 'route', 'status_code'],
  buckets: [0.01, 0.05, 0.1, 0.25, 0.5, 1, 2, 5],
  registers: [register],
});
const ordersPlaced = new client.Counter({
  name: 'orders_placed_total',
  help: 'Total orders placed',
  registers: [register],
});
const loginFailures = new client.Counter({
  name: 'login_failures_total',
  help: 'Total failed login attempts',
  registers: [register],
});

function metricsMiddleware(req, res, next) {
  const end = httpDuration.startTimer();
  res.on('finish', () => {
    // Use the route pattern (not the raw URL) so label values stay low-cardinality.
    // req.metricsBase is set when a router is mounted: req.baseUrl is already reset by the time
    // an error response finishes, which would mislabel exactly the 4xx/5xx requests we alert on.
    const route = req.route ? `${req.metricsBase || ''}${req.route.path}`.replace(/(.)\/$/, '$1') : 'unmatched';
    end({ method: req.method, route, status_code: res.statusCode });
  });
  next();
}

module.exports = { register, ordersPlaced, loginFailures, metricsMiddleware };
