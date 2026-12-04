# CKBoost Submission Package — FiberStream Pay

- **Hackathon:** Show Me the Use Case: Fiber Network Product Hackathon (Nervos Community Catalyst)
- **Official Announcement:** https://talk.nervos.org/t/show-me-the-use-case-fiber-network-product-hackathon-announcement/11371
- **CKBoost Campaign URL:** https://ckboost.netlify.app/campaign/0x279c0e333974713deec12ddb210bb787ae07ae54b884cbc141d26fe9f03ca450
- **Submission Deadline:** Friday, 18 December 2026, 23:59 UTC
- **Prize Pool:** $20,000 USD-Pegged (1st $6,500 | 2nd $4,000 | 3rd $3,000 | 4th $2,000 | 5th $1,000 | 5× $500 Commendations | $1,000 Best Team) + up to $20 AI Tooling Allowance
- **Support Telegram:** https://t.me/+FpFa74ubID4xNzg0
- **Testnet Faucet (for CKBoost quests):** https://faucet.nervos.org/

---

## 1. Project Summary

**Project Name:** `FiberStream Pay`  
**Tagline:** *Per-Prompt AI API & Per-Second Research Metering powered by Nervos Fiber Network (`HTTP 402` + `USDI` RGB++ Channels + BTC Lightning `CCH`).*

**Summary (Ready to Paste):**  
FiberStream Pay is a pay-as-you-go micropayment gateway and consumer workbench built on Nervos CKB Fiber Network that replaces rigid $20/month SaaS subscriptions with sub-cent, sub-80ms off-chain payments. Using the HTTP `402 Payment Required` protocol paired with Fiber Network multi-asset channels (`USDI` RGB++/xUDT stablecoin and native `CKB`), end users and AI agents pay **$0.002 per AI prompt** or **$0.0005 per second** for metered deep research without creating accounts, entering credit cards, or suffering Stripe's $0.30 minimum fee floor. Every payment routes across a multi-hop Fiber channel graph via minimum-fee Dijkstra TLC routing, settles via a cryptographic SHA-256 preimage proof, supports Bitcoin Lightning cross-chain interoperability via Fiber Cross-Chain Hub (`receive_btc` / `send_btc`), and settles final net balances back to Nervos CKB Layer 1 via cooperative `shutdown_channel`.

---

## 2. Target Audience, Market Research, PMF & User Acquisition Strategy

### Target Audience (Two-Sided Wedge)
1. **Primary Supply (Merchants / Builders):** Independent AI wrapper developers, MCP (Model Context Protocol) tool creators, niche crypto/financial research newsletters, and API microservices that lose 85–95% of visitors at $20/mo Stripe subscription walls.
2. **Primary Demand (End Users & Agents):**
   - Global developers, students, and analysts in Southeast Asia, LATAM, and Africa who want occasional access to specialized AI tools & research (`$0.05–$0.50/day`) without credit card barriers or subscription fatigue.
   - Autonomous AI agents paying machine-to-machine for metered data & inference via `HTTP 402`.

### Market Research & Unit Economics Proof
- Traditional card processors (Stripe) charge **$0.30 + 2.9%**, creating a **15,003% fee overhead** on a `$0.002` API prompt — making true micropayments mathematically impossible on Web2 rails.
- Direct Layer 1 blockchain transactions introduce multi-second latency and state bloat per call.
- **Nervos Fiber Network** uniquely combines: (a) **~42ms multi-hop off-chain settlement**, (b) **native stablecoin channels (`USDI` / RGB++ xUDT)** eliminating price volatility for consumers, and (c) **BTC Lightning CCH bridging** so existing Bitcoin Lightning wallets can fund/pay Fiber merchants immediately.

### User Acquisition & Onboarding Strategy
1. **Developer Wedge (Zero-Friction Middleware):** Ship `fiber-402` as a 5-line drop-in HTTP-402 middleware for Node.js/Express and MCP servers — indie builders monetize any endpoint in 2 minutes with zero merchant KYC.
2. **Consumer Wedge (Zero-Seed Onboarding):** Integrate JoyID Passkey CKB wallets + hosted Fiber LSP inbound liquidity so end users top up once with `USDI` (or pay directly from existing BTC Lightning wallets via Fiber CCH) and spend across any FiberStream-enabled AI tool or newsletter.
3. **Ecosystem Distribution:** Launch initial pilot partnerships with Nervos CKB developer tools, Vietnamese/SEA AI builder communities, and crypto alpha newsletters willing to offer "Pay $0.01 to unlock this report" alongside their monthly tiers.

---

## 3. Team Name & Members

- **Team Name:** `FiberStream Solo Builder`
- **Member:** Ngo Minh Tam (`ngominhtam1998` · Full-Stack Protocol & Product Engineer)

---

## 4. Hosted Product Interface & Source Code Links

- **Live Hosted Product Interface (GitHub Pages):** https://ngominhtam1998.github.io/fiber-payflow/
- **Public GitHub Repository (MIT):** https://github.com/ngominhtam1998/fiber-payflow
- **Release Tag:** https://github.com/ngominhtam1998/fiber-payflow/releases/tag/v1.0.0

---

## 5. Technical Breakdown & Transparency Matrix (Live vs. Simulated)

### How FiberStream Pay Uses Nervos CKB & Fiber Network
1. **Live Nervos CKB Pudge Testnet Telemetry (`src/ckb-rpc.mjs`):** Connects directly to `https://testnet.ckb.dev/` via JSON-RPC (`get_tip_header`, `get_tip_block_number`, `get_blockchain_info`, `get_fee_rate_statistics`) and decodes CKB's 64-bit packed epoch bitfield in real time — directly from both `server.mjs` and the browser via CORS.
2. **Authentic BIP-350 Bech32m `fibt1...` Invoice Codec (`src/invoice.mjs`):** Encodes and decodes checksummed Fiber Testnet (`fibt1...`), Mainnet (`fibb1...`), and Devnet (`fibd1...`) TLV invoices including amount, `payment_hash`, expiry, payee pubkey, and `udt_type_script`.
3. **Backward-Fee Multi-Hop Dijkstra TLC Router (`src/router.mjs`):** Computes optimal minimum-fee routes across `Alice Wallet -> Hub-Tokyo (LSP) -> Hub-SG (Router) -> AI Gateway` with automatic failover to `Hub-Frankfurt (Alt)` when primary liquidity drops, accumulating per-hop forwarding fees (`base_fee + ceil(amount * ppm / 1e6)`) and monotonic onion TLC expiry deltas.
4. **Dual-Mode Fiber JSON-RPC Client & State Machine (`src/fiber-engine.mjs`):** Implements exact `nervosnetwork/fiber` (`fnn`) JSON-RPC 2.0 schemas: `node_info`, `open_channel`, `list_channels`, `shutdown_channel`, `new_invoice`, `parse_invoice`, `get_invoice`, `send_payment`, `get_payment`, `graph_nodes`, `graph_channels`, `receive_btc`, `send_btc`, and `get_cch_order`. Enforces strict channel balance conservation (`local_balance + remote_balance === funding_amount`) on every hop.
5. **Real HTTP-402 Paywall Server (`src/paywall.mjs` + `server.mjs`):** Serves real `HTTP 402 Payment Required` challenges with `WWW-Authenticate: Fiber ...` headers, verifies cryptographic `SHA-256(preimage) === payment_hash` proofs inside `Authorization: Fiber <hash>:<preimage>`, blocks forged preimages (`402`) and replay attacks (`409 Conflict`), and streams metered AI & research outputs upon settlement.

### Explicit What Is Working Live vs. Simulated (Required by Hackathon Rules)
- **Fully Working & Live:**
  - Live Nervos CKB Pudge Testnet L1 JSON-RPC telemetry (`https://testnet.ckb.dev/`)
  - Real BIP-350 Bech32m `fibt1...` invoice encoding/decoding and tamper detection
  - Real `SHA-256` preimage cryptographic verification & replay-attack protection
  - Real wire-level `HTTP 402 -> HTTP 200` Node.js gateway server (`server.mjs`)
  - Real backward-fee Dijkstra multi-hop TLC pathfinding & balance conservation engine
  - 18/18 passing automated verification tests (`npm test`)
- **Simulated by Default (With Live `fnn` RPC Passthrough Option):**
  - Because no shared public Fiber LSP service is provided during the hackathon, the hosted GitHub Pages demo runs our deterministic in-memory Fiber Channel & BTC-LN CCH simulator by default so judges can experience instant multi-hop micropayments with zero local node setup.
  - Judges running a local `nervosnetwork/fiber` (`fnn`) node can click **"Connect fnn RPC"** in the top bar (or launch `FIBER_RPC_URL=http://127.0.0.1:8227 npm start`) to forward all Fiber JSON-RPC calls live to their node.
  - AI inference responses in the demo workbench are deterministic domain templates so judges never hit external LLM API key walls.

---

## 6. Future Roadmap & Go-To-Market Strategy

- **Month 1 (Post-Hackathon):** Publish `@fiberstream/402-middleware` + live testnet Fiber LSP deployment with automated channel splicing and real LLM provider streaming proxy (OpenRouter / local Ollama).
- **Month 2–3:** Integrate JoyID passkey wallet onboarding, one-click USDI RGB++ channel top-up, and live BTC Lightning <-> Fiber CCH atomic swap settlement with real `fnn` testnet/mainnet nodes.
- **Month 4–6:** Launch creator & MCP-agent directory (`Fibb` Mirana mainnet), targeting 50+ indie AI tools and crypto research publishers switching from high-friction monthly subscriptions to per-call / per-second Fiber metering.

---

## 7. Video Demonstration Script (90-Second Walkthrough Guide)

1. **0:00–0:15 (Problem & Live Chain Proof):** Open `https://ngominhtam1998.github.io/fiber-payflow/` (or `http://127.0.0.1:4750/`), point to the live green `CKB Pudge #23,273,xxx` telemetry badge pulling live blocks from `https://testnet.ckb.dev/`. Explain why Stripe's $0.30 fee kills $0.002 AI micropayments.
2. **0:15–0:40 (Pay-Per-Prompt AI + 5x Burst):** Click **"Pay & Stream Prompt (HTTP 402 -> Fiber)"**, highlight the 3-step handshake (`HTTP 402 fibt1...` -> `42ms Multi-Hop HTLC` -> `SHA-256 Preimage -> HTTP 200`), then click **"Run 5x Burst Benchmark"** and show the live emerald HTLC pulse crossing `Alice -> Hub-Tokyo -> Hub-SG -> AI Gateway` while Stripe fee savings jump!
3. **0:40–0:58 (Pay-Per-Second Research Stream):** Switch to **Pay-Per-Second Feed**, click **Start Metered Stream**, let 3 seconds tick at `0.0005 USDI/s`, then click **Pause** — showing zero wasted subscription dollars.
4. **0:58–1:15 (BTC-LN CCH + Invoice & RPC Inspector):** Switch to **BTC-LN <-> Fiber CCH**, click **Quote receive_btc**, show shared `payment_hash` and `wrapped_btc_type_script`, and glance at the **Invoice Inspector (`fibt1...`)** + **Fiber JSON-RPC Audit Log**.
5. **1:15–1:30 (Cooperative Close to CKB L1 + Connect `fnn`):** Click **`shutdown_channel`**, show the **CKB L1 Cooperative Settlement Receipt** compressing all off-chain payments into 2 L1 cells with `Conservation: VERIFIED ✓`, and briefly open **"Connect fnn RPC"** showing live local Fiber node passthrough readiness!

---

## 8. AI Tooling Allowance Note

AI coding and research assistants were used during architecture planning, protocol spec verification against `nervosnetwork/fiber`, and automated test verification, with all code reviewed, tested (18/18 passing), and visually QA'd in headless Chrome. (Eligible to claim up to $20 AI tooling allowance if submitting invoice/receipt on CKBoost.)

---

## 9. Exact CKBoost Submission Checklist (Action Required by Manager/User)

1. Open CKBoost campaign page: `https://ckboost.netlify.app/campaign/0x279c0e333974713deec12ddb210bb787ae07ae54b884cbc141d26fe9f03ca450`
2. Connect CKB wallet (JoyID / MetaMask+CCC) and claim Pudge Testnet CKB from `https://faucet.nervos.org/` if required for CKBoost registration quests.
3. Complete Hackathon Registration quest on CKBoost.
4. Record & attach a 90-second video walkthrough (following Section 7 above) showing the live interface (`https://ngominhtam1998.github.io/fiber-payflow/` and/or local `npm start` on `:4750`).
5. Paste Sections 1–6 above into the CKBoost Final Submission form before **Friday 18 December 2026 23:59 UTC**.
