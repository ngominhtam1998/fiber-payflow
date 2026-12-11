/**
 * FiberStream Pay — Interactive Frontend Controller
 * Dual Runtime:
 *   - Local Server Mode (`server.mjs` on :4750): Real wire-level HTTP 402 + JSON-RPC over localhost
 *   - Static GitHub Pages Mode: Direct LIVE CKB Pudge RPC (CORS) + Isomorphic FiberEngine/Paywall in-browser
 */

import {
  fetchLiveCkbTelemetry,
  formatAssetAmount,
  SHANNONS_PER_CKB,
  USDI_UNIT,
  SUSD_UNIT,
  CWBTC_UNIT,
} from './lib/ckb-rpc.mjs';
import {
  FiberEngine,
  PNODE_PUBKEYS,
  USDI_UDT_TYPE_SCRIPT,
  FIBER_V011_PRESETS,
  getUdtTypeScriptForAsset,
} from './lib/fiber-engine.mjs';
import { FiberPaywall, AI_MODELS, PRICING } from './lib/paywall.mjs';

const ASSET_META = {
  USDI: {
    label: 'USDI (RGB++ xUDT)',
    badgeClass: 'badge-usdi',
    unit: USDI_UNIT,
    topoDesc: 'RGB++ xUDT Stablecoin',
    noteHtml: '<span><strong>Active Rail: USDI</strong> (RGB++ xUDT stablecoin · 6 decimals · 0.0020 USDI / prompt)</span><span class="mono" style="color:var(--emerald)">fibt1... TLV udt_script</span>',
  },
  SUSD: {
    label: 'SUSD (Sapa USD · Pudge)',
    badgeClass: 'badge-susd',
    unit: SUSD_UNIT,
    topoDesc: 'Sapa USD Testnet Stablecoin',
    noteHtml: '<span><strong>Active Rail: SUSD</strong> (Sapa USD Pudge stablecoin · 500 SUSD faucet + 500 SUSD inbound channel)</span><a href="https://susd.truthixify.dev/" target="_blank" rel="noopener" class="mono">susd.truthixify.dev ↗</a>',
  },
  cWBTC: {
    label: 'cWBTC (Wrapped BTC)',
    badgeClass: 'badge-cwbtc',
    unit: CWBTC_UNIT,
    topoDesc: 'Dec 9 Fiber Tutorial cWBTC',
    noteHtml: '<span><strong>Active Rail: cWBTC</strong> (Dec 9 Fiber tutorial wrapped BTC rail · 8 decimals · 20 sats / prompt)</span><span class="mono" style="color:var(--amber)">CCH 1:1 satoshi parity</span>',
  },
  CKB: {
    label: 'CKB (Native Shannons)',
    badgeClass: 'badge-ckb',
    unit: SHANNONS_PER_CKB,
    topoDesc: 'Native Shannons',
    noteHtml: '<span><strong>Active Rail: CKB</strong> (Native Nervos CKB Shannons · 8 decimals · 0.5000 CKB / prompt)</span><span class="mono" style="color:var(--cyan)">No UDT script overhead</span>',
  },
};

// --- Runtime Transport Layer (Auto-detects Server vs Static GitHub Pages) ---
let runtimeMode = 'detecting'; // 'server' | 'browser-static'
const localEngine = new FiberEngine({ currency: 'Fibt' });
const localPaywall = new FiberPaywall(localEngine);

async function detectRuntime() {
  const host = globalThis.location?.hostname || '';
  const isLocalHost = host === '127.0.0.1' || host === 'localhost' || host === '[::1]';
  const forceApi = new URLSearchParams(globalThis.location?.search || '').get('api') === '1';
  if (!isLocalHost && !forceApi) {
    runtimeMode = 'browser-static';
    return;
  }
  try {
    const res = await fetch('./api/health', { cache: 'no-store' });
    if (res.ok) {
      const ct = res.headers.get('content-type') || '';
      if (ct.includes('application/json')) {
        const data = await res.json();
        if (data && data.ok) {
          runtimeMode = 'server';
          return;
        }
      }
    }
  } catch {
    // Fallback to static browser runtime cleanly
  }
  runtimeMode = 'browser-static';
}

async function apiCkbTip() {
  if (runtimeMode === 'server') {
    const res = await fetch('./api/ckb/tip', { cache: 'no-store' });
    if (res.ok) return res.json();
  }
  return fetchLiveCkbTelemetry();
}

async function apiState() {
  if (runtimeMode === 'server') {
    const res = await fetch('./api/state', { cache: 'no-store' });
    return res.json();
  }
  const snap = localEngine.getSnapshot();
  snap.summary.verificationsCount = localPaywall.verificationsCount;
  return snap;
}

async function apiFiberRpc(method, params = []) {
  if (runtimeMode === 'server') {
    const res = await fetch('./api/fiber/rpc', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: Date.now() % 1000000, jsonrpc: '2.0', method, params }),
    });
    const json = await res.json();
    if (json.error) throw new Error(json.error.message);
    return json.result;
  }
  return localEngine.rpc(method, params);
}

async function apiMeterCall(endpoint, body, authHeader = null) {
  if (runtimeMode === 'server') {
    const headers = { 'Content-Type': 'application/json' };
    if (authHeader) headers['Authorization'] = authHeader;
    const res = await fetch(`./api/meter/${endpoint}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });
    const data = await res.json();
    return { status: res.status, headers: { 'www-authenticate': res.headers.get('www-authenticate') }, body: data };
  }
  const kind = endpoint === 'stream-tick' ? 'stream_tick' : 'prompt';
  return localPaywall.handleMeteredRequest({ ...body, kind, authHeader });
}

async function apiSetMode(fiberRpcUrl, hostedLspUrl = null) {
  if (runtimeMode === 'server') {
    const res = await fetch('./api/mode', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fiberRpcUrl, hostedLspUrl }),
    });
    return res.json();
  }
  localEngine.setRemoteRpc(fiberRpcUrl, hostedLspUrl);
  return {
    ok: true,
    mode: localEngine.getMode(),
    fiberRpcUrl: localEngine.fiberRpcUrl,
    hostedLspUrl: localEngine.hostedLspUrl,
  };
}

async function apiProbeEndpoint(url, method = 'node_info') {
  if (runtimeMode === 'server') {
    const res = await fetch('./api/probe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url, method }),
    });
    return res.json();
  }
  return localEngine.probeJsonRpc(url, method);
}

async function apiReset() {
  if (runtimeMode === 'server') {
    const res = await fetch('./api/reset', { method: 'POST' });
    return res.json();
  }
  localEngine.reset();
  localPaywall.reset();
  return { ok: true };
}

// --- UI State ---
const ui = {
  asset: 'USDI',
  model: 'ckb-auditor',
  showAllChannels: false,
  state: null,
  ckbTip: null,
  lastRouteChannelIds: [],
  lastInvoice: '',
  streamTimer: null,
  streamSeconds: 0,
  streamPaidBase: 0n,
  streamAsset: 'USDI',
  streamTicks: 0,
  busy: false,
};

// --- DOM Helpers ---
const $ = (id) => document.getElementById(id);

function escapeHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function showToast(msg, isError = false) {
  const el = $('toast');
  el.textContent = msg;
  el.className = `toast show${isError ? ' error' : ''}`;
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => { el.className = 'toast'; }, 3200);
}

function setStepper(s1, d1, s2, d2, s3, d3) {
  const apply = (id, descId, cls, text) => {
    const box = $(id);
    box.className = 'step-box' + (cls ? ' ' + cls : '');
    $(descId).textContent = text;
  };
  apply('step402', 'step402Desc', s1, d1);
  apply('stepHtlc', 'stepHtlcDesc', s2, d2);
  apply('step200', 'step200Desc', s3, d3);
}

// --- Renderers ---
function getAssetBalanceSummary(summary, asset) {
  if (asset === 'SUSD') return { local: summary.userSusdLocal, cap: summary.userSusdCapacity };
  if (asset === 'cWBTC') return { local: summary.userCwbtcLocal, cap: summary.userCwbtcCapacity };
  if (asset === 'CKB') return { local: summary.userCkbLocal, cap: summary.userCkbCapacity };
  return { local: summary.userUsdiLocal, cap: summary.userUsdiCapacity };
}

function renderAssetContext() {
  const meta = ASSET_META[ui.asset] || ASSET_META.USDI;
  const noteEl = $('assetRailNote');
  if (noteEl) noteEl.innerHTML = meta.noteHtml;
  const rateEl = $('streamRateLabel');
  if (rateEl) {
    const tickAmt = PRICING.stream_tick[ui.asset] ?? PRICING.stream_tick.USDI;
    rateEl.textContent = `${formatAssetAmount(tickAmt, ui.asset)}/sec`;
  }
  const chHead = $('channelListHeading');
  if (chHead) {
    chHead.textContent = ui.showAllChannels
      ? "Alice's Open Fiber Channels (All 4 Rails · Balance Conservation)"
      : `Alice's Open Fiber Channels (${ui.asset} · Balance Conservation)`;
  }
  const toggleBtn = $('toggleAllChannelsBtn');
  if (toggleBtn) {
    toggleBtn.textContent = ui.showAllChannels ? `Filter: ${ui.asset} Only` : 'Show All 4 Rails';
  }
}

function renderKpis(state) {
  const s = state.summary;
  const meta = ASSET_META[ui.asset] || ASSET_META.USDI;
  const activeBal = getAssetBalanceSummary(s, ui.asset);

  const labelEl = $('kpiActiveLabel');
  const badgeEl = $('kpiActiveBadge');
  if (labelEl) labelEl.textContent = `Active Rail Balance (${meta.label})`;
  if (badgeEl) {
    badgeEl.className = `badge ${meta.badgeClass}`;
    badgeEl.textContent = ui.asset;
  }

  $('kpiUsdi').textContent = formatAssetAmount(activeBal.local, ui.asset);
  $('kpiUsdiMeta').textContent = `${formatAssetAmount(activeBal.local, ui.asset)} / ${formatAssetAmount(activeBal.cap, ui.asset)} outbound`;

  const susdShort = (Number(BigInt(s.userSusdLocal)) / Number(SUSD_UNIT)).toFixed(3);
  const cwbtcShort = (Number(BigInt(s.userCwbtcLocal)) / Number(CWBTC_UNIT)).toFixed(4);
  $('kpiCkb').textContent = `${susdShort} SUSD · ${cwbtcShort} cWBTC`;
  $('kpiCkbMeta').textContent = `CKB Native: ${formatAssetAmount(s.userCkbLocal, 'CKB')} · USDI: ${(Number(BigInt(s.userUsdiLocal)) / Number(USDI_UNIT)).toFixed(2)}`;

  $('kpiPayments').textContent = `${s.paymentsCount} ${s.paymentsCount === 1 ? 'call' : 'calls'}`;
  $('kpiLatencyMeta').textContent = `Avg multi-hop finality: ${s.avgLatencyMs} ms · ${s.verificationsCount ?? s.paymentsCount} preimages verified`;

  $('kpiSaved').textContent = `$${Number(s.savedUsd).toFixed(4)}`;
  $('kpiSavedMeta').textContent = `Fiber routing fee: $${Number(s.fiberFeeUsd).toFixed(6)} vs Stripe $${Number(s.stripeBaselineUsd).toFixed(4)}`;

  const modePill = $('fiberModePill');
  const modeDot = $('modeDot');
  const modeText = $('fiberModeText');
  if (state.mode === 'live-fnn-rpc' || state.mode === 'live-fnn-hosted-lsp') {
    modePill.className = 'pill pill-mode is-live-fnn';
    modeDot.className = 'dot';
    const lspSuffix = state.hostedLspUrl ? ` + Hosted LSP` : '';
    modeText.innerHTML = `<span class="pill-mode-live-tag">LIVE:</span> Pudge L1 + fnn v0.11.0-rc2${escapeHtml(lspSuffix)}`;
  } else {
    modePill.className = 'pill pill-mode';
    modeDot.className = 'dot warn';
    const hostTag = runtimeMode === 'server' ? 'HTTP-402 Wire' : '402/SHA-256';
    modeText.innerHTML = `<span class="pill-mode-live-tag">LIVE:</span> Pudge L1 + ${hostTag} · <span class="pill-mode-sim-tag">SIM:</span> Channel Graph`;
  }
}

function renderTopology(state, activeChannelIds = []) {
  const svg = $('topologySvg');
  const asset = ui.asset;
  const meta = ASSET_META[asset] || ASSET_META.USDI;
  $('activeAssetTopoLabel').textContent = `Viewing: ${asset} (${meta.topoDesc})`;

  const nodes = state.nodes || [];
  const nodeByPk = new Map(nodes.map((n) => [n.pubkey, n]));
  const assetChannels = (state.channels || []).filter((c) => c.asset === asset && c.state?.state_name !== 'CLOSED');

  // Group parallel channels between same pair so labels don't collide
  const pairSeen = new Map();
  let edgesMarkup = '';
  let labelsMarkup = '';

  for (const ch of assetChannels) {
    const n1 = nodeByPk.get(ch.node1);
    const n2 = nodeByPk.get(ch.node2);
    if (!n1 || !n2) continue;

    const pairKey = [ch.node1, ch.node2].sort().join(':');
    const idx = pairSeen.get(pairKey) || 0;
    pairSeen.set(pairKey, idx + 1);

    const dx = n2.x - n1.x;
    const dy = n2.y - n1.y;
    const dist = Math.hypot(dx, dy) || 1;
    const offset = idx === 0 ? 0 : (idx % 2 === 1 ? 18 : -18) * Math.ceil(idx / 2);
    const nx = (-dy / dist) * offset;
    const ny = (dx / dist) * offset;

    const x1 = n1.x + nx;
    const y1 = n1.y + ny;
    const x2 = n2.x + nx;
    const y2 = n2.y + ny;

    const isActive = activeChannelIds.includes(ch.channel_id);
    const localBig = BigInt(ch.local_balance_decimal);
    const capBig = BigInt(ch.funding_amount_decimal);
    const ratio = capBig > 0n ? Number((localBig * 100n) / capBig) / 100 : 0;

    // Split edge visually into local (emerald) and remote (amber) segments
    const splitX = x1 + (x2 - x1) * ratio;
    const splitY = y1 + (y2 - y1) * ratio;

    const strokeW = isActive ? 5 : 3;
    const glow = isActive ? 'filter="url(#emGlow)"' : '';

    edgesMarkup += `
      <line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#1E2D40" stroke-width="${strokeW + 2}" stroke-linecap="round" />
      <line x1="${x1}" y1="${y1}" x2="${splitX}" y2="${splitY}" stroke="${isActive ? '#14EBAA' : '#00B882'}" stroke-width="${strokeW}" stroke-linecap="round" ${glow} />
      <line x1="${splitX}" y1="${splitY}" x2="${x2}" y2="${y2}" stroke="${isActive ? '#F5A623' : '#946B24'}" stroke-width="${strokeW}" stroke-linecap="round" />
    `;

    // Midpoint liquidity pill positioned cleanly clear of all node rectangles
    let mx = (x1 + x2) / 2;
    let my = (y1 + y2) / 2;
    if (Math.abs(dy) < 5) {
      // Horizontal top corridor (Hub-Tokyo <-> Hub-SG): sit cleanly above line
      my -= 24;
    } else if (dy < 0) {
      // Rising left edge (Alice -> Hub-Tokyo): nudge slightly up-left
      mx -= 12;
      my -= 18;
    } else if (n1.y < 140 && n2.y >= 140) {
      // Falling right edge (Hub-SG -> Gateway): nudge slightly up-right
      mx += 12;
      my -= 18;
    } else {
      // Bottom Frankfurt route edges: sit cleanly below line
      my += 20;
    }
    let shortLocal;
    let shortCap;
    if (asset === 'USDI' || asset === 'SUSD') {
      shortLocal = (Number(localBig) / Number(USDI_UNIT)).toFixed(2);
      shortCap = (Number(capBig) / Number(USDI_UNIT)).toFixed(0);
    } else if (asset === 'cWBTC') {
      shortLocal = (Number(localBig) / Number(CWBTC_UNIT)).toFixed(4);
      shortCap = (Number(capBig) / Number(CWBTC_UNIT)).toFixed(2);
    } else {
      shortLocal = (Number(localBig) / Number(SHANNONS_PER_CKB)).toFixed(1);
      shortCap = (Number(capBig) / Number(SHANNONS_PER_CKB)).toFixed(0);
    }
    const label = `${shortLocal}/${shortCap} ${asset}`;
    const boxW = Math.max(104, label.length * 6.4 + 14);
    const halfW = boxW / 2;

    labelsMarkup += `
      <g transform="translate(${mx}, ${my})">
        <rect x="${-halfW}" y="-10" width="${boxW}" height="19" rx="4" fill="#0B1118" stroke="${isActive ? '#00D395' : '#26384D'}" stroke-width="1" />
        <text x="0" y="3" text-anchor="middle" fill="${isActive ? '#14EBAA' : '#B5C5D8'}" font-family="Cascadia Code, Consolas, monospace" font-size="9.5">${escapeHtml(label)}</text>
      </g>
    `;
  }

  let nodesMarkup = '';
  for (const n of nodes) {
    const fill = n.role === 'client' ? '#0C2B22' : n.role === 'merchant' ? '#1E2114' : '#111D2C';
    const stroke = n.role === 'client' ? '#00D395' : n.role === 'merchant' ? '#F5A623' : '#38BDF8';
    const shortName = n.node_name
      .replace(' (You)', '')
      .replace(' (LSP)', '')
      .replace(' (Router)', '')
      .replace(' (Alt)', '')
      .replace('FiberStream ', '');
    const subTag = n.role === 'client' ? 'USER EDGE' : n.role === 'merchant' ? 'HTTP-402 API' : n.region.toUpperCase();

    nodesMarkup += `
      <g transform="translate(${n.x}, ${n.y})">
        <rect x="-66" y="-25" width="132" height="50" rx="9" fill="${fill}" stroke="${stroke}" stroke-width="1.6" />
        <text x="0" y="-4" text-anchor="middle" fill="#F0F4F8" font-family="Inter, Segoe UI, sans-serif" font-size="11.5" font-weight="700">${escapeHtml(shortName)}</text>
        <text x="0" y="13" text-anchor="middle" fill="${stroke}" font-family="Cascadia Code, Consolas, monospace" font-size="9.2">${escapeHtml(subTag)}</text>
      </g>
    `;
  }

  svg.innerHTML = `
    <defs>
      <filter id="emGlow" x="-30%" y="-30%" width="160%" height="160%">
        <feGaussianBlur stdDeviation="3.2" result="blur" />
        <feMerge>
          <feMergeNode in="blur" />
          <feMergeNode in="SourceGraphic" />
        </feMerge>
      </filter>
    </defs>
    ${edgesMarkup}
    ${nodesMarkup}
    ${labelsMarkup}
    <g id="pulseLayer"></g>
  `;
}

function animateHtlcPulse(state, channelIds) {
  if (!channelIds || !channelIds.length) return;
  const pulseLayer = document.getElementById('pulseLayer');
  if (!pulseLayer) return;

  const nodeMap = new Map((state.nodes || []).map((n) => [n.pubkey, n]));
  const points = [];
  for (const chId of channelIds) {
    const ch = (state.channels || []).find((c) => c.channel_id === chId);
    if (!ch) continue;
    const n1 = nodeMap.get(ch.node1);
    const n2 = nodeMap.get(ch.node2);
    if (!n1 || !n2) continue;
    if (!points.length) points.push([n1.x, n1.y]);
    points.push([n2.x, n2.y]);
  }
  if (points.length < 2) return;

  const dPath = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p[0]} ${p[1]}`).join(' ');
  pulseLayer.innerHTML = `
    <circle r="7" fill="#14EBAA" filter="url(#emGlow)">
      <animateMotion dur="0.65s" repeatCount="1" path="${dPath}" fill="freeze" />
      <animate attributeName="opacity" values="1;1;0" dur="0.72s" fill="freeze" />
    </circle>
  `;
}

function renderChannels(state) {
  const container = $('channelList');
  const nodeMap = new Map((state.nodes || []).map((n) => [n.pubkey, n.node_name]));
  const allUserChannels = (state.channels || []).filter((c) => c.user_owned);
  const userChannels = ui.showAllChannels
    ? allUserChannels
    : allUserChannels.filter((c) => c.asset === ui.asset);

  if (!userChannels.length) {
    container.innerHTML = `<div class="channel-item">No user channels open for ${escapeHtml(ui.asset)}. Use <strong>open_channel</strong> below to fund a Fiber channel.</div>`;
    return;
  }

  container.innerHTML = userChannels.map((ch) => {
    const isClosed = ch.state?.state_name === 'CLOSED';
    const localBig = BigInt(ch.local_balance_decimal);
    const remoteBig = BigInt(ch.remote_balance_decimal);
    const capBig = BigInt(ch.funding_amount_decimal);
    const pct = capBig > 0n ? Number((localBig * 1000n) / capBig) / 10 : 0;
    const peerName = nodeMap.get(ch.node2) || ch.node2.slice(0, 12);
    const assetBadge = (ASSET_META[ch.asset] || ASSET_META.USDI).badgeClass;
    const conserved = localBig + remoteBig === capBig;

    return `
      <div class="channel-item ${isClosed ? 'closed' : ''}">
        <div class="row-between">
          <div class="row" style="gap:7px">
            <span class="badge ${assetBadge}">${escapeHtml(ch.asset)}</span>
            <strong style="font-size:12.5px">Alice -&gt; ${escapeHtml(peerName)}</strong>
            ${isClosed ? '<span class="badge badge-closed">CLOSED ON L1</span>' : ''}
          </div>
          <div class="row" style="gap:7px">
            <span class="mono num" style="font-size:11px;color:var(--text-muted)">${ch.tx_count} off-chain txs · ${ch.fee_rate_ppm} ppm</span>
            ${!isClosed ? `<button class="btn btn-danger btn-sm close-ch-btn" data-channel-id="${escapeHtml(ch.channel_id)}" type="button">shutdown_channel</button>` : ''}
          </div>
        </div>
        <div class="bar-track" aria-label="Channel balance split">
          <div class="bar-local" style="width:${pct.toFixed(1)}%"></div>
        </div>
        <div class="row-between num" style="font-size:11.5px;color:var(--text-muted)">
          <span>Local: <strong style="color:var(--emerald)">${escapeHtml(formatAssetAmount(localBig, ch.asset))}</strong></span>
          <span>Remote: <strong style="color:var(--amber)">${escapeHtml(formatAssetAmount(remoteBig, ch.asset))}</strong></span>
          <span class="mono" style="color:${conserved ? 'var(--emerald)' : 'var(--danger)'}">${conserved ? 'Conserved ✓' : 'Drift!'}</span>
        </div>
      </div>
    `;
  }).join('');

  // Render latest L1 cooperative settlement receipt if any
  const box = $('settlementBox');
  const latest = (state.settlements || [])[0];
  if (latest) {
    box.style.display = 'block';
    box.innerHTML = `
      <div class="row-between" style="margin-bottom:5px">
        <strong style="color:var(--emerald)">CKB L1 Cooperative Settlement Receipt (shutdown_channel)</strong>
        <span class="mono" style="font-size:11px">Conservation: ${latest.conservation_verified ? 'VERIFIED ✓' : 'FAIL'}</span>
      </div>
      <div class="mono num" style="font-size:11.2px;color:var(--text-muted);line-height:1.55">
        L1 Closing Tx: ${escapeHtml(latest.closing_tx_hash.slice(0, 38))}...<br/>
        Compressed: <strong style="color:var(--text)">${latest.offchain_payments_compressed} off-chain payments -&gt; 2 L1 cells (Open + Close)</strong> · Closing Fee: ${escapeHtml(latest.l1_closing_fee_shannons)} shannons<br/>
        Final Local Payout: <strong style="color:var(--emerald)">${escapeHtml(formatAssetAmount(latest.final_local_payout, latest.asset))}</strong> · Remote Payout: <strong style="color:var(--amber)">${escapeHtml(formatAssetAmount(latest.final_remote_payout, latest.asset))}</strong>
      </div>
    `;
  } else {
    box.style.display = 'none';
  }
}

function renderRpcLog(state) {
  const list = $('rpcLogList');
  const entries = state.rpcLog || [];
  if (!entries.length) {
    list.innerHTML = `<div class="rpc-entry" style="color:var(--text-muted)">No Fiber RPC calls recorded yet. Trigger a Pay-Per-Prompt call, open a channel, or generate an invoice.</div>`;
    return;
  }
  list.innerHTML = entries.slice(0, 15).map((e) => `
    <div class="rpc-entry">
      <div class="rpc-entry-head">
        <span><span class="rpc-method">${escapeHtml(e.method)}</span> <span style="color:var(--text-dim)">(${escapeHtml(e.source)})</span></span>
        <span class="mono num" style="font-size:11px;color:var(--text-muted)">${e.durationMs} ms · ${escapeHtml(e.ts.slice(11, 19))}Z</span>
      </div>
      <pre class="code-pre" style="max-height:110px;padding:8px">${escapeHtml(JSON.stringify({ params: e.params, result: e.result }, null, 2))}</pre>
    </div>
  `).join('');
}

async function refreshState() {
  const state = await apiState();
  ui.state = state;
  renderAssetContext();
  renderKpis(state);
  renderTopology(state, ui.lastRouteChannelIds);
  renderChannels(state);
  renderRpcLog(state);
}

async function refreshCkbTip() {
  const pill = $('ckbTipText');
  const dot = $('ckbDot');
  try {
    const tip = await apiCkbTip();
    ui.ckbTip = tip;
    if (tip && tip.live) {
      dot.className = 'dot';
      pill.textContent = `CKB Pudge #${tip.blockNumber.toLocaleString('en-US')} · Epoch ${tip.epoch.number.toLocaleString('en-US')} (${tip.epoch.progressPct}%) · Live`;
    } else {
      dot.className = 'dot warn';
      pill.textContent = 'CKB Pudge RPC Offline (Retry)';
    }
  } catch (err) {
    dot.className = 'dot warn';
    pill.textContent = 'CKB Pudge RPC Unreachable (Retry)';
  }
}

// --- Core HTTP-402 -> Fiber Payment Execution Flow ---
async function executeMeteredPrompt({ streamVisual = true } = {}) {
  const promptText = $('promptInput').value.trim() || AI_MODELS[ui.model].samplePrompt;
  const body = { asset: ui.asset, model: ui.model, prompt: promptText };

  // Step 1: Call metered endpoint without Authorization -> Receive HTTP 402 + fibt1... invoice
  setStepper('active', 'Requesting resource...', '', 'Waiting for invoice', '', 'Locked');
  const step1 = await apiMeterCall('prompt', body, null);
  if (step1.status !== 402) {
    throw new Error(`Expected HTTP 402 challenge, received HTTP ${step1.status}`);
  }
  const invoiceAddr = step1.body.invoice_address;
  const paymentHash = step1.body.payment_hash;
  ui.lastInvoice = invoiceAddr;
  $('invoiceInput').value = invoiceAddr;

  setStepper(
    'done',
    `HTTP 402 · ${invoiceAddr.slice(0, 20)}...`,
    'active',
    `Routing ${step1.body.amount_display}...`,
    '',
    'Awaiting preimage'
  );

  // Step 2: Settle invoice via Fiber multi-hop HTLC (`send_payment`)
  const payment = await apiFiberRpc('send_payment', [{ invoice: invoiceAddr }]);
  const preimage = payment.payment_preimage;
  const routeIds = payment.route_summary?.channel_ids || [];
  ui.lastRouteChannelIds = routeIds;

  setStepper(
    'done',
    `HTTP 402 · ${invoiceAddr.slice(0, 20)}...`,
    'done',
    `Settled in ${payment.latency_ms}ms (${payment.route_summary?.hop_count || 3} hops)`,
    'active',
    'Verifying SHA-256 preimage...'
  );

  // Step 3: Retry metered endpoint with cryptographic proof `Authorization: Fiber <hash>:<preimage>`
  const step3 = await apiMeterCall('prompt', body, `Fiber ${paymentHash}:${preimage}`);
  if (step3.status !== 200 || !step3.body.verified) {
    throw new Error(step3.body?.error || `Metered verification failed (HTTP ${step3.status})`);
  }

  setStepper(
    'done',
    `HTTP 402 · ${invoiceAddr.slice(0, 20)}...`,
    'done',
    `${payment.latency_ms}ms · ${payment.route_summary?.path_aliases?.join(' -> ') || 'Multi-Hop'}`,
    'done',
    `HTTP 200 · Preimage Verified ✓`
  );

  const settle = step3.body.settlement;
  $('routeSummaryText').textContent = `Settled Path: ${(settle.route || []).join(' -> ')} (${settle.latency_ms} ms)`;

  await refreshState();
  animateHtlcPulse(ui.state, routeIds);

  // Update invoice decoder automatically with the fresh invoice
  try {
    const parsed = await apiFiberRpc('parse_invoice', [{ invoice: invoiceAddr }]);
    $('invoiceDecodedOut').textContent = JSON.stringify(parsed, null, 2);
  } catch { /* non-blocking */ }

  // Render streamed AI output
  const outEl = $('aiOutput');
  const fullText = step3.body.output;
  if (streamVisual) {
    outEl.textContent = '';
    const chunks = fullText.split(/(\s+)/);
    for (let i = 0; i < chunks.length; i += 3) {
      outEl.textContent += chunks.slice(i, i + 3).join('');
      outEl.scrollTop = outEl.scrollHeight;
      await new Promise((r) => setTimeout(r, 12));
    }
  } else {
    outEl.textContent = fullText;
  }

  $('promptReceipt').innerHTML = `
    <span><strong>Paid:</strong> ${escapeHtml(formatAssetAmount(settle.amount_decimal, settle.asset))}</span>
    <span><strong>Routing Fee:</strong> ${escapeHtml(settle.fee_decimal)} units</span>
    <span><strong>Latency:</strong> ${settle.latency_ms} ms</span>
    <span><strong>Hash:</strong> <span class="mono">${escapeHtml(settle.payment_hash.slice(0, 16))}...</span></span>
    <span><strong>Preimage:</strong> <span class="mono" style="color:var(--emerald)">SHA-256 ✓</span></span>
  `;

  return step3.body;
}

// --- Pay-Per-Second Research Stream ---
async function runStreamTick() {
  const body = { asset: ui.asset, tickIndex: ui.streamTicks };
  const s1 = await apiMeterCall('stream-tick', body, null);
  if (s1.status !== 402) throw new Error(`Expected 402 on tick, got ${s1.status}`);

  const payment = await apiFiberRpc('send_payment', [{ invoice: s1.body.invoice_address }]);
  ui.lastRouteChannelIds = payment.route_summary?.channel_ids || [];

  const s3 = await apiMeterCall(
    'stream-tick',
    body,
    `Fiber ${s1.body.payment_hash}:${payment.payment_preimage}`
  );
  if (s3.status !== 200) throw new Error(s3.body?.error || 'Stream tick rejected');

  ui.streamTicks += 1;
  ui.streamSeconds += 1;
  if (ui.streamAsset !== ui.asset) {
    ui.streamAsset = ui.asset;
    ui.streamPaidBase = 0n;
  }
  ui.streamPaidBase += BigInt(s3.body.settlement.amount_decimal);

  $('streamSeconds').textContent = `${ui.streamSeconds} s`;
  $('streamPaid').textContent = formatAssetAmount(ui.streamPaidBase, ui.asset);
  $('streamSaved').textContent = `$${(ui.streamTicks * 0.30).toFixed(2)}`;

  const feed = $('streamFeed');
  const ch = s3.body.chunk;
  const settle = s3.body.settlement;
  const card = document.createElement('div');
  card.className = 'stream-card';
  card.innerHTML = `
    <div class="stream-card-head num">
      <span>#${ui.streamTicks} · ${escapeHtml(ch.tag)} · SHA-256 PREIMAGE VERIFIED ✓</span>
      <span class="mono">${escapeHtml(formatAssetAmount(settle.amount_decimal, settle.asset))} · ${settle.latency_ms}ms</span>
    </div>
    <p class="stream-card-title">${escapeHtml(ch.title)}</p>
    <p class="stream-card-body">${escapeHtml(ch.body)}</p>
  `;
  if (ui.streamTicks === 1) feed.innerHTML = '';
  feed.prepend(card);

  await refreshState();
  animateHtlcPulse(ui.state, ui.lastRouteChannelIds);
}

function stopStream() {
  if (ui.streamTimer) {
    clearInterval(ui.streamTimer);
    ui.streamTimer = null;
  }
  const btn = $('toggleStreamBtn');
  btn.textContent = 'Start Metered Stream';
  btn.className = 'btn btn-primary';
}

// --- Event Wiring ---
function bindEvents() {
  // Product tabs
  document.querySelectorAll('[data-product-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.productTab;
      document.querySelectorAll('[data-product-tab]').forEach((b) => {
        b.classList.toggle('active', b === btn);
        b.setAttribute('aria-selected', b === btn ? 'true' : 'false');
      });
      ['prompt', 'stream', 'cch'].forEach((k) => {
        $(`pane-${k}`).classList.toggle('active', k === target);
      });
    });
  });

  // Bottom tabs
  document.querySelectorAll('[data-bottom-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.bottomTab;
      document.querySelectorAll('[data-bottom-tab]').forEach((b) => b.classList.toggle('active', b === btn));
      ['invoice', 'rpc', 'gtm'].forEach((k) => {
        $(`bottom-${k}`).classList.toggle('active', k === target);
      });
    });
  });

  // Asset selector
  document.querySelectorAll('[data-asset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.asset = btn.dataset.asset;
      document.querySelectorAll('[data-asset]').forEach((b) => b.classList.toggle('active', b === btn));
      const newChAsset = $('newChAsset');
      if (newChAsset) newChAsset.value = ui.asset;
      const newChAmount = $('newChAmount');
      if (newChAmount) {
        newChAmount.value = ui.asset === 'cWBTC' ? '0.02' : ui.asset === 'SUSD' ? '500' : ui.asset === 'CKB' ? '250' : '50';
        newChAmount.step = ui.asset === 'cWBTC' ? '0.01' : '1';
        newChAmount.min = ui.asset === 'cWBTC' ? '0.001' : '1';
      }
      renderAssetContext();
      if (ui.state) {
        renderKpis(ui.state);
        renderTopology(ui.state, []);
        renderChannels(ui.state);
      }
    });
  });

  // Toggle All Channels vs Active Rail filter
  $('toggleAllChannelsBtn').addEventListener('click', () => {
    ui.showAllChannels = !ui.showAllChannels;
    renderAssetContext();
    if (ui.state) renderChannels(ui.state);
  });

  // LIVE vs SIMULATED pill jumps to Honesty Matrix
  $('fiberModePill').addEventListener('click', () => {
    document.querySelectorAll('[data-bottom-tab]').forEach((b) => b.classList.toggle('active', b.dataset.bottomTab === 'gtm'));
    ['invoice', 'rpc', 'gtm'].forEach((k) => $(`bottom-${k}`).classList.toggle('active', k === 'gtm'));
    $('bottom-gtm').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });

  // Model chips
  document.querySelectorAll('[data-model]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.model = btn.dataset.model;
      document.querySelectorAll('[data-model]').forEach((b) => b.classList.toggle('active', b === btn));
      $('promptInput').value = AI_MODELS[ui.model].samplePrompt;
    });
  });

  // Refresh CKB Pudge Tip
  $('ckbTipPill').addEventListener('click', async () => {
    await refreshCkbTip();
    showToast('Refreshed LIVE Nervos CKB Pudge Testnet block tip');
  });

  // Pay & Stream Prompt
  $('payPromptBtn').addEventListener('click', async () => {
    if (ui.busy) return;
    ui.busy = true;
    $('payPromptBtn').disabled = true;
    try {
      await executeMeteredPrompt({ streamVisual: true });
      showToast('HTTP-402 prompt settled off-chain via Fiber HTLC!');
    } catch (err) {
      showToast(err.message, true);
    } finally {
      ui.busy = false;
      $('payPromptBtn').disabled = false;
    }
  });

  // 5x Burst Benchmark
  $('burstBtn').addEventListener('click', async () => {
    if (ui.busy) return;
    ui.busy = true;
    $('burstBtn').disabled = true;
    $('payPromptBtn').disabled = true;
    try {
      const started = performance.now();
      for (let i = 0; i < 5; i++) {
        await executeMeteredPrompt({ streamVisual: false });
      }
      const elapsed = Math.round(performance.now() - started);
      showToast(`5 consecutive HTTP-402 Fiber micropayments settled in ${elapsed}ms total!`);
    } catch (err) {
      showToast(err.message, true);
    } finally {
      ui.busy = false;
      $('burstBtn').disabled = false;
      $('payPromptBtn').disabled = false;
    }
  });

  // Toggle Pay-Per-Second Research Stream
  $('toggleStreamBtn').addEventListener('click', async () => {
    if (ui.streamTimer) {
      stopStream();
      showToast('Metered stream paused — unspent channel funds remain 100% yours');
      return;
    }
    const btn = $('toggleStreamBtn');
    btn.textContent = 'Pause & Keep Unspent Balance';
    btn.className = 'btn btn-amber';
    try {
      await runStreamTick();
      ui.streamTimer = setInterval(async () => {
        try {
          await runStreamTick();
        } catch (err) {
          stopStream();
          showToast(err.message, true);
        }
      }, 1400);
    } catch (err) {
      stopStream();
      showToast(err.message, true);
    }
  });

  // CCH: receive_btc
  $('runReceiveBtcBtn').addEventListener('click', async () => {
    try {
      const usdiVal = Math.max(0.01, Number($('cchAmountUsdi').value || 2.5));
      const baseUnits = BigInt(Math.round(usdiVal * Number(USDI_UNIT)));
      const inv = await apiFiberRpc('new_invoice', [{
        amount: '0x' + baseUnits.toString(16),
        currency: 'Fibt',
        description: `FiberStream CCH Receive ${usdiVal.toFixed(2)} USDI`,
        udt_type_script: USDI_UDT_TYPE_SCRIPT,
      }]);
      const order = await apiFiberRpc('receive_btc', [{ fiber_pay_req: inv.invoice_address }]);
      $('cchOutput').textContent = JSON.stringify(order, null, 2);
      $('invoiceInput').value = inv.invoice_address;
      await refreshState();
      showToast(`CCH receive_btc quote created (${order.amount_sats_decimal} sats -> ${usdiVal.toFixed(2)} USDI)`);
    } catch (err) {
      showToast(err.message, true);
    }
  });

  // CCH: send_btc
  $('runSendBtcBtn').addEventListener('click', async () => {
    try {
      const btcInv = $('cchBtcInvoice').value.trim();
      const order = await apiFiberRpc('send_btc', [{ btc_pay_req: btcInv, currency: 'Fibt', amount_sats: 2500 }]);
      $('cchOutput').textContent = JSON.stringify(order, null, 2);
      if (order.incoming_invoice?.Fiber) {
        $('invoiceInput').value = order.incoming_invoice.Fiber;
      }
      await refreshState();
      showToast(`CCH send_btc quote created (shared hash ${order.payment_hash.slice(0, 14)}...)`);
    } catch (err) {
      showToast(err.message, true);
    }
  });

  // Open Channel
  $('openChannelForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const asset = $('newChAsset').value;
      const peerKey = $('newChPeer').value;
      const rawVal = Number($('newChAmount').value || (asset === 'cWBTC' ? 0.02 : 50));
      const amountNum = asset === 'cWBTC' ? Math.max(0.0001, rawVal) : Math.max(1, rawVal);
      const unit = (ASSET_META[asset] || ASSET_META.USDI).unit;
      const baseUnits = BigInt(Math.round(amountNum * Number(unit)));

      await apiFiberRpc('open_channel', [{
        pubkey: PNODE_PUBKEYS[peerKey],
        funding_amount: '0x' + baseUnits.toString(16),
        public: true,
        funding_udt_type_script: getUdtTypeScriptForAsset(asset),
      }]);
      ui.asset = asset;
      document.querySelectorAll('[data-asset]').forEach((b) => b.classList.toggle('active', b.dataset.asset === asset));
      await refreshState();
      showToast(`Opened new ${amountNum} ${asset} Fiber channel!`);
    } catch (err) {
      showToast(err.message, true);
    }
  });

  // Shutdown Channel (delegated click)
  $('channelList').addEventListener('click', async (e) => {
    const btn = e.target.closest('.close-ch-btn');
    if (!btn) return;
    const channelId = btn.dataset.channelId;
    try {
      const res = await apiFiberRpc('shutdown_channel', [{ channel_id: channelId, fee_rate: 1000, force: false }]);
      await refreshState();
      showToast(`Cooperative L1 close complete (${res.settlement_receipt?.offchain_payments_compressed ?? 0} txs compressed)`);
    } catch (err) {
      showToast(err.message, true);
    }
  });

  // Invoice Inspector
  $('decodeInvoiceBtn').addEventListener('click', async () => {
    try {
      const str = $('invoiceInput').value.trim();
      const parsed = await apiFiberRpc('parse_invoice', [{ invoice: str }]);
      $('invoiceDecodedOut').textContent = JSON.stringify(parsed, null, 2);
      showToast('Bech32m checksum verified & Fiber invoice parsed ✓');
    } catch (err) {
      $('invoiceDecodedOut').textContent = `Decode Error: ${err.message}`;
      showToast(err.message, true);
    }
  });

  $('genSampleInvoiceBtn').addEventListener('click', async () => {
    try {
      const amount = PRICING.prompt[ui.asset] ?? PRICING.prompt.USDI;
      const res = await apiFiberRpc('new_invoice', [{
        amount: '0x' + amount.toString(16),
        currency: 'Fibt',
        description: `FiberStream Pay Sample (${ui.asset})`,
        udt_type_script: getUdtTypeScriptForAsset(ui.asset),
      }]);
      $('invoiceInput').value = res.invoice_address;
      const parsed = await apiFiberRpc('parse_invoice', [{ invoice: res.invoice_address }]);
      $('invoiceDecodedOut').textContent = JSON.stringify(parsed, null, 2);
      await refreshState();
      showToast(`Generated fresh Bech32m fibt1... invoice (${ui.asset})`);
    } catch (err) {
      showToast(err.message, true);
    }
  });

  $('refreshRpcBtn').addEventListener('click', refreshState);

  // Reset Demo
  $('resetDemoBtn').addEventListener('click', async () => {
    stopStream();
    ui.streamSeconds = 0;
    ui.streamPaidBase = 0n;
    ui.streamTicks = 0;
    ui.lastRouteChannelIds = [];
    $('streamSeconds').textContent = '0 s';
    $('streamPaid').textContent = '0.0000 USDI';
    $('streamSaved').textContent = '$0.00';
    await apiReset();
    await refreshState();
    showToast('Reset channels and payment counters');
  });

  // Connect fnn v0.11.0-rc2 / Hosted LSP Modal
  $('openRpcModalBtn').addEventListener('click', () => {
    $('rpcModal').classList.add('open');
  });
  $('closeRpcModalBtn').addEventListener('click', () => {
    $('rpcModal').classList.remove('open');
  });
  $('rpcModal').addEventListener('click', (e) => {
    if (e.target === $('rpcModal')) $('rpcModal').classList.remove('open');
  });

  $('presetLocalFnnBtn').addEventListener('click', () => {
    $('fnnRpcInput').value = FIBER_V011_PRESETS.localFnn.fiberRpcUrl;
    $('hostedLspInput').value = FIBER_V011_PRESETS.localFnn.hostedLspUrl;
    $('rpcModalStatus').textContent = `Preset loaded: ${FIBER_V011_PRESETS.localFnn.label}\n${FIBER_V011_PRESETS.localFnn.description}`;
  });
  $('presetHostedLspBtn').addEventListener('click', () => {
    $('fnnRpcInput').value = FIBER_V011_PRESETS.hostedLsp.fiberRpcUrl;
    $('hostedLspInput').value = FIBER_V011_PRESETS.hostedLsp.hostedLspUrl;
    $('rpcModalStatus').textContent = `Preset loaded: ${FIBER_V011_PRESETS.hostedLsp.label}\n${FIBER_V011_PRESETS.hostedLsp.description}`;
  });
  $('presetSimBtn').addEventListener('click', () => {
    $('fnnRpcInput').value = '';
    $('hostedLspInput').value = '';
    $('rpcModalStatus').textContent = `Preset loaded: ${FIBER_V011_PRESETS.simulator.label}\n${FIBER_V011_PRESETS.simulator.description}`;
  });

  $('useSimBtn').addEventListener('click', async () => {
    $('fnnRpcInput').value = '';
    $('hostedLspInput').value = '';
    await apiSetMode(null, null);
    const info = await apiFiberRpc('node_info', []);
    $('rpcModalStatus').textContent = JSON.stringify({ mode: 'deterministic-simulator', node_info: info }, null, 2);
    await refreshState();
    showToast('Switched to Deterministic Fiber Simulator');
  });

  $('probeRpcBtn').addEventListener('click', async () => {
    const fnnUrl = $('fnnRpcInput').value.trim();
    const lspUrl = $('hostedLspInput').value.trim();
    const targetUrl = fnnUrl || lspUrl;
    if (!targetUrl) {
      const info = await apiFiberRpc('node_info', []);
      $('rpcModalStatus').textContent = JSON.stringify({
        probe: 'local-simulator-node_info',
        fiberVersionTarget: 'v0.11.0-rc2',
        node_info: info,
      }, null, 2);
      showToast('Simulator node_info verified (enter an fnn or LSP URL to probe live)');
      return;
    }
    $('rpcModalStatus').textContent = `Probing JSON-RPC node_info -> ${targetUrl} ...`;
    try {
      const fnnProbe = await apiProbeEndpoint(targetUrl, 'node_info');
      const lspProbe = lspUrl && lspUrl !== targetUrl ? await apiProbeEndpoint(lspUrl, 'node_info') : null;
      $('rpcModalStatus').textContent = JSON.stringify(
        lspProbe ? { fnnProbe, hostedLspProbe: lspProbe } : fnnProbe,
        null,
        2
      );
      if (fnnProbe.reachable) {
        showToast(`JSON-RPC probe reached ${targetUrl} in ${fnnProbe.latencyMs}ms ✓`);
      } else {
        showToast(`Endpoint unreachable (${fnnProbe.error}) — simulator remains active`, true);
      }
    } catch (err) {
      $('rpcModalStatus').textContent = `Probe failed: ${err.message}`;
      showToast(err.message, true);
    }
  });

  $('saveRpcBtn').addEventListener('click', async () => {
    const url = $('fnnRpcInput').value.trim();
    const lspUrl = $('hostedLspInput').value.trim() || null;
    if (!url) {
      await apiSetMode(null, lspUrl);
      await refreshState();
      showToast(lspUrl ? 'Saved Hosted LSP reference URL (Simulator active)' : 'Deterministic Simulator active');
      return;
    }
    try {
      await apiSetMode(url, lspUrl);
      const info = await apiFiberRpc('node_info', []);
      $('rpcModalStatus').textContent = JSON.stringify({ connected: true, fiberRpcUrl: url, hostedLspUrl: lspUrl, node_info: info }, null, 2);
      await refreshState();
      showToast(`Connected live to Fiber v0.11.0-rc2 at ${url}`);
    } catch (err) {
      await apiSetMode(null, null);
      $('rpcModalStatus').textContent = `Connection failed (${err.message}). Reverted safely to Deterministic Simulator.`;
      await refreshState();
      showToast('Could not reach fnn RPC — reverted safely to Simulator', true);
    }
  });
}

// --- Boot ---
async function boot() {
  bindEvents();
  await detectRuntime();
  await Promise.all([refreshCkbTip(), refreshState()]);
  // Generate one initial sample invoice in the inspector so judges immediately see a valid fibt1... Bech32m string
  try {
    const sample = await apiFiberRpc('new_invoice', [{
      amount: '0x7d0', // 2000 = 0.0020 USDI
      currency: 'Fibt',
      description: 'FiberStream Pay — Pay-Per-Prompt AI Call (0.0020 USDI)',
      udt_type_script: USDI_UDT_TYPE_SCRIPT,
    }]);
    $('invoiceInput').value = sample.invoice_address;
    const parsed = await apiFiberRpc('parse_invoice', [{ invoice: sample.invoice_address }]);
    $('invoiceDecodedOut').textContent = JSON.stringify(parsed, null, 2);
    await refreshState();
  } catch { /* ignore */ }
}

boot();
