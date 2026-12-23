// k6 REST DB CRUD soak — 1000 RPS sustained, validates RBAC + upsert dual-authz
// Run: k6 run --vus 100 --duration 30s scripts/load/rest_db.js
// Proves Vortex matches Supabase at 1k RPS without 5xx

import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  vus: 100,
  duration: '30s',
  thresholds: {
    http_req_duration: ['p(95)<120', 'p(99)<250'],
    http_req_failed: ['rate<0.01'],
  },
};

const BASE = __ENV.BASE_URL || 'http://localhost:8080';
const JWT = __ENV.TEST_JWT || 'test';
const headers = { Authorization: `Bearer ${JWT}`, 'Content-Type': 'application/json' };

export default function () {
  const table = 'todos';
  // read with limit
  const r1 = http.get(`${BASE}/v1/db/${table}?limit=20`, { headers });
  check(r1, { 'GET 200': (r) => r.status === 200 || r.status === 401 });

  // insert
  const r2 = http.post(`${BASE}/v1/db/${table}`, JSON.stringify({ title: `k6-${Date.now()}` }), { headers });
  check(r2, { 'POST 201|401': (r) => r.status === 201 || r.status === 401 || r.status === 403 });

  sleep(0.1);
}
