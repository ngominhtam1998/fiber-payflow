# CKBoost Quest 3 Final Submission Package — FiberStream Pay (`v1.1.0`)

- **Hackathon:** Show Me the Use Case: Fiber Network Product Hackathon (Nervos Community Catalyst · $20,000 USD-Pegged)
- **CKBoost Campaign URL:** https://ckboost.netlify.app/campaign/0x279c0e333974713deec12ddb210bb787ae07ae54b884cbc141d26fe9f03ca450
- **Submission Deadline:** Friday, 18 December 2026, 23:59 UTC
- **Team:** `FiberStream Solo Builder` — Ngo Minh Tam (`ngominhtam1998` / `@tamngo225`)
- **Live Hosted Product Interface:** https://ngominhtam1998.github.io/fiber-payflow/
- **Public GitHub Repository (MIT):** https://github.com/ngominhtam1998/fiber-payflow
- **Live Public Demo Video (1080p 30fps, 1:44):** https://youtu.be/8KtepMVBdss
- **GitHub Release (`v1.1.0` + Backup MP4):** https://github.com/ngominhtam1998/fiber-payflow/releases/tag/v1.1.0

---

## QUEST 3 — SUBTASK 1: Project Pitch (2–3 Sentences, Copy-Paste Ready)

FiberStream Pay is an HTTP-402 pay-as-you-go AI API and metered research gateway built on Nervos CKB Fiber Network (`v0.11.0-rc2` compatible) that replaces rigid $20/month SaaS subscriptions with sub-cent, sub-80ms off-chain micropayments across `USDI`, `SUSD` (Sapa USD), `cWBTC`, and native `CKB` channels. It is built for independent AI tool/MCP developers, crypto research publishers, and global users or autonomous agents who bounce at Stripe's $0.30 card-fee floor and credit-card paywalls. Users fund one Fiber channel (or bridge seamlessly from Bitcoin Lightning via Fiber Cross-Chain Hub), pay **$0.002 per AI prompt** or **$0.0005 per second** via cryptographic `SHA-256` preimage proof with zero accounts or API keys, and settle unspent balances cooperatively back to Nervos CKB Layer 1.

---

## QUEST 3 — SUBTASK 2: Demo Video (Copy-Paste Ready)

**Live Public Demo Video (Continuous Real-Browser 1080p Recording, 1m44s):**  
https://youtu.be/8KtepMVBdss  
*(Backup Direct Release MP4: https://github.com/ngominhtam1998/fiber-payflow/releases/download/v1.1.0/fiberstream_pay_quest3_demo.mp4)*

**Complete End-to-End User Journey Shown in the Video:**
- **0:00–0:18** — Live Nervos CKB Pudge Testnet L1 block/epoch telemetry (`https://testnet.ckb.dev/`) + explicit top-bar `LIVE vs SIMULATED` status pill.
- **0:18–0:35** — Real wire-level `HTTP 402 Payment Required` challenge -> BIP-350 Bech32m `fibt1...` invoice -> 42ms 3-hop Fiber HTLC settlement (`Alice -> Hub-Tokyo -> Hub-SG -> AI Gateway`) -> `SHA-256` preimage verification -> `HTTP 200 OK` streamed AI audit + 5x burst benchmark vs Stripe's $0.30 fee floor.
- **0:35–0:48** — Dec 9 Fiber Dev Log multi-asset rails: switching live to **`SUSD`** (Sapa USD testnet stablecoin, `susd.truthixify.dev`) and **`cWBTC`** (20 sats/prompt) with live channel graph updates and strict per-rail liquidity isolation.
- **0:48–0:59** — **Pay-Per-Second Metered Research Feed** (`0.0005 / sec` automatic HTTP-402 ticks) + instant Pause keeping 100% of unspent channel funds.
- **0:59–1:11** — **BTC-LN <-> Fiber Cross-Chain Hub (`CCH`)** `receive_btc` atomic swap quote sharing the identical `payment_hash`, plus the live **Bech32m Invoice Inspector** and **Fiber JSON-RPC Audit Log**.
- **1:11–1:30** — Cooperative **`shutdown_channel`** compressing all off-chain payments into 2 CKB L1 cells (`Conservation: VERIFIED ✓`) + full **Live vs. Simulated Transparency Matrix**.
- **1:30–1:44** — **`Connect Fiber v0.11.0-rc2 (fnn) & Hosted LSP`** modal with presets (`@peersyst/fiber-lsp-sdk` / `joii2020/fiber-lsp-sdk-ts` interoperability) and live **`Test JSON-RPC Probe`**.

**Explicit Disclosure of Live vs. Mocked/Simulated Steps:**
- **LIVE / Real:** Nervos CKB Pudge Testnet JSON-RPC (`https://testnet.ckb.dev/`, live tip block/epoch/fee stats), real wire-level `HTTP 402 -> HTTP 200` middleware (`server.mjs`), genuine BIP-350 Bech32m `fibt1...`/`fibb1...` multi-asset TLV invoice codec, real `SHA-256(preimage) === payment_hash` verification + `HTTP 409` replay protection, backward-fee Dijkstra TLC multi-hop router, strict channel conservation checks, and live JSON-RPC `node_info` endpoint probe (`POST /api/probe`).
- **Simulated / Mocked by Default (With Optional Live `fnn v0.11.0-rc2` & Hosted LSP Passthrough):** Because no shared public Fiber LSP is hosted during the hackathon, multi-hop channel balances and BTC-LN CCH swap quotes execute in our deterministic local Fiber JSON-RPC engine by default so judges can test zero-setup. Judges running a local `fnn v0.11.0-rc2` node or Hosted LSP can plug their endpoint URL into **"Connect fnn / LSP"** (or run `FIBER_RPC_URL=http://127.0.0.1:8227 FIBER_HOSTED_LSP_URL=http://127.0.0.1:8228 npm start`) to switch live. AI prompt responses in the demo workbench are deterministic domain templates so judges never hit third-party LLM API key walls.

---

## QUEST 3 — SUBTASK 3: Hosted Demo, Testing Instructions & Source Code (Copy-Paste Ready)

- **Hosted Interactive Product Interface (Zero Setup):** https://ngominhtam1998.github.io/fiber-payflow/
- **Public GitHub Repository (MIT, Zero External Dependencies, 22/22 Tests):** https://github.com/ngominhtam1998/fiber-payflow

### Step-by-Step Testing Instructions (Zero-Setup Browser Walkthrough — ~2 Minutes)
1. **Verify Live Nervos CKB Pudge L1 Telemetry:** Open https://ngominhtam1998.github.io/fiber-payflow/ and click the green `CKB Pudge #23,xxx,xxx · Epoch ... · Live` pill in the top bar to fetch a fresh live block header directly from `https://testnet.ckb.dev/`.
2. **Test Pay-Per-Prompt AI (`HTTP 402 -> Fiber HTLC -> HTTP 200`):** Click **`Pay & Stream Prompt (HTTP 402 -> Fiber)`**, watch the 3-step handshake and emerald HTLC pulse traverse `Alice -> Hub-Tokyo -> Hub-SG -> AI Gateway` in `42 ms`, then click **`Run 5x Burst Benchmark`** to compare Fiber routing fees against Stripe's `$0.30` minimum fee.
3. **Test Dec 9 Fiber Testnet Rails (`SUSD` & `cWBTC`):** Click **`SUSD · 0.0020`** (Sapa USD testnet rail, `susd.truthixify.dev`) and settle a prompt; then click **`cWBTC · 20 sats`** and settle a prompt. Verify each rail updates its own multi-hop topology without mutating other rails.
4. **Test Pay-Per-Second Research Feed:** Switch to the **`Pay-Per-Second Feed`** tab, click **`Start Metered Stream`**, observe automatic per-second HTTP-402 micro-settlements unlocking live research cards, then click **`Pause & Keep Unspent Balance`**.
5. **Test BTC-LN <-> Fiber CCH + Protocol Inspector:** Open **`BTC-LN <-> Fiber CCH`** and click **`Quote receive_btc`** to inspect the shared `payment_hash` and `wrapped_btc_type_script`; below, inspect the decoded BIP-350 Bech32m `fibt1...` payload in **Invoice Inspector** and live JSON-RPC calls in **Fiber JSON-RPC Audit Log**.
6. **Test Cooperative L1 Shutdown & Transparency Matrix:** Click **`shutdown_channel`** on `Alice -> Hub-Tokyo (LSP)` to view the green **CKB L1 Cooperative Settlement Receipt** (`Conservation: VERIFIED ✓`), then click the **`LIVE: Pudge L1 ... · SIM: Channel Graph`** pill in the header to jump directly to the **Live vs. Simulated Transparency Matrix**.
7. **Test `Fiber v0.11.0-rc2` & Hosted LSP Connection:** Click **`Connect fnn / LSP`** in the header, select **`v0.11.0-rc2 Hosted LSP (:8228)`** (or enter your own local `fnn v0.11.0-rc2` / Hosted LSP URL), and click **`Test JSON-RPC Probe`** to execute a live `node_info` check.

### Optional Local Wire-Level HTTP-402 & Automated Test Verification (Node.js 20+, Zero `npm install`)
```bash
git clone https://github.com/ngominhtam1998/fiber-payflow.git
cd fiber-payflow
npm test                                    # Runs all 22 automated tests (live Pudge RPC, Bech32m, SUSD/cWBTC, LSP probe, wire HTTP-402)
npm start                                   # Launches real wire HTTP-402 gateway at http://127.0.0.1:4750
# Optional live local fnn v0.11.0-rc2 + Hosted LSP passthrough:
FIBER_RPC_URL=http://127.0.0.1:8227 FIBER_HOSTED_LSP_URL=http://127.0.0.1:8228 npm start
```

---

## QUEST 3 — SUBTASK 4: What Works Now, Changes Since Quest 2 & What Comes Next (Copy-Paste Ready)

### What Works Now (`v1.1.0`, 22/22 Automated Tests Passing)
- **Live Nervos CKB Pudge L1 Telemetry (`src/ckb-rpc.mjs`):** Real JSON-RPC calls to `https://testnet.ckb.dev/` (`get_tip_header`, `get_tip_block_number`, `get_blockchain_info`, `get_fee_rate_statistics`) with automatic transient-timeout retry and RFC-0027 64-bit packed epoch decoding.
- **Wire-Level HTTP-402 ("Fiber-402/1.1") Gateway (`server.mjs` + `src/paywall.mjs`):** Genuine `HTTP 402 Payment Required` + `WWW-Authenticate: Fiber ...` responses, `SHA-256(preimage) === payment_hash` cryptographic proof enforcement, forged-preimage rejection (`402`), and spent-hash replay protection (`409 Conflict`).
- **Authentic Multi-Asset BIP-350 Bech32m Invoice Codec (`src/invoice.mjs`):** Encodes, decodes, and checksum-validates `fibt1...` / `fibb1...` / `fibd1...` TLV invoices across **`USDI`**, **`SUSD`**, **`cWBTC`**, and native **`CKB`**.
- **Backward-Fee Multi-Hop Dijkstra TLC Router & Conservation Engine (`src/router.mjs`, `src/fiber-engine.mjs`):** Exact backward fee compounding (`base_fee + ceil(amount * ppm / 1e6)`), monotonic onion TLC expiry deltas, automatic failover to `Hub-Frankfurt`, cooperative `shutdown_channel` compression receipts, and hard `local + remote === capacity` invariant enforcement.
- **Dual-Mode `fnn v0.11.0-rc2` & Hosted LSP Connector:** Live `POST /api/probe` JSON-RPC endpoint tester, presets for local `fnn v0.11.0-rc2` (`:8227`) and Hosted LSP (`:8228`), and exact `nervosnetwork/fiber` JSON-RPC 2.0 passthrough.

### Significant Upgrades Since Quest 2 (`v1.0.0` -> `v1.1.0`, Aligned with Dec 9 Fiber Dev Log `#1843`)
1. **Added `SUSD` (Sapa USD, `susd.truthixify.dev`) & `cWBTC` Testnet Rails:** Following the Dec 9 Fiber Dev Log replacing RUSD in testnet tutorials with `cWBTC` and introducing community developer `truthixify`'s `SUSD` faucet (500 SUSD + 500 SUSD inbound liquidity channel), we added full multi-asset invoice TLV resolution, isolated multi-hop channel graphs, pricing, and HTTP-402 settlement for `SUSD` and `cWBTC`.
2. **Added `Fiber v0.11.0-rc2` Hosted LSP Readiness & Live JSON-RPC Probe:** Upgraded the `Connect fnn / LSP` modal with `v0.11.0-rc2` Hosted LSP presets, `POST /api/probe` non-destructive `node_info` probing, and interoperability alignment with `@peersyst/fiber-lsp-sdk` and `joii2020/fiber-lsp-sdk-ts`.
3. **Radical Transparency UX (`LIVE vs SIMULATED` Pill & Retry Hardening):** Added a clickable header pill explicitly distinguishing live Pudge L1 RPC + wire HTTP-402/SHA-256 from the default simulated channel graph, hardened `ckbJsonRpc` with automatic retry after QA caught a transient Pudge RPC hiccup, expanded automated verification from 18 -> **22/22 passing tests**, and replaced slides with a 100% continuous live 1080p browser recording.

### Mocked / Incomplete Features (Clearly Identified)
- Multi-hop channel liquidity balances and BTC Lightning CCH swap quotes run in our deterministic simulator by default on the public GitHub Pages site (because no shared public Fiber LSP is hosted during the hackathon; live forwarding activates immediately when connected to a local `fnn v0.11.0-rc2` node).
- AI inference outputs in the public workbench use deterministic domain templates so judges can test without third-party LLM API keys.

### What Comes Next (Roadmap & Validation Plan)
1. **Month 1 (Developer SDK & Live Testnet LSP):** Publish `@fiberstream/402-middleware` (5-line Express / MCP server paywall) wired to a self-hosted `fnn v0.11.0-rc2` Hosted LSP using `@peersyst/fiber-lsp-sdk` / `joii2020/fiber-lsp-sdk-ts`, backed by real `SUSD` & `cWBTC` testnet channels and live streaming LLM providers (OpenRouter / local Ollama).
2. **Month 2–3 (Consumer Onboarding & Live CCH):** Integrate JoyID passkey CKB wallets with JIT inbound channel liquidity and live BTC Lightning <-> CKB Fiber CCH swaps; run closed-beta user tests with 15+ indie AI/MCP builders and SEA crypto research newsletters to validate per-prompt vs. per-second conversion uplift over $20/mo subscriptions.
3. **Month 4–6 (`Fibb` Mirana Mainnet Launch):** Open a public directory of Fiber-402 pay-as-you-go AI tools, MCP agent endpoints, and pay-per-article crypto media networks settling natively in `USDI` and `CKB` on Nervos mainnet.
