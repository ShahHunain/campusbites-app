// Load test for the autoscaling (HPA) demo and for watching the Grafana dashboards move.
// Read-only: it browses the menu and the API info, it never logs in or places orders.
//
//   k6 run -e BASE_URL=http://app.13.239.160.62.sslip.io loadtest/k6-load.js
//   k6 run -e BASE_URL=http://dev.13.239.160.62.sslip.io -e HOLD=1m -e USERS=10 loadtest/k6-load.js
//
// Inside the cluster (on the server), through the ingress controller:
//   kubectl run k6 --rm -i --restart=Never --image=grafana/k6:1.8.3 -- run \
//     -e BASE_URL=http://traefik.kube-system.svc -e HOST_HEADER=app.13.239.160.62.sslip.io - < loadtest/k6-load.js
import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE = (__ENV.BASE_URL || 'http://localhost:8080').replace(/\/$/, '');
const USERS = Number(__ENV.USERS || 40);
const HOLD = __ENV.HOLD || '4m';
const params = __ENV.HOST_HEADER ? { headers: { Host: __ENV.HOST_HEADER } } : {};

export const options = {
  stages: [
    { duration: '30s', target: Math.ceil(USERS / 2) }, // warm up
    { duration: HOLD, target: USERS },                  // steady load: the HPA should add backend pods
    { duration: '30s', target: 0 },                     // cool down
  ],
  thresholds: {
    http_req_failed: ['rate<0.02'],    // fewer than 2% errors
    http_req_duration: ['p(95)<1500'], // 95% of requests faster than 1.5 s
  },
};

export default function () {
  const menu = http.get(`${BASE}/api/menu`, params);
  check(menu, {
    'menu answers 200': (r) => r.status === 200,
    'menu has items': (r) => r.status === 200 && r.json('data').length > 0,
  });
  const info = http.get(`${BASE}/api/info`, params);
  check(info, { 'info answers 200': (r) => r.status === 200 });
  sleep(0.3);
}
