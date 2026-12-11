/**
 * FiberStream Pay — Automated Verification Suite (22 Tests, Zero External Frameworks)
 * Covers live Nervos CKB Pudge Testnet RPC, Bech32m fibt1 multi-asset invoice codec (USDI/SUSD/cWBTC/CKB),
 * Dijkstra min-fee TLC router, Fiber v0.11.0-rc2 Hosted LSP config & JSON-RPC probe,
 * balance conservation, BTC-LN CCH swaps, cooperative L1 shutdown, and live HTTP-402 gateway server.
 */

import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  DEFAULT_CKB_RPC_URL,
  decodeCkbEpoch,
  fetchLiveCkbTelemetry,
  getTipBlockNumber,
  SHANNONS_PER_CKB,
  USDI_UNIT,
} from '../src/ckb-rpc.mjs';
import { encodeFiberInvoice, decodeFiberInvoice } from '../src/invoice.mjs';
import { findMinFeeRoute } from '../src/router.mjs';
import {
  FiberEngine,
  PNODE_PUBKEYS,
  USDI_UDT_TYPE_SCRIPT,
  SUSD_UDT_TYPE_SCRIPT,
  CWBTC_UDT_TYPE_SCRIPT,
  FIBER_V011_PRESETS,
  sha256Hex,
  verifyPreimage,
} from '../src/fiber-engine.mjs';
import { createFiberPayflowServer } from '../server.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

let passed = 0;
let failed = 0;
let verifiedPudgeBlock = null;

async function runTest(name, fn) {
  const started = Date.now();
  try {
    await fn();
    passed += 1;
    console.log(`  [PASS] ${name} (${Date.now() - started}ms)`);
  } catch (err) {
    failed += 1;
    console.error(`  [FAIL] ${name}: ${err.stack || err.message}`);
  }
}

console.log('=== FiberStream Pay — Automated Test Suite ===');

// 1. Live CKB Pudge Testnet RPC Telemetry
await runTest('01. Live Nervos CKB Pudge Testnet RPC (get_tip_header + get_blockchain_info)', async () => {
  const tip = await fetchLiveCkbTelemetry(DEFAULT_CKB_RPC_URL);
  assert.equal(tip.live, true);
  assert.equal(tip.chain, 'ckb_testnet');
  assert.ok(tip.blockNumber > 20_000_000, `Expected Pudge tip > 20M, got ${tip.blockNumber}`);
  assert.match(tip.blockHash, /^0x[0-9a-f]{64}$/i);
  assert.ok(tip.epoch.number > 10_000, `Expected epoch > 10000, got ${tip.epoch.number}`);
  assert.ok(tip.epoch.length > 0);
  verifiedPudgeBlock = tip;
});

// 2. Live CKB Pudge get_tip_block_number Consistency
await runTest('02. Live CKB Pudge get_tip_block_number matches tip header', async () => {
  const res = await getTipBlockNumber(DEFAULT_CKB_RPC_URL);
  assert.ok(res.blockNumber > 20_000_000);
  assert.ok(Math.abs(res.blockNumber - verifiedPudgeBlock.blockNumber) <= 10);
});

// 3. CKB 64-bit Epoch Bitfield Decoder
await runTest('03. CKB 64-bit packed epoch decoder accuracy', async () => {
  // number=14307 (0x37e3), index=769 (0x0301), length=1800 (0x0708) => 0x70803010037e3
  const decoded = decodeCkbEpoch('0x70803010037e3');
  assert.equal(decoded.number, 14307);
  assert.equal(decoded.index, 769);
  assert.equal(decoded.length, 1800);
  assert.equal(decoded.progressPct, 42.7);
});

// 4. Bech32m fibt1... USDI Invoice Round-Trip
await runTest('04. Fiber Bech32m fibt1... USDI invoice encode & decode round-trip', async () => {
  const preimage = '0x' + '11'.repeat(32);
  const hash = await sha256Hex(preimage);
  const inv = encodeFiberInvoice({
    currency: 'Fibt',
    amount: 2000n,
    payment_hash: hash,
    description: 'Pay-Per-Prompt AI Inference',
    expiry: 600,
    timestamp: 1764830000,
    payee_pubkey: PNODE_PUBKEYS.gateway,
    udt_type_script: USDI_UDT_TYPE_SCRIPT,
  });
  assert.ok(inv.startsWith('fibt1'), `Invoice must start with fibt1, got ${inv.slice(0, 8)}`);

  const parsed = decodeFiberInvoice(inv);
  assert.equal(parsed.invoice.currency, 'Fibt');
  assert.equal(parsed.invoice.decoded.amount, '2000');
  assert.equal(parsed.invoice.decoded.payment_hash, hash);
  assert.equal(parsed.invoice.decoded.asset, 'USDI');
  assert.equal(parsed.invoice.decoded.udt_type_script.code_hash, USDI_UDT_TYPE_SCRIPT.code_hash);
  assert.equal(parsed.invoice.decoded.checksum_valid, true);
  assert.equal(await verifyPreimage(preimage, hash), true);
});

// 5. Bech32m fibb1... Mainnet Native CKB Invoice Round-Trip
await runTest('05. Fiber Bech32m fibb1... mainnet native CKB invoice round-trip', async () => {
  const hash = await sha256Hex('0x' + '22'.repeat(32));
  const inv = encodeFiberInvoice({
    currency: 'Fibb',
    amount: 50_000_000n,
    payment_hash: hash,
    description: 'Mainnet CKB Call',
    payee_pubkey: PNODE_PUBKEYS.gateway,
    udt_type_script: null,
  });
  assert.ok(inv.startsWith('fibb1'));
  const parsed = decodeFiberInvoice(inv);
  assert.equal(parsed.invoice.currency, 'Fibb');
  assert.equal(parsed.invoice.decoded.asset, 'CKB');
  assert.equal(parsed.invoice.decoded.udt_type_script, null);
  assert.equal(parsed.invoice.decoded.amount, '50000000');
});

// 6. Bech32m Checksum Tamper Detection
await runTest('06. Bech32m checksum rejects single-character invoice corruption', async () => {
  const hash = await sha256Hex('0x' + '33'.repeat(32));
  const inv = encodeFiberInvoice({
    currency: 'Fibt',
    amount: 5000n,
    payment_hash: hash,
    payee_pubkey: PNODE_PUBKEYS.gateway,
  });
  const lastChar = inv[inv.length - 1];
  const tampered = inv.slice(0, -1) + (lastChar === 'q' ? 'p' : 'q');
  assert.throws(() => decodeFiberInvoice(tampered), /checksum/i);
});

// 7. Dijkstra Multi-Hop Optimal Min-Fee Path Selection & Onion Expiry Deltas
await runTest('07. Multi-hop Dijkstra router selects optimal min-fee path with backward TLC compounding', async () => {
  const eng = new FiberEngine();
  const route = findMinFeeRoute({
    nodes: eng.nodes,
    channels: eng.channels,
    sourcePubkey: PNODE_PUBKEYS.alice,
    targetPubkey: PNODE_PUBKEYS.gateway,
    amount: 100_000n, // 0.10 USDI
    asset: 'USDI',
  });
  assert.deepEqual(route.path_aliases, [
    'Alice Wallet (You)',
    'Hub-Tokyo (LSP)',
    'Hub-SG (Router)',
    'FiberStream AI Gateway',
  ]);
  assert.equal(route.hop_count, 3);
  assert.equal(route.delivered_amount, 100_000n);
  assert.ok(route.total_fee > 0n);
  assert.equal(route.total_sent, route.delivered_amount + route.total_fee);
  // Verify onion expiry deltas decrease monotonically toward target
  assert.ok(route.hops[0].tlc_expiry_delta_ms > route.hops[1].tlc_expiry_delta_ms);
  assert.ok(route.hops[1].tlc_expiry_delta_ms > route.hops[2].tlc_expiry_delta_ms);
});

// 8. Automatic Fallback Routing when Primary Path Liquidity Depletes
await runTest('08. Dijkstra router fails over to Hub-Frankfurt when primary Hub-Tokyo channel is disabled', async () => {
  const eng = new FiberEngine();
  const primaryCh = eng.channels.find(
    (c) => c.asset === 'USDI' && c.node1 === PNODE_PUBKEYS.alice && c.node2 === PNODE_PUBKEYS.tokyo
  );
  primaryCh.enabled = false;

  const route = findMinFeeRoute({
    nodes: eng.nodes,
    channels: eng.channels,
    sourcePubkey: PNODE_PUBKEYS.alice,
    targetPubkey: PNODE_PUBKEYS.gateway,
    amount: 50_000n,
    asset: 'USDI',
  });
  assert.deepEqual(route.path_aliases, [
    'Alice Wallet (You)',
    'Hub-Frankfurt (Alt)',
    'FiberStream AI Gateway',
  ]);
  assert.equal(route.hop_count, 2);
});

// 9. Fiber JSON-RPC Discovery Methods (node_info, graph_nodes, graph_channels, list_channels)
await runTest('09. Fiber JSON-RPC adapter matches nervosnetwork/fiber schemas', async () => {
  const eng = new FiberEngine();
  const info = await eng.rpc('node_info', []);
  assert.equal(info.pubkey, PNODE_PUBKEYS.alice);
  assert.ok(Array.isArray(info.features) && info.features.includes('option_udt_channel'));

  const gNodes = await eng.rpc('graph_nodes', []);
  assert.equal(gNodes.nodes.length, 5);

  const gCh = await eng.rpc('graph_channels', []);
  assert.ok(gCh.channels.length >= 8);

  const lCh = await eng.rpc('list_channels', [{ pubkey: PNODE_PUBKEYS.alice }]);
  assert.ok(lCh.channels.length >= 3);
});

// 10. Channel Open + 10 Multi-Hop Payments + Strict Balance Conservation Invariant
await runTest('10. Open channel & settle 10 payments with 100% strict balance conservation across all channels', async () => {
  const eng = new FiberEngine();
  const opened = await eng.rpc('open_channel', [{
    pubkey: PNODE_PUBKEYS.tokyo,
    funding_amount: '0x' + (20n * USDI_UNIT).toString(16),
    funding_udt_type_script: USDI_UDT_TYPE_SCRIPT,
  }]);
  assert.ok(opened.channel_id.startsWith('0x'));

  for (let i = 0; i < 10; i++) {
    const inv = await eng.rpc('new_invoice', [{
      amount: '0x7d0', // 2000 = 0.002 USDI
      currency: 'Fibt',
      description: `Batch call #${i + 1}`,
      udt_type_script: USDI_UDT_TYPE_SCRIPT,
    }]);
    const pay = await eng.rpc('send_payment', [{ invoice: inv.invoice_address }]);
    assert.equal(pay.status, 'Success');
    assert.equal(await verifyPreimage(pay.payment_preimage, pay.payment_hash), true);
  }

  for (const ch of eng.channels) {
    assert.equal(
      ch.local_balance + ch.remote_balance,
      ch.funding_amount,
      `Conservation broken on channel ${ch.channel_id}`
    );
  }
  assert.equal(eng.stats.paymentsCount, 10);
});

// 11. Multi-Asset Isolation (Native CKB vs USDI RGB++ xUDT)
await runTest('11. Native CKB payment routes strictly over CKB channels without mutating USDI balances', async () => {
  const eng = new FiberEngine();
  const usdiBefore = eng.getSnapshot().summary.userUsdiLocal;
  const ckbBefore = BigInt(eng.getSnapshot().summary.userCkbLocal);

  const inv = await eng.rpc('new_invoice', [{
    amount: '0x' + (50_000_000n).toString(16), // 0.5 CKB
    currency: 'Fibt',
    description: 'Native CKB Prompt',
    udt_type_script: null,
  }]);
  const pay = await eng.rpc('send_payment', [{ invoice: inv.invoice_address }]);
  assert.equal(pay.asset, 'CKB');
  assert.equal(pay.status, 'Success');

  const snapAfter = eng.getSnapshot();
  assert.equal(snapAfter.summary.userUsdiLocal, usdiBefore);
  assert.ok(BigInt(snapAfter.summary.userCkbLocal) < ckbBefore);
});

// 12. Duplicate Invoice Payment Prevention
await runTest('12. Duplicate send_payment on already-paid invoice is rejected', async () => {
  const eng = new FiberEngine();
  const inv = await eng.rpc('new_invoice', [{
    amount: '0x7d0',
    currency: 'Fibt',
    udt_type_script: USDI_UDT_TYPE_SCRIPT,
  }]);
  await eng.rpc('send_payment', [{ invoice: inv.invoice_address }]);
  await assert.rejects(
    () => eng.rpc('send_payment', [{ invoice: inv.invoice_address }]),
    /already been paid/i
  );
});

// 13. Cross-Chain Hub (CCH) BTC Lightning <-> CKB Fiber Atomic Swap Orders
await runTest('13. Fiber CCH receive_btc, send_btc & get_cch_order preserve shared payment_hash', async () => {
  const eng = new FiberEngine();
  const inv = await eng.rpc('new_invoice', [{
    amount: '0x' + (2_500_000n).toString(16), // 2.50 USDI
    currency: 'Fibt',
    udt_type_script: USDI_UDT_TYPE_SCRIPT,
  }]);
  const rxOrder = await eng.rpc('receive_btc', [{ fiber_pay_req: inv.invoice_address }]);
  assert.equal(rxOrder.payment_hash, inv.invoice.data.payment_hash);
  assert.ok(rxOrder.incoming_invoice.Btc.startsWith('lntb'));
  assert.ok(BigInt(rxOrder.fee_sats_decimal) >= 2n);

  const fetched = await eng.rpc('get_cch_order', [{ payment_hash: rxOrder.payment_hash }]);
  assert.equal(fetched.payment_hash, rxOrder.payment_hash);

  const txOrder = await eng.rpc('send_btc', [{
    btc_pay_req: 'lntb2500n1pj9testbolt11invoice',
    currency: 'Fibt',
    amount_sats: 2500,
  }]);
  assert.ok(txOrder.incoming_invoice.Fiber.startsWith('fibt1'));
  assert.match(txOrder.payment_hash, /^0x[0-9a-f]{64}$/);
});

// 14. Cooperative Close (shutdown_channel) & L1 Net Balance Compression
await runTest('14. Cooperative shutdown_channel settles net balance cleanly & compresses off-chain txs', async () => {
  const eng = new FiberEngine();
  for (let i = 0; i < 4; i++) {
    const inv = await eng.rpc('new_invoice', [{
      amount: '0x7d0',
      currency: 'Fibt',
      udt_type_script: USDI_UDT_TYPE_SCRIPT,
    }]);
    await eng.rpc('send_payment', [{ invoice: inv.invoice_address }]);
  }

  const primaryCh = eng.channels.find(
    (c) => c.user_owned && c.asset === 'USDI' && c.node2 === PNODE_PUBKEYS.tokyo
  );
  const closed = await eng.rpc('shutdown_channel', [{ channel_id: primaryCh.channel_id, fee_rate: 1000 }]);
  assert.equal(closed.ok, true);
  assert.equal(closed.settlement_receipt.conservation_verified, true);
  assert.equal(closed.settlement_receipt.offchain_payments_compressed, 4);
  assert.equal(primaryCh.state, 'CLOSED');
  assert.equal(
    BigInt(closed.settlement_receipt.final_local_payout) + BigInt(closed.settlement_receipt.final_remote_payout),
    BigInt(closed.settlement_receipt.initial_funding)
  );
});

// Start live HTTP server on ephemeral port for real HTTP-402 wire tests
const { server } = createFiberPayflowServer();
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;
const baseUrl = `http://127.0.0.1:${port}`;

try {
  // 15. End-to-End Real Wire HTTP 402 -> Fiber HTLC -> HTTP 200 Pay-Per-Prompt
  await runTest('15. Wire HTTP-402 Pay-Per-Prompt handshake (402 -> send_payment -> 200 OK)', async () => {
    const r1 = await fetch(`${baseUrl}/api/meter/prompt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ asset: 'USDI', model: 'ckb-auditor', prompt: 'Audit lock script' }),
    });
    assert.equal(r1.status, 402);
    const wwwAuth = r1.headers.get('www-authenticate');
    assert.ok(wwwAuth && wwwAuth.startsWith('Fiber invoice="fibt1'));
    const challenge = await r1.json();
    assert.ok(challenge.invoice_address.startsWith('fibt1'));

    // Pay via JSON-RPC
    const rPay = await fetch(`${baseUrl}/api/fiber/rpc`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: 1,
        jsonrpc: '2.0',
        method: 'send_payment',
        params: [{ invoice: challenge.invoice_address }],
      }),
    });
    const payJson = await rPay.json();
    assert.equal(payJson.result.status, 'Success');

    // Retry with Authorization: Fiber hash:preimage
    const r2 = await fetch(`${baseUrl}/api/meter/prompt`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Fiber ${challenge.payment_hash}:${payJson.result.payment_preimage}`,
      },
      body: JSON.stringify({ asset: 'USDI', model: 'ckb-auditor', prompt: 'Audit lock script' }),
    });
    assert.equal(r2.status, 200);
    const body2 = await r2.json();
    assert.equal(body2.verified, true);
    assert.ok(body2.output.includes('Reserve & Args Boundary Check'));
  });

  // 16. HTTP-402 Cryptographic Forgery & Replay Protection
  await runTest('16. HTTP-402 rejects forged preimage (402) and blocks replay attack (409)', async () => {
    const r1 = await fetch(`${baseUrl}/api/meter/prompt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ asset: 'USDI', model: 'defi-alpha' }),
    });
    const ch = await r1.json();

    // Forged preimage -> must fail 402
    const forged = await fetch(`${baseUrl}/api/meter/prompt`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Fiber ${ch.payment_hash}:${'0x' + 'ff'.repeat(32)}`,
      },
      body: JSON.stringify({ asset: 'USDI', model: 'defi-alpha' }),
    });
    assert.equal(forged.status, 402);

    // Real payment -> 200, then replay -> 409 Conflict
    const payRes = await (await fetch(`${baseUrl}/api/fiber/rpc`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: 2, jsonrpc: '2.0', method: 'send_payment', params: [{ invoice: ch.invoice_address }] }),
    })).json();

    const auth = `Fiber ${ch.payment_hash}:${payRes.result.payment_preimage}`;
    const okRes = await fetch(`${baseUrl}/api/meter/prompt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': auth },
      body: JSON.stringify({ asset: 'USDI', model: 'defi-alpha' }),
    });
    assert.equal(okRes.status, 200);

    const replayRes = await fetch(`${baseUrl}/api/meter/prompt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': auth },
      body: JSON.stringify({ asset: 'USDI', model: 'defi-alpha' }),
    });
    assert.equal(replayRes.status, 409);
  });

  // 17. HTTP-402 Pay-Per-Second Research Stream Endpoint
  await runTest('17. Wire HTTP-402 Pay-Per-Second Research Stream tick settlement', async () => {
    const r1 = await fetch(`${baseUrl}/api/meter/stream-tick`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ asset: 'USDI', tickIndex: 0 }),
    });
    assert.equal(r1.status, 402);
    const ch = await r1.json();

    const payRes = await (await fetch(`${baseUrl}/api/fiber/rpc`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: 3, jsonrpc: '2.0', method: 'send_payment', params: [{ invoice: ch.invoice_address }] }),
    })).json();

    const r2 = await fetch(`${baseUrl}/api/meter/stream-tick`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Fiber ${ch.payment_hash}:${payRes.result.payment_preimage}`,
      },
      body: JSON.stringify({ asset: 'USDI', tickIndex: 0 }),
    });
    assert.equal(r2.status, 200);
    const d2 = await r2.json();
    assert.equal(d2.verified, true);
    assert.ok(d2.chunk && d2.chunk.title.length > 5);
  });

  // 18. SUSD (Sapa USD) & cWBTC Bech32m Invoice Round-Trip + Multi-Asset Routing Isolation
  await runTest('18. SUSD & cWBTC Bech32m fibt1... round-trip + isolated multi-hop routing & conservation', async () => {
    const eng = new FiberEngine();
    const snapBefore = eng.getSnapshot();
    assert.equal(snapBefore.summary.userSusdLocal, (600n * USDI_UNIT).toString());
    assert.equal(snapBefore.summary.userCwbtcLocal, '7000000');

    // SUSD invoice & settlement
    const susdInv = await eng.rpc('new_invoice', [{
      amount: '0x7d0', // 2000 = 0.0020 SUSD
      currency: 'Fibt',
      description: 'Sapa USD Testnet Prompt',
      udt_type_script: SUSD_UDT_TYPE_SCRIPT,
    }]);
    assert.equal(decodeFiberInvoice(susdInv.invoice_address).invoice.decoded.asset, 'SUSD');
    const susdPay = await eng.rpc('send_payment', [{ invoice: susdInv.invoice_address }]);
    assert.equal(susdPay.status, 'Success');
    assert.equal(susdPay.asset, 'SUSD');

    // cWBTC invoice & settlement + 1:1 satoshi CCH receive_btc parity
    const cwbtcInv = await eng.rpc('new_invoice', [{
      amount: '0x14', // 20 sats = 0.00000020 cWBTC
      currency: 'Fibt',
      description: 'cWBTC Testnet Prompt',
      udt_type_script: CWBTC_UDT_TYPE_SCRIPT,
    }]);
    assert.equal(decodeFiberInvoice(cwbtcInv.invoice_address).invoice.decoded.asset, 'cWBTC');
    const cchOrder = await eng.rpc('receive_btc', [{ fiber_pay_req: cwbtcInv.invoice_address }]);
    assert.equal(cchOrder.destination_asset, 'cWBTC');
    assert.equal(cchOrder.payment_hash, cwbtcInv.invoice.data.payment_hash);

    const cwbtcPay = await eng.rpc('send_payment', [{ invoice: cwbtcInv.invoice_address }]);
    assert.equal(cwbtcPay.status, 'Success');
    assert.equal(cwbtcPay.asset, 'cWBTC');

    // Verify USDI and CKB balances were untouched + every channel conserved
    const snapAfter = eng.getSnapshot();
    assert.equal(snapAfter.summary.userUsdiLocal, snapBefore.summary.userUsdiLocal);
    assert.equal(snapAfter.summary.userCkbLocal, snapBefore.summary.userCkbLocal);
    assert.ok(BigInt(snapAfter.summary.userSusdLocal) < BigInt(snapBefore.summary.userSusdLocal));
    assert.ok(BigInt(snapAfter.summary.userCwbtcLocal) < BigInt(snapBefore.summary.userCwbtcLocal));
    for (const ch of eng.channels) {
      assert.equal(ch.local_balance + ch.remote_balance, ch.funding_amount);
    }
  });

  // 19. Wire HTTP-402 Pay-Per-Prompt over SUSD & cWBTC Rails
  await runTest('19. Wire HTTP-402 Pay-Per-Prompt settles cleanly over SUSD and cWBTC rails', async () => {
    for (const asset of ['SUSD', 'cWBTC']) {
      const r1 = await fetch(`${baseUrl}/api/meter/prompt`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ asset, model: 'rgbpp-architect', prompt: `Test ${asset} rail` }),
      });
      assert.equal(r1.status, 402);
      assert.equal(r1.headers.get('x-fiber-protocol'), 'Fiber-402/1.1');
      const ch = await r1.json();
      assert.equal(ch.asset, asset);

      const payJson = await (await fetch(`${baseUrl}/api/fiber/rpc`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: 19, jsonrpc: '2.0', method: 'send_payment', params: [{ invoice: ch.invoice_address }] }),
      })).json();
      assert.equal(payJson.result.status, 'Success');
      assert.equal(payJson.result.asset, asset);

      const r2 = await fetch(`${baseUrl}/api/meter/prompt`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Fiber ${ch.payment_hash}:${payJson.result.payment_preimage}`,
        },
        body: JSON.stringify({ asset, model: 'rgbpp-architect', prompt: `Test ${asset} rail` }),
      });
      assert.equal(r2.status, 200);
      const d2 = await r2.json();
      assert.equal(d2.verified, true);
      assert.equal(d2.settlement.asset, asset);
    }
  });

  // 20. Fiber v0.11.0-rc2 Hosted LSP Config, Presets & SDK Metadata
  await runTest('20. Fiber v0.11.0-rc2 Hosted LSP presets, /api/health & /api/mode configuration', async () => {
    assert.ok(FIBER_V011_PRESETS.hostedLsp.hostedLspUrl.startsWith('http://'));
    const health = await (await fetch(`${baseUrl}/api/health`)).json();
    assert.equal(health.version, '1.1.0');
    assert.equal(health.fiberVersionTarget, 'v0.11.0-rc2');
    assert.deepEqual(health.supportedAssets, ['USDI', 'SUSD', 'cWBTC', 'CKB']);

    const infoJson = await (await fetch(`${baseUrl}/api/fiber/rpc`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: 20, jsonrpc: '2.0', method: 'node_info', params: [] }),
    })).json();
    assert.ok(infoJson.result.version.includes('v0.11.0-rc2'));
    assert.ok(infoJson.result.features.includes('option_hosted_lsp'));
    assert.ok(infoJson.result.lsp_sdk_compat.includes('@peersyst/fiber-lsp-sdk'));

    // Set & reset Hosted LSP config via /api/mode
    const modeSet = await (await fetch(`${baseUrl}/api/mode`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fiberRpcUrl: 'http://127.0.0.1:8227', hostedLspUrl: 'http://127.0.0.1:8228' }),
    })).json();
    assert.equal(modeSet.mode, 'live-fnn-hosted-lsp');
    assert.equal(modeSet.hostedLspUrl, 'http://127.0.0.1:8228');

    const modeReset = await (await fetch(`${baseUrl}/api/mode`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fiberRpcUrl: null, hostedLspUrl: null }),
    })).json();
    assert.equal(modeReset.mode, 'deterministic-simulator');
  });

  // 21. Live JSON-RPC Probe Endpoint (/api/probe)
  await runTest('21. /api/probe succeeds against live JSON-RPC endpoint and handles unreachable host safely', async () => {
    const okProbe = await (await fetch(`${baseUrl}/api/probe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: `${baseUrl}/api/fiber/rpc`, method: 'node_info' }),
    })).json();
    assert.equal(okProbe.reachable, true);
    assert.equal(okProbe.httpStatus, 200);
    assert.ok(okProbe.result.version.includes('v0.11.0-rc2'));

    const badProbe = await (await fetch(`${baseUrl}/api/probe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: 'http://127.0.0.1:1', method: 'node_info' }),
    })).json();
    assert.equal(badProbe.reachable, false);
    assert.ok(typeof badProbe.error === 'string' && badProbe.error.length > 0);
  });

  // 22. Canonical src/ <-> docs/lib/ Sync Verification
  await runTest('22. Isomorphic src/*.mjs and docs/lib/*.mjs are byte-for-byte identical', async () => {
    const srcFiles = (await fs.readdir(path.join(ROOT_DIR, 'src'))).filter((f) => f.endsWith('.mjs'));
    assert.ok(srcFiles.length >= 5);
    for (const file of srcFiles) {
      const a = await fs.readFile(path.join(ROOT_DIR, 'src', file), 'utf8');
      const b = await fs.readFile(path.join(ROOT_DIR, 'docs', 'lib', file), 'utf8');
      assert.equal(a, b, `Mismatch between src/${file} and docs/lib/${file} — run npm run sync:docs`);
    }
  });
} finally {
  server.close();
}

console.log(`\n=== SUMMARY: ${passed}/${passed + failed} PASSED (${failed} failed) ===`);
if (verifiedPudgeBlock) {
  console.log(
    `Verified Live CKB Pudge Block: #${verifiedPudgeBlock.blockNumber} (${verifiedPudgeBlock.blockNumberHex}) | Epoch ${verifiedPudgeBlock.epoch.number} | Hash ${verifiedPudgeBlock.blockHash}`
  );
}
if (failed > 0) process.exit(1);
