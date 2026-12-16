#!/usr/bin/env node
/**
 * Script kiem thu chiu tai WebSocket (Load Test & Network Benchmark) cho do an LTMMT.
 * Yeu cau: Node.js 22+ (hoac Node 20 co san global WebSocket). Khong can cai them thu vien ngoai.
 *
 * Cach chay:
 *   node scripts/ws_load_test.mjs --url=http://localhost:8088 --clients=30 --messages=3
 */

import crypto from 'node:crypto';

if (typeof WebSocket === 'undefined') {
  console.error('Lỗi: Cần Node.js 22+ (hoặc Node 20 với cờ --experimental-websocket) để dùng WebSocket tích hợp.');
  process.exit(1);
}

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, '').split('=');
    return [k, v ?? 'true'];
  })
);

const BASE_URL = (args.url || 'http://localhost:8088').replace(/\/+$/, '');
const CLIENT_COUNT = Math.max(1, Number(args.clients || 30));
const MESSAGES_PER_CLIENT = Math.max(1, Math.min(8, Number(args.messages || 3)));
const WS_BASE = BASE_URL.replace(/^http/i, (m) => (m.toLowerCase() === 'https' ? 'wss' : 'ws'));

async function apiPost(path, body, token = null) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE_URL}${path}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body)
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { message: text };
  }
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} ${path}: ${data?.message || text}`);
  }
  return data;
}

function openWs(token) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`${WS_BASE}/ws?token=${encodeURIComponent(token)}`);
    const timer = setTimeout(() => {
      try {
        ws.close();
      } catch {
        // ignore
      }
      reject(new Error('WebSocket connect timeout (8s)'));
    }, 8000);

    ws.addEventListener('open', () => {
      clearTimeout(timer);
      resolve(ws);
    });
    ws.addEventListener('error', (err) => {
      clearTimeout(timer);
      reject(new Error(err?.message || 'WebSocket connection error'));
    });
  });
}

function measurePingRtt(ws) {
  return new Promise((resolve, reject) => {
    const sentAtMs = Date.now();
    const timer = setTimeout(() => {
      ws.removeEventListener('message', onMsg);
      reject(new Error('PING timeout'));
    }, 5000);

    function onMsg(ev) {
      let p;
      try {
        p = JSON.parse(ev.data);
      } catch {
        return;
      }
      if (p.type === 'PONG' && p.payload?.sentAtMs === sentAtMs) {
        clearTimeout(timer);
        ws.removeEventListener('message', onMsg);
        resolve(Math.max(0, Date.now() - sentAtMs));
      }
    }

    ws.addEventListener('message', onMsg);
    ws.send(JSON.stringify({ type: 'PING', timestamp: new Date().toISOString(), payload: { sentAtMs } }));
  });
}

function sendAndAwaitAck(ws, sessionId, content, clientMsgId) {
  return new Promise((resolve) => {
    const started = Date.now();
    const timer = setTimeout(() => {
      ws.removeEventListener('message', onMsg);
      resolve({ ok: false, reason: 'TIMEOUT', latencyMs: Date.now() - started });
    }, 8000);

    function onMsg(ev) {
      let p;
      try {
        p = JSON.parse(ev.data);
      } catch {
        return;
      }
      if (p.type === 'MSG_ACK' && p.clientMsgId === clientMsgId) {
        clearTimeout(timer);
        ws.removeEventListener('message', onMsg);
        resolve({ ok: true, serverMsgId: p.serverMsgId, latencyMs: Date.now() - started });
      } else if (p.type === 'ERROR' && p.clientMsgId === clientMsgId) {
        clearTimeout(timer);
        ws.removeEventListener('message', onMsg);
        resolve({
          ok: false,
          code: p.payload?.code || 'ERROR',
          reason: p.payload?.message || 'ERROR',
          latencyMs: Date.now() - started
        });
      }
    }

    ws.addEventListener('message', onMsg);
    ws.send(
      JSON.stringify({
        type: 'CHAT_MSG',
        sessionId,
        clientMsgId,
        timestamp: new Date().toISOString(),
        payload: { content, msgType: 'TEXT' }
      })
    );
  });
}

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[idx];
}

async function main() {
  console.log(`\n=== Live Chat WebSocket Load Test ===`);
  console.log(`Target: ${BASE_URL} | Clients: ${CLIENT_COUNT} | Messages/client: ${MESSAGES_PER_CLIENT}\n`);

  // 1. Dang nhap tai khoan customer2 va tao 1 phien chat test rieng
  const auth = await apiPost('/api/auth/login', { username: 'customer2', password: '12345678@Khoa' });
  const token = auth.token;
  const session = await apiPost(
    '/api/sessions',
    { initialMessage: null, department: null, projectName: 'Load Test Benchmark' },
    token
  );
  const sessionId = session.id;
  console.log(`[1/5] Đã tạo phiên kiểm thử #${sessionId} (user: customer2)`);

  // 2. Mo N ket noi WebSocket dong thoi
  const connectStart = Date.now();
  const sockets = [];
  const connectResults = await Promise.allSettled(Array.from({ length: CLIENT_COUNT }, () => openWs(token)));
  for (const r of connectResults) {
    if (r.status === 'fulfilled') sockets.push(r.value);
  }
  const connectElapsedMs = Date.now() - connectStart;
  console.log(`[2/5] Mở thành công ${sockets.length}/${CLIENT_COUNT} kết nối WebSocket trong ${connectElapsedMs} ms`);

  if (sockets.length === 0) {
    throw new Error('Không mở được kết nối WebSocket nào.');
  }

  // 3. Do RTT (PING/PONG) dong loat tren tat ca socket
  const rttResults = await Promise.allSettled(sockets.map((ws) => measurePingRtt(ws)));
  const rtts = rttResults.filter((r) => r.status === 'fulfilled').map((r) => r.value).sort((a, b) => a - b);
  const avgRtt = rtts.length ? (rtts.reduce((s, v) => s + v, 0) / rtts.length).toFixed(1) : 'N/A';
  console.log(
    `[3/5] PING/PONG RTT (${rtts.length}/${sockets.length}): min=${rtts[0] ?? 0}ms, avg=${avgRtt}ms, p95=${percentile(rtts, 95)}ms, max=${rtts[rtts.length - 1] ?? 0}ms`
  );

  // 4. Gui tin nhan CHAT_MSG dong thoi + kiem chung Idempotency (gui trung clientMsgId)
  const sendStart = Date.now();
  const tasks = [];
  for (let i = 0; i < sockets.length; i++) {
    const ws = sockets[i];
    tasks.push(
      (async () => {
        const resList = [];
        for (let m = 0; m < MESSAGES_PER_CLIENT; m++) {
          const cid = `lt-${i}-${m}-${crypto.randomBytes(4).toString('hex')}`;
          resList.push(await sendAndAwaitAck(ws, sessionId, `Load test msg #${i}-${m}`, cid));
        }
        return resList;
      })()
    );
  }
  const allMsgResults = (await Promise.all(tasks)).flat();
  const sendElapsedSec = Math.max(0.001, (Date.now() - sendStart) / 1000);
  const acked = allMsgResults.filter((r) => r.ok);
  const msgLatencies = acked.map((r) => r.latencyMs).sort((a, b) => a - b);
  const throughput = (acked.length / sendElapsedSec).toFixed(1);

  // Kiem chung chong trung lap (Idempotency) bang 1 clientMsgId gui 2 lan
  const dedupCid = `dedup-${crypto.randomBytes(6).toString('hex')}`;
  const firstAck = await sendAndAwaitAck(sockets[0], sessionId, 'Idempotency check', dedupCid);
  const secondAck = await sendAndAwaitAck(sockets[0], sessionId, 'Idempotency check', dedupCid);
  const dedupPassed = firstAck.ok && secondAck.ok && firstAck.serverMsgId === secondAck.serverMsgId;

  console.log(
    `[4/5] CHAT_MSG ACK: ${acked.length}/${allMsgResults.length} | Throughput: ${throughput} msg/s | Idempotency: ${dedupPassed ? 'PASS (0 tin trùng)' : 'FAIL'}`
  );

  // 5. Kiem thu Rate Limiting (ban 12 tin lien tiep tren 1 socket rieng)
  const rlSocket = await openWs(token);
  const rlPromises = Array.from({ length: 12 }, (_, idx) =>
    sendAndAwaitAck(rlSocket, sessionId, `Flood test #${idx + 1}`, `rl-${idx}-${crypto.randomBytes(4).toString('hex')}`)
  );
  const rlResults = await Promise.all(rlPromises);
  const rlBlocked = rlResults.filter((r) => !r.ok && r.code === 'RATE_LIMITED').length;
  rlSocket.close();
  console.log(`[5/5] Rate Limiting (12 tin liên tiếp / 1 socket): Bị chặn ${rlBlocked} gói vượt ngưỡng (>10 tin / 5s)`);

  // Dong phien test & giai phong toan bo socket
  for (const ws of sockets) {
    try {
      ws.close();
    } catch {
      // ignore
    }
  }
  await apiPost(`/api/sessions/${sessionId}/close`, {}, token).catch(() => {});

  console.log('\n=== Bảng kết quả thực nghiệm (Markdown copy vào báo cáo) ===');
  console.log('| Chỉ số đo lường | Kết quả thực tế |');
  console.log('| :--- | :--- |');
  console.log(`| Số kết nối WebSocket đồng thời | ${sockets.length} / ${CLIENT_COUNT} (thời gian mở: ${connectElapsedMs} ms) |`);
  console.log(`| Độ trễ PING/PONG (RTT) | min ${rtts[0] ?? 0} ms · avg ${avgRtt} ms · p95 ${percentile(rtts, 95)} ms · max ${rtts[rtts.length - 1] ?? 0} ms |`);
  console.log(`| Tỉ lệ tin nhắn nhận MSG_ACK | ${acked.length} / ${allMsgResults.length} (${((acked.length / allMsgResults.length) * 100).toFixed(1)}%) |`);
  console.log(`| Độ trễ xử lý & lưu DB (MSG_ACK p95) | ${percentile(msgLatencies, 95)} ms |`);
  console.log(`| Thông lượng (Throughput) | ${throughput} tin nhắn / giây |`);
  console.log(`| Chống trùng tin nhắn (Idempotency) | ${dedupPassed ? 'Đạt (trả cùng serverMsgId, 0 bản ghi trùng)' : 'Chưa đạt'} |`);
  console.log(`| Bảo vệ chống Flood (Rate Limiting) | Chặn thành công ${rlBlocked}/12 gói vượt ngưỡng 10 tin/5s |`);
  console.log('');
}

main().catch((err) => {
  console.error('\nLoad Test thất bại:', err.message);
  process.exit(1);
});
