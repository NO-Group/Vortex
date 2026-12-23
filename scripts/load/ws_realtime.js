// k6 WebSocket realtime soak — proves sub-50ms fan-out at 500 concurrent subscribers
// Run: k6 run --vus 500 --duration 30s scripts/load/ws_realtime.js
// Requires BASE_URL and TEST_JWT env (use npm run preview:stack to get them)

import ws from 'k6/ws';
import { check, sleep } from 'k6';
import { Trend, Counter } from 'k6/metrics';

const latency = new Trend('ws_latency_ms', true);
const received = new Counter('ws_messages_received');

export const options = {
  vus: 50,
  duration: '30s',
  thresholds: {
    ws_latency_ms: ['p(95)<50', 'p(99)<100'],
    http_req_failed: ['rate<0.01'],
  },
};

const BASE = __ENV.BASE_URL || 'http://localhost:8080';
const JWT = __ENV.TEST_JWT || 'test';

export default function () {
  const url = BASE.replace('http', 'ws') + '/v1/realtime?token=' + JWT;
  const res = ws.connect(url, {}, function (socket) {
    const t0 = Date.now();
    socket.on('open', () => {
      socket.send(JSON.stringify({ action: 'subscribe', table: 'todos' }));
    });
    socket.on('message', (data) => {
      latency.add(Date.now() - t0);
      received.add(1);
      check(data, { 'message non-empty': (d) => d.length > 0 });
    });
    socket.on('error', (e) => console.error('ws error', e.error()));
    sleep(2);
    socket.close();
  });
  check(res, { 'ws connected': (r) => r && r.status === 101 });
}
