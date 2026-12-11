# FiberStream Pay

**Per-Prompt AI API & Per-Second Research Metering on Nervos CKB Fiber Network `v0.11.0-rc2` (`HTTP 402` + Multi-Asset `USDI` / `SUSD` / `cWBTC` / `CKB` Channels + Hosted LSP + BTC Lightning `CCH`)**

Built for **Show Me the Use Case: Nervos Fiber Network Product Hackathon** (Dec 4–18, 2026).

- **Live Hosted Product Interface (GitHub Pages):** https://ngominhtam1998.github.io/fiber-payflow/
- **Repository (MIT Open Source):** https://github.com/ngominhtam1998/fiber-payflow
- **Release:** `v1.1.0` (Quest 3 Final — Fiber `v0.11.0-rc2` Hosted LSP + `SUSD` & `cWBTC` Testnet Rails)
- **Zero External Dependencies:** Pure Node.js 20+ ESM (`server.mjs`) + Isomorphic Browser Runtime (`docs/`)

---

## Why FiberStream Pay? ("Show Me the Use Case")

Traditional card payment rails charge **$0.30 + 2.9%** per transaction. That fixed fee floor makes charging **$0.002 for an AI prompt** or **$0.0005/second for deep research access** economically impossible (a **15,003% fee overhead**). As a result:
- Indie AI tools and research publishers force users into rigid **$20/month credit-card subscriptions**, losing up to 90%+ of casual and global unbanked users across Southeast Asia, Latin America, and Africa.
- Autonomous AI agents cannot sign up for credit cards or recurring SaaS trials.

**FiberStream Pay** solves this with **Nervos Fiber Network**:
1. **Sub-80ms Off-Chain HTLC Settlement:** Users fund a single Fiber channel (`USDI` RGB++/xUDT stablecoin or native `CKB`) and stream thousands of metered requests at `~0.1%` routing overhead (`~42ms` multi-hop finality across `Alice -> Hub-Tokyo -> Hub-SG -> AI Gateway`).
2. **True HTTP-402 ("Fiber-402") Protocol:** Zero accounts, zero API keys, zero credit cards. Unauthenticated calls return `HTTP 402 Payment Required` with a fresh BIP-350 Bech32m `fibt1...` invoice; settling over Fiber reveals the cryptographic 32-byte `payment_preimage` whose `SHA-256` unlocks `HTTP 200 OK` immediately (with strict replay protection).
3. **Multi-Asset (`USDI` / `SUSD` / `cWBTC` / `CKB`) & Cross-Chain (`CCH`) Ready:** Supports stablecoin-native metering via **`USDI`** (RGB++ xUDT) and **`SUSD`** (Sapa USD Pudge Testnet stablecoin from `susd.truthixify.dev` with 500 SUSD faucet + 500 SUSD inbound channel), **`cWBTC`** (Dec 9 Fiber tutorial wrapped BTC rail), and native **`CKB`**, plus Fiber **Cross-Chain Hub (`receive_btc` / `send_btc`)** atomic swap quotes using a shared `payment_hash`.
4. **Fiber `v0.11.0-rc2` Hosted LSP Ready:** Built-in `Connect fnn / LSP` presets and live JSON-RPC `node_info` probe (`POST /api/probe`) with interoperability alignment for `@peersyst/fiber-lsp-sdk` and `joii2020/fiber-lsp-sdk-ts`.
5. **CKB Layer 1 Net Settlement:** Cooperative `shutdown_channel` compresses `N` off-chain micropayments into just **2 CKB L1 transactions** (Open + Close) with strict balance conservation (`Local + Remote === Capacity`).

---

## Live vs. Simulated Transparency Matrix

Per the hackathon rules, here is the exact boundary of what runs live vs. locally simulated:

| Component | Status | Technical Details |
|---|---|---|
| **Nervos CKB Pudge Testnet L1 Telemetry** | **100% LIVE** | Real JSON-RPC calls to `https://testnet.ckb.dev/` (`get_tip_header`, `get_tip_block_number`, `get_blockchain_info`, `get_fee_rate_statistics`, 64-bit CKB epoch bitfield decoding). Works directly from GitHub Pages via CORS (`ACAO: *`). |
| **HTTP-402 Paywall & SHA-256 Preimage Verification** | **100% REAL** | Genuine `HTTP 402 Payment Required` + `WWW-Authenticate: Fiber ...` wire handshake in `server.mjs`, cryptographic `SHA-256(preimage) === payment_hash` proof validation, and spent-hash replay protection (`HTTP 409`). |
| **Bech32m `fibt1...` / `fibb1...` Invoice Codec** | **100% REAL** | Genuine BIP-350 Bech32m (`0x2bc830a3`) checksum encoder & decoder with TLV fields for amount, `payment_hash`, expiry, payee pubkey, and `udt_type_script`. |
| **Multi-Hop Dijkstra TLC Router & Conservation** | **100% REAL** | Backward-fee-compounding Dijkstra router computing hop fees (`base_fee + ceil(amount * ppm / 1e6)`), onion TLC expiry deltas, automatic failover routing (`Hub-Frankfurt`), and strict `local + remote === capacity` invariant. |
| **Fiber Node (`fnn v0.11.0-rc2`) Channel Mesh, Hosted LSP & CCH Quotes** | **Dual Mode (Simulated Default / Optional Live `fnn` & Hosted LSP)** | Because there is no shared public Fiber LSP during the hackathon, multi-hop channel balances and BTC-LN CCH quotes run in an in-memory deterministic Fiber RPC engine by default so judges can test with zero setup. Click **"Connect fnn / LSP"** in the UI (or pass `FIBER_RPC_URL=http://127.0.0.1:8227` / `FIBER_HOSTED_LSP_URL=http://127.0.0.1:8228`) to test via live JSON-RPC `node_info` probe and forward all JSON-RPC methods (`node_info`, `open_channel`, `list_channels`, `shutdown_channel`, `new_invoice`, `parse_invoice`, `send_payment`, `get_payment`, `graph_nodes`, `graph_channels`, `receive_btc`, `send_btc`, `get_cch_order`) directly to a live `nervosnetwork/fiber` `v0.11.0-rc2` node. |

---

## Architecture

```text
nervos-fiber-payflow/
├── server.mjs               # Zero-dep HTTP-402 Gateway & Fiber JSON-RPC proxy (:4750)
├── src/
│   ├── ckb-rpc.mjs          # Live Nervos CKB Pudge Testnet JSON-RPC client & epoch decoder
│   ├── invoice.mjs          # BIP-350 Bech32m fibt1/fibb1/fibd1 TLV invoice encoder/decoder
│   ├── router.mjs           # Backward-fee Dijkstra multi-hop HTLC/TLC channel router
│   ├── fiber-engine.mjs     # Dual-mode Fiber JSON-RPC client & channel state machine
│   └── paywall.mjs          # HTTP-402 ("Fiber-402") metered AI API & research stream engine
├── docs/                    # GitHub Pages static web app (isomorphic engine synced in docs/lib/)
│   ├── index.html
│   ├── styles.css
│   ├── app.js
│   └── lib/                 # Exact synced copies of src/*.mjs for zero-backend static demo
├── scripts/
│   ├── sync_docs.mjs        # Syncs src/*.mjs -> docs/lib/
│   └── qa_headless.mjs      # Zero-dep headless Chrome CDP verification script
└── tests/
    └── run_tests.mjs        # 22 automated protocol, live CKB RPC, SUSD/cWBTC, LSP & wire HTTP-402 tests
```

---

## Quick Start (Local Gateway & Optional Live `fnn v0.11.0-rc2` Node)

Requires **Node.js >= 20** (zero `npm install` needed!).

```bash
git clone https://github.com/ngominhtam1998/fiber-payflow.git
cd fiber-payflow

# Run all 22 automated tests (including live CKB Pudge RPC, SUSD/cWBTC, LSP probe & wire HTTP-402)
npm test

# Start local HTTP-402 gateway on http://127.0.0.1:4750
npm start

# Optional: Connect to your own local Nervos Fiber v0.11.0-rc2 (`fnn`) + Hosted LSP daemon
FIBER_RPC_URL=http://127.0.0.1:8227 FIBER_HOSTED_LSP_URL=http://127.0.0.1:8228 PORT=4750 npm start
```

### Example Wire HTTP-402 Handshake (`curl`)

```bash
# 1. Request metered AI prompt without payment -> HTTP 402 + fibt1... invoice
curl -i -X POST http://127.0.0.1:4750/api/meter/prompt \
  -H "Content-Type: application/json" \
  -d '{"asset":"USDI","model":"ckb-auditor","prompt":"Audit shutdown lock script args"}'

# 2. Settle invoice via Fiber JSON-RPC `send_payment` -> obtain payment_preimage
# 3. Retry with `Authorization: Fiber <payment_hash>:<payment_preimage>` -> HTTP 200 OK
```

---

## License

MIT License — see [LICENSE](./LICENSE).
