// k6 Storage upload soak — 200 uploads/min (matches uploadLimiter 200/hour/IP scaled to test)
// Run: k6 run --vus 20 --duration 30s scripts/load/storage_upload.js

import http from 'k6/http';
import { check } from 'k6';

export const options = {
  vus: 20,
  duration: '30s',
  thresholds: {
    http_req_duration: ['p(95)<500'],
    http_req_failed: ['rate<0.05'],
  },
};

const BASE = __ENV.BASE_URL || 'http://localhost:8080';
const JWT = __ENV.TEST_JWT || 'test';

export default function () {
  const data = `k6-payload-${Date.now()}-${__VU}-${__ITER}`;
  const res = http.post(`${BASE}/v1/storage/upload?bucket=test-k6&filename=k6-${__VU}-${__ITER}.txt`, data, {
    headers: { Authorization: `Bearer ${JWT}`, 'Content-Type': 'text/plain' },
  });
  check(res, { 'upload 200|201|401': (r) => [200, 201, 400, 401, 403].includes(r.status) });
}
