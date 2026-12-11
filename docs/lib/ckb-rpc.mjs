/**
 * Nervos CKB Pudge Testnet JSON-RPC Client (Isomorphic: Node.js + Browser)
 * Connects directly to https://testnet.ckb.dev/ (CORS-enabled ACAO: *)
 */

export const DEFAULT_CKB_RPC_URL = 'https://testnet.ckb.dev/';
export const SHANNONS_PER_CKB = 100_000_000n;
export const USDI_DECIMALS = 6;
export const USDI_UNIT = 1_000_000n;
export const SUSD_DECIMALS = 6;
export const SUSD_UNIT = 1_000_000n;
export const CWBTC_DECIMALS = 8;
export const CWBTC_UNIT = 100_000_000n; // 1 cWBTC = 100,000,000 sats

/**
 * Decode Nervos CKB 64-bit packed epoch hex string.
 * Bit layout (from CKB RFC-0027):
 *   bits  0..23 (24 bits): epoch number
 *   bits 24..39 (16 bits): block index within epoch
 *   bits 40..55 (16 bits): epoch length in blocks
 */
export function decodeCkbEpoch(epochHex) {
  const val = BigInt(epochHex);
  const number = Number(val & 0xffffffn);
  const index = Number((val >> 24n) & 0xffffn);
  const length = Number((val >> 40n) & 0xffffn);
  const progressPct = length > 0 ? Number(((index / length) * 100).toFixed(1)) : 0;
  return { raw: epochHex, number, index, length, progressPct };
}

export function hexToNumber(hex) {
  if (typeof hex === 'number') return hex;
  if (typeof hex === 'bigint') return Number(hex);
  if (!hex || typeof hex !== 'string') return 0;
  return Number(BigInt(hex));
}

export function toHex(value) {
  const bi = typeof value === 'bigint' ? value : BigInt(value);
  if (bi < 0n) throw new Error('Hex value cannot be negative');
  return '0x' + bi.toString(16);
}

export function formatAssetAmount(baseUnits, asset = 'USDI') {
  const bi = typeof baseUnits === 'bigint' ? baseUnits : BigInt(baseUnits);
  if (asset === 'CKB') {
    const scaled = (bi + 5_000n) / 10_000n; // round to 4 decimals (1e4 shannons)
    const whole = scaled / 10_000n;
    const frac = (scaled % 10_000n).toString().padStart(4, '0');
    return `${whole.toLocaleString('en-US')}.${frac} CKB`;
  }
  if (asset === 'cWBTC') {
    const whole = bi / CWBTC_UNIT;
    const frac = (bi % CWBTC_UNIT).toString().padStart(8, '0');
    return `${whole.toLocaleString('en-US')}.${frac} cWBTC`;
  }
  if (asset === 'SATS' || asset === 'BTC') {
    return `${Number(bi).toLocaleString('en-US')} sats`;
  }
  const symbol = asset === 'SUSD' ? 'SUSD' : 'USDI';
  const scaled = (bi + 50n) / 100n; // round to 4 decimals (1e2 base units)
  const whole = scaled / 10_000n;
  const frac = (scaled % 10_000n).toString().padStart(4, '0');
  return `${whole.toLocaleString('en-US')}.${frac} ${symbol}`;
}

export async function ckbJsonRpc(method, params = [], rpcUrl = DEFAULT_CKB_RPC_URL, timeoutMs = 4500, retries = 2) {
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const started = Date.now();
    try {
      const res = await fetch(rpcUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: Date.now() % 1000000, jsonrpc: '2.0', method, params }),
        signal: controller.signal,
      });
      if (!res.ok) {
        throw new Error(`CKB RPC HTTP ${res.status} (${method})`);
      }
      const payload = await res.json();
      if (payload.error) {
        throw new Error(`CKB RPC Error ${payload.error.code}: ${payload.error.message}`);
      }
      return {
        result: payload.result,
        latencyMs: Date.now() - started,
        rpcUrl,
      };
    } catch (err) {
      lastErr = err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 400));
      }
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr;
}

export async function getTipHeader(rpcUrl = DEFAULT_CKB_RPC_URL) {
  return ckbJsonRpc('get_tip_header', [], rpcUrl);
}

export async function getTipBlockNumber(rpcUrl = DEFAULT_CKB_RPC_URL) {
  const res = await ckbJsonRpc('get_tip_block_number', [], rpcUrl);
  return {
    ...res,
    blockNumberHex: res.result,
    blockNumber: hexToNumber(res.result),
  };
}

export async function getBlockchainInfo(rpcUrl = DEFAULT_CKB_RPC_URL) {
  return ckbJsonRpc('get_blockchain_info', [], rpcUrl);
}

export async function fetchLiveCkbTelemetry(rpcUrl = DEFAULT_CKB_RPC_URL) {
  const started = Date.now();
  const [tipRes, infoRes, feeRes] = await Promise.all([
    getTipHeader(rpcUrl),
    getBlockchainInfo(rpcUrl),
    ckbJsonRpc('get_fee_rate_statistics', [], rpcUrl).catch(() => ({ result: null, latencyMs: 0 })),
  ]);

  const header = tipRes.result;
  const info = infoRes.result;
  const blockNumber = hexToNumber(header.number);
  const timestampMs = hexToNumber(header.timestamp);
  const epoch = decodeCkbEpoch(header.epoch);
  const meanFeeRate = feeRes.result?.mean ? hexToNumber(feeRes.result.mean) : 1000;

  return {
    live: true,
    rpcUrl,
    chain: info.chain || 'ckb_testnet',
    blockNumber,
    blockNumberHex: header.number,
    blockHash: header.hash,
    timestampMs,
    timestampIso: new Date(timestampMs).toISOString(),
    epoch,
    difficulty: info.difficulty,
    isInitialBlockDownload: Boolean(info.is_initial_block_download),
    meanFeeRateShannonsPerKB: meanFeeRate,
    latencyMs: Date.now() - started,
    fetchedAt: new Date().toISOString(),
    rawTipHeader: header,
  };
}
