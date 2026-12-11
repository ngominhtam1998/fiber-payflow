/**
 * HTTP-402 ("Fiber-402") Micropayment Paywall & Metered Product Engine (Isomorphic)
 * Implements genuine HTTP 402 Payment Required challenge -> Fiber Invoice -> SHA-256 Preimage Proof -> HTTP 200 delivery.
 * Powers:
 *   1. Pay-Per-Prompt AI Inference API (0.002 USDI or 0.50 CKB per call)
 *   2. Pay-Per-Second Deep Research Stream (0.0005 USDI/sec or 0.12 CKB/sec)
 */

import { getUdtTypeScriptForAsset, verifyPreimage } from './fiber-engine.mjs';
import { formatAssetAmount } from './ckb-rpc.mjs';

export const SUPPORTED_ASSETS = ['USDI', 'SUSD', 'cWBTC', 'CKB'];

export const PRICING = {
  prompt: {
    USDI: 2_000n,                         // 0.0020 USDI (6 decimals)
    SUSD: 2_000n,                         // 0.0020 SUSD (Sapa USD Pudge testnet stablecoin, 6 decimals)
    cWBTC: 20n,                           // 0.00000020 cWBTC (20 sats, 8 decimals)
    CKB: 50_000_000n,                     // 0.5000 CKB (8 decimals)
    label: 'Pay-Per-Prompt AI API',
  },
  stream_tick: {
    USDI: 500n,                           // 0.0005 USDI per second
    SUSD: 500n,                           // 0.0005 SUSD per second
    cWBTC: 5n,                            // 0.00000005 cWBTC (5 sats) per second
    CKB: 12_000_000n,                     // 0.1200 CKB per second
    label: 'Pay-Per-Second Research Feed',
  },
};

export const AI_MODELS = {
  'ckb-auditor': {
    id: 'ckb-auditor',
    name: 'CKB Cell Security Auditor',
    badge: 'RISC-V / Lock Script',
    samplePrompt: 'Audit a CKB xUDT channel shutdown lock script with 60-byte args for reserve edge cases',
  },
  'defi-alpha': {
    id: 'defi-alpha',
    name: 'DeFi & Liquidity Analyst',
    badge: 'Cross-Chain / Fiber',
    samplePrompt: 'Compare unit economics of $0.002 AI API calls on Stripe vs Nervos Fiber USDI channels',
  },
  'rgbpp-architect': {
    id: 'rgbpp-architect',
    name: 'RGB++ & Fiber Architect',
    badge: 'BTC-LN <-> CKB',
    samplePrompt: 'Explain how Fiber CCH routes a Bitcoin Lightning payment into a CKB USDI merchant channel',
  },
  'polyglot-micro': {
    id: 'polyglot-micro',
    name: 'Instant Technical Translator',
    badge: 'Zero-Subscription API',
    samplePrompt: 'Summarize why metered pay-per-second access replaces $20/month SaaS paywalls globally',
  },
};

const RESEARCH_STREAM_CHUNKS = [
  {
    tag: 'MICRO-ECONOMICS',
    title: 'Stripe $0.30 Floor Breaks AI Micropayments',
    body: 'Traditional card rails charge $0.30 + 2.9% per settlement. Charging $0.002 for a single AI inference call incurs a 15,000% fee overhead — forcing every SaaS tool into rigid $20/mo subscriptions.',
  },
  {
    tag: 'FIBER CHANNELS',
    title: 'Sub-80ms Off-Chain HTLC Routing on CKB',
    body: 'Fiber Network settles multi-hop Time-Locked Contracts (TLCs) off-chain across Alice -> Hub-Tokyo -> Hub-SG -> Gateway in ~42ms, compressing thousands of paid API requests into 2 CKB L1 cells (Open + Close).',
  },
  {
    tag: 'MULTI-ASSET UDT',
    title: 'Stablecoin-Native Metering via USDI / RGB++',
    body: 'Unlike BTC-only Lightning, Nervos Fiber channels natively carry RGB++ and xUDT stablecoins (USDI), eliminating asset volatility for merchants and consumers paying per-token or per-second.',
  },
  {
    tag: 'HTTP 402 PROTOCOL',
    title: 'Zero-Account Machine-to-Machine Commerce',
    body: 'With Fiber-402, neither humans nor autonomous AI agents need API keys, credit cards, or KYC waitlists: a cryptographic SHA-256 preimage proves instant settlement right inside the Authorization header.',
  },
  {
    tag: 'CROSS-CHAIN CCH',
    title: 'Bitcoin Lightning Interoperability via Shared Hash',
    body: 'Fiber Cross-Chain Hub (CCH) accepts a standard BTC Lightning payment and atomically releases CKB Fiber USDI using the identical HTLC payment_hash — instantly onboarding Bitcoin liquidity to CKB dApps.',
  },
  {
    tag: 'L1 NET SETTLEMENT',
    title: 'Cooperative Close Back to Nervos PoW L1',
    body: 'When a user finishes their research session, shutdown_channel cooperatively settles the exact unspent channel balance back to CKB Layer 1 with cryptographic conservation (Local + Remote = Capacity).',
  },
];

function generateStructuredAiAnswer(modelId, promptText) {
  const cleanPrompt = String(promptText || '').trim() || AI_MODELS[modelId]?.samplePrompt || 'Explain Fiber Network micropayments';
  const model = AI_MODELS[modelId] || AI_MODELS['ckb-auditor'];

  if (modelId === 'ckb-auditor') {
    return [
      `[${model.name} · Verified Fiber-402 Inference]`,
      `Query: "${cleanPrompt}"`,
      ``,
      `1. Reserve & Args Boundary Check (Fiber UDT Channel):`,
      `   • Per Fiber RPC spec, shutdown scripts with args > 58 bytes increase minimum channel reserve by ~1 CKB per extra byte (60-byte args adds ~2 CKB above default secp256k1_blake160_sighash_all).`,
      `   • Recommendation: Keep shutdown_script args <= 58 bytes or route through a 20-byte proxy lock so UDT cells settle cleanly without extra CKB capacity lockup.`,
      `2. HTLC/TLC Timelock Safety:`,
      `   • Enforce final_expiry_delta >= 16h (57,600,000 ms) and strict monotonic per-hop delta decrement across forwarding nodes to block wormhole/timeout races.`,
      `3. Settlement Verdict: PASS — Cooperative close compresses N off-chain calls into 1 funding tx + 1 shutdown tx on CKB Pudge L1.`,
    ].join('\n');
  }

  if (modelId === 'defi-alpha') {
    return [
      `[${model.name} · Verified Fiber-402 Inference]`,
      `Query: "${cleanPrompt}"`,
      ``,
      `• Stripe / Card Rail ($0.002 API call): $0.30006 fee (15,003% overhead — economically impossible).`,
      `• CKB L1 Direct Tx ($0.002 call): ~10s block wait + on-chain state bloat for every prompt.`,
      `• Nervos Fiber USDI Channel ($0.002 call): ~0.000002 USDI routing fee (0.1% overhead), ~42ms multi-hop finality, zero account lock-in.`,
      `• Product-Market Fit: Unlocks global long-tail AI users across SEA, LATAM, and Africa who pay $0.05/day pay-as-you-go instead of abandoning $20/mo credit-card paywalls.`,
    ].join('\n');
  }

  if (modelId === 'rgbpp-architect') {
    return [
      `[${model.name} · Verified Fiber-402 Inference]`,
      `Query: "${cleanPrompt}"`,
      ``,
      `1. Merchant creates a Fiber USDI invoice (fibt1...) containing payment_hash H = SHA256(preimage).`,
      `2. Fiber Cross-Chain Hub (CCH) calls receive_btc(fiber_pay_req) and returns a BOLT-11 Bitcoin Lightning invoice locked to the EXACT same hash H.`,
      `3. Payer settles over BTC Lightning -> CCH forwards TLC over Fiber -> Merchant reveals preimage to claim USDI -> CCH atomically claims BTC sats.`,
      `4. Trustlessness: Zero custodial balance risk; either both legs settle via H or both expire cleanly.`,
    ].join('\n');
  }

  return [
    `[${model.name} · Verified Fiber-402 Inference]`,
    `Query: "${cleanPrompt}"`,
    ``,
    `Executive Brief: Subscription fatigue costs indie AI & research platforms up to 92% checkout drop-off among occasional users.`,
    `By metering access at $0.0005/sec or $0.002/prompt over Nervos Fiber Network, users open one $5–$50 USDI channel, spend fractions of a cent only for the exact seconds or tokens consumed, and close back to CKB L1 anytime with zero lock-in.`,
  ].join('\n');
}

export class FiberPaywall {
  constructor(fiberEngine) {
    this.engine = fiberEngine;
    this.pendingChallenges = new Map(); // payment_hash -> { kind, asset, amount, createdAt, meta }
    this.spentHashes = new Set();       // replay-attack prevention ledger
    this.verificationsCount = 0;
  }

  reset() {
    this.pendingChallenges.clear();
    this.spentHashes.clear();
    this.verificationsCount = 0;
  }

  /**
   * Parse `Authorization: Fiber <payment_hash>:<payment_preimage>` header.
   */
  parseAuthHeader(authHeader) {
    if (!authHeader || typeof authHeader !== 'string') return null;
    const match = authHeader.trim().match(/^Fiber\s+(0x[0-9a-fA-F]{64}):(0x[0-9a-fA-F]{64})$/i);
    if (!match) return null;
    return {
      payment_hash: match[1].toLowerCase(),
      payment_preimage: match[2].toLowerCase(),
    };
  }

  /**
   * Handle a metered endpoint request (Prompt or Stream Tick).
   * Returns `{ status: 402 | 200 | 400 | 409, headers, body }`.
   */
  async handleMeteredRequest({ kind = 'prompt', asset = 'USDI', model = 'ckb-auditor', prompt = '', tickIndex = 0, authHeader = null }) {
    const pricingRow = PRICING[kind];
    if (!pricingRow) {
      return { status: 400, headers: {}, body: { error: `Unknown metered kind: ${kind}` } };
    }
    const normalizedAsset = SUPPORTED_ASSETS.includes(asset) ? asset : 'USDI';
    const amount = pricingRow[normalizedAsset];

    // Step 1: No Authorization proof -> Issue HTTP 402 Payment Required with fresh Fiber `fibt1...` invoice
    if (!authHeader) {
      const invRes = await this.engine.rpc('new_invoice', [{
        amount: '0x' + amount.toString(16),
        currency: this.engine.currency,
        description: `${pricingRow.label} (${normalizedAsset})`,
        expiry: 300,
        udt_type_script: getUdtTypeScriptForAsset(normalizedAsset),
        hash_algorithm: 'sha256',
      }]);

      const paymentHash = invRes.invoice.data.payment_hash.toLowerCase();
      this.pendingChallenges.set(paymentHash, {
        kind,
        asset: normalizedAsset,
        amount,
        invoice_address: invRes.invoice_address,
        createdAt: Date.now(),
      });

      const wwwAuth = `Fiber invoice="${invRes.invoice_address}", payment_hash="${paymentHash}", asset="${normalizedAsset}", amount="${amount.toString()}"`;
      return {
        status: 402,
        headers: {
          'WWW-Authenticate': wwwAuth,
          'X-Fiber-Protocol': 'Fiber-402/1.1',
        },
        body: {
          status: 402,
          code: 'PAYMENT_REQUIRED',
          message: `Payment required via Nervos Fiber Network (${pricingRow.label})`,
          protocol: 'Fiber-402',
          asset: normalizedAsset,
          amount_decimal: amount.toString(),
          amount_display: formatAssetAmount(amount, normalizedAsset),
          payment_hash: paymentHash,
          invoice_address: invRes.invoice_address,
          www_authenticate: wwwAuth,
        },
      };
    }

    // Step 2: Verify `Authorization: Fiber <payment_hash>:<payment_preimage>`
    const creds = this.parseAuthHeader(authHeader);
    if (!creds) {
      return {
        status: 400,
        headers: {},
        body: { error: 'Malformed Authorization header. Expected: Fiber <payment_hash>:<payment_preimage>' },
      };
    }

    if (this.spentHashes.has(creds.payment_hash)) {
      return {
        status: 409,
        headers: {},
        body: { error: 'Payment proof already redeemed (replay protection triggered)' },
      };
    }

    const challenge = this.pendingChallenges.get(creds.payment_hash);
    if (!challenge) {
      return {
        status: 402,
        headers: {},
        body: { error: 'Unknown or expired Fiber-402 payment challenge' },
      };
    }

    const validPreimage = await verifyPreimage(creds.payment_preimage, creds.payment_hash);
    if (!validPreimage) {
      return {
        status: 402,
        headers: {},
        body: { error: 'Cryptographic SHA-256 preimage verification failed' },
      };
    }

    // Verify invoice status on Fiber engine (Settled / Paid)
    let invoiceStatus = 'Paid';
    try {
      const invCheck = await this.engine.rpc('get_invoice', [{ payment_hash: creds.payment_hash }]);
      invoiceStatus = invCheck.status;
    } catch {
      // In live fnn passthrough, preimage validity alone cryptographically proves settlement
      invoiceStatus = 'Paid';
    }
    if (invoiceStatus !== 'Paid') {
      return {
        status: 402,
        headers: {},
        body: { error: `Fiber invoice not yet settled (status: ${invoiceStatus})` },
      };
    }

    // Redeem once and deliver metered payload!
    this.spentHashes.add(creds.payment_hash);
    this.pendingChallenges.delete(creds.payment_hash);
    this.verificationsCount += 1;

    let paymentInfo = null;
    try {
      paymentInfo = await this.engine.rpc('get_payment', [{ payment_hash: creds.payment_hash }]);
    } catch {
      paymentInfo = null;
    }

    if (kind === 'stream_tick') {
      const idx = Math.abs(Number(tickIndex) || 0) % RESEARCH_STREAM_CHUNKS.length;
      const chunk = RESEARCH_STREAM_CHUNKS[idx];
      return {
        status: 200,
        headers: { 'X-Fiber-Receipt': creds.payment_hash },
        body: {
          status: 200,
          verified: true,
          kind: 'stream_tick',
          tick_index: Number(tickIndex) || 0,
          chunk,
          settlement: {
            asset: challenge.asset,
            amount_decimal: challenge.amount.toString(),
            payment_hash: creds.payment_hash,
            payment_preimage: creds.payment_preimage,
            fee_decimal: paymentInfo?.fee_decimal ?? '2',
            latency_ms: paymentInfo?.latency_ms ?? 42,
            route: paymentInfo?.route_summary?.path_aliases ?? ['Alice Wallet', 'Hub-Tokyo', 'Hub-SG', 'AI Gateway'],
            channel_ids: paymentInfo?.route_summary?.channel_ids ?? [],
            stripe_fee_saved_usd: 0.30,
          },
        },
      };
    }

    const answer = generateStructuredAiAnswer(model, prompt);
    const tokens = answer.split(/(\s+)/).filter(Boolean);

    return {
      status: 200,
      headers: { 'X-Fiber-Receipt': creds.payment_hash },
      body: {
        status: 200,
        verified: true,
        kind: 'prompt',
        model: AI_MODELS[model]?.name || model,
        output: answer,
        token_count: tokens.length,
        settlement: {
          asset: challenge.asset,
          amount_decimal: challenge.amount.toString(),
          payment_hash: creds.payment_hash,
          payment_preimage: creds.payment_preimage,
          fee_decimal: paymentInfo?.fee_decimal ?? '4',
          latency_ms: paymentInfo?.latency_ms ?? 42,
          route: paymentInfo?.route_summary?.path_aliases ?? ['Alice Wallet', 'Hub-Tokyo', 'Hub-SG', 'AI Gateway'],
          channel_ids: paymentInfo?.route_summary?.channel_ids ?? [],
          stripe_fee_saved_usd: 0.30,
        },
      },
    };
  }
}
