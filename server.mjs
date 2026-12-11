/**
 * FiberStream Pay — Local HTTP-402 & Nervos Fiber Network Gateway Server
 * Zero external dependencies — Node.js 20+ built-in `node:http` & `fetch`.
 * Default port: 4750 (override via PORT env var)
 * Optional live Fiber Node (`fnn`): FIBER_RPC_URL=http://127.0.0.1:8227
 */

import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { DEFAULT_CKB_RPC_URL, fetchLiveCkbTelemetry } from './src/ckb-rpc.mjs';
import { FiberEngine } from './src/fiber-engine.mjs';
import { FiberPaywall } from './src/paywall.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DOCS_DIR = path.join(__dirname, 'docs');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.md': 'text/markdown; charset=utf-8',
};

function sendJson(res, status, data, extraHeaders = {}) {
  const body = JSON.stringify(data, (_, v) => (typeof v === 'bigint' ? v.toString() : v));
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  res.end(body);
}

async function readJsonBody(req, maxBytes = 256 * 1024) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > maxBytes) throw new Error('Request payload too large');
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  return JSON.parse(raw);
}

export function createFiberPayflowServer({
  ckbRpcUrl = process.env.CKB_RPC_URL || DEFAULT_CKB_RPC_URL,
  fiberRpcUrl = process.env.FIBER_RPC_URL || null,
  hostedLspUrl = process.env.FIBER_HOSTED_LSP_URL || null,
} = {}) {
  const engine = new FiberEngine({ fiberRpcUrl, hostedLspUrl, currency: 'Fibt' });
  const paywall = new FiberPaywall(engine);

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', 'http://127.0.0.1');
      const pathname = decodeURIComponent(url.pathname);

      // --- API Routes ---
      if (pathname === '/api/health' && req.method === 'GET') {
        return sendJson(res, 200, {
          ok: true,
          service: 'FiberStream Pay',
          version: '1.1.0',
          fiberVersionTarget: 'v0.11.0-rc2',
          fiberMode: engine.getMode(),
          fiberRpcUrl: engine.fiberRpcUrl,
          hostedLspUrl: engine.hostedLspUrl,
          supportedAssets: ['USDI', 'SUSD', 'cWBTC', 'CKB'],
          ckbRpcUrl,
          verificationsCount: paywall.verificationsCount,
        });
      }

      if (pathname === '/api/ckb/tip' && req.method === 'GET') {
        try {
          const telemetry = await fetchLiveCkbTelemetry(ckbRpcUrl);
          return sendJson(res, 200, telemetry);
        } catch (err) {
          return sendJson(res, 502, {
            live: false,
            rpcUrl: ckbRpcUrl,
            error: err.message,
          });
        }
      }

      if (pathname === '/api/state' && req.method === 'GET') {
        const snap = engine.getSnapshot();
        snap.summary.verificationsCount = paywall.verificationsCount;
        return sendJson(res, 200, snap);
      }

      if (pathname === '/api/mode' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const nextUrl = body.fiberRpcUrl ? String(body.fiberRpcUrl).trim() : null;
        const nextLsp = body.hostedLspUrl !== undefined
          ? (body.hostedLspUrl ? String(body.hostedLspUrl).trim() : null)
          : undefined;
        if (nextUrl && !/^https?:\/\/.+/.test(nextUrl)) {
          return sendJson(res, 400, { error: 'fiberRpcUrl must start with http:// or https://' });
        }
        if (nextLsp && !/^https?:\/\/.+/.test(nextLsp)) {
          return sendJson(res, 400, { error: 'hostedLspUrl must start with http:// or https://' });
        }
        engine.setRemoteRpc(nextUrl, nextLsp);
        return sendJson(res, 200, {
          ok: true,
          mode: engine.getMode(),
          fiberRpcUrl: engine.fiberRpcUrl,
          hostedLspUrl: engine.hostedLspUrl,
        });
      }

      if (pathname === '/api/probe' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const targetUrl = String(body.url || '').trim();
        const method = String(body.method || 'node_info').trim() || 'node_info';
        if (!/^https?:\/\/.+/.test(targetUrl)) {
          return sendJson(res, 400, { reachable: false, error: 'Probe URL must start with http:// or https://' });
        }
        const probe = await engine.probeJsonRpc(targetUrl, method);
        return sendJson(res, 200, probe);
      }

      if (pathname === '/api/reset' && req.method === 'POST') {
        engine.reset();
        paywall.reset();
        return sendJson(res, 200, { ok: true, state: engine.getSnapshot() });
      }

      if (pathname === '/api/fiber/rpc' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const id = body.id ?? 1;
        if (!body.method || typeof body.method !== 'string') {
          return sendJson(res, 400, {
            jsonrpc: '2.0',
            id,
            error: { code: -32600, message: 'Missing JSON-RPC method' },
          });
        }
        try {
          const result = await engine.rpc(body.method, body.params ?? []);
          return sendJson(res, 200, { jsonrpc: '2.0', id, result });
        } catch (err) {
          return sendJson(res, 200, {
            jsonrpc: '2.0',
            id,
            error: { code: -32000, message: err.message },
          });
        }
      }

      if ((pathname === '/api/meter/prompt' || pathname === '/api/meter/stream-tick') && req.method === 'POST') {
        const body = await readJsonBody(req);
        const kind = pathname.endsWith('stream-tick') ? 'stream_tick' : 'prompt';
        const outcome = await paywall.handleMeteredRequest({
          kind,
          asset: body.asset || 'USDI',
          model: body.model || 'ckb-auditor',
          prompt: body.prompt || '',
          tickIndex: body.tickIndex ?? 0,
          authHeader: req.headers['authorization'] || null,
        });
        return sendJson(res, outcome.status, outcome.body, outcome.headers);
      }

      // --- Static Assets (`docs/`) ---
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        return sendJson(res, 405, { error: 'Method Not Allowed' });
      }

      if (pathname === '/favicon.ico') {
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="#090D12"/><path d="M18 4L8 18h7l-1 10 10-14h-7l1-10z" fill="#00D395"/></svg>`;
        res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'public, max-age=86400' });
        return res.end(svg);
      }

      const relPath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
      const resolved = path.resolve(DOCS_DIR, relPath);
      if (!resolved.startsWith(DOCS_DIR)) {
        return sendJson(res, 403, { error: 'Forbidden' });
      }

      let fileBuf;
      try {
        fileBuf = await fs.readFile(resolved);
      } catch {
        return sendJson(res, 404, { error: `Not Found: ${pathname}` });
      }

      const ext = path.extname(resolved).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        'Cache-Control': 'no-cache',
      });
      if (req.method === 'HEAD') return res.end();
      return res.end(fileBuf);
    } catch (err) {
      return sendJson(res, 500, { error: err.message || 'Internal Server Error' });
    }
  });

  return { server, engine, paywall };
}

// Start server directly when run as entrypoint
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const PORT = Number(process.env.PORT || 4750);
  const { server, engine } = createFiberPayflowServer();
  server.listen(PORT, '127.0.0.1', () => {
    console.log(`[FiberStream Pay] Listening on http://127.0.0.1:${PORT}`);
    console.log(`[FiberStream Pay] Mode: ${engine.getMode()} | CKB Pudge RPC: ${process.env.CKB_RPC_URL || DEFAULT_CKB_RPC_URL}`);
  });
}
