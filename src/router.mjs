/**
 * Multi-Hop Fiber Payment Channel Graph & Dijkstra Min-Fee HTLC/TLC Router (Isomorphic)
 * Implements backward fee accumulation and onion TLC expiry deltas matching Fiber `build_router`.
 */

/**
 * Calculate forwarding fee for an intermediate hop.
 * fee = base_fee + ceil(amount * fee_rate_ppm / 1_000_000)
 */
export function computeHopFee(amountBigInt, feeRatePpm, baseFee = 1n) {
  const amt = typeof amountBigInt === 'bigint' ? amountBigInt : BigInt(amountBigInt);
  const ppm = BigInt(feeRatePpm);
  const prop = (amt * ppm + 999_999n) / 1_000_000n;
  return BigInt(baseFee) + prop;
}

/**
 * Find minimum-fee multi-hop route from sourcePubkey to targetPubkey for asset & amount.
 * Uses Dijkstra over directional edges where available liquidity >= required amount.
 */
export function findMinFeeRoute({
  nodes,
  channels,
  sourcePubkey,
  targetPubkey,
  amount,
  asset = 'USDI',
  finalTlcExpiryDeltaMs = 57_600_000, // 16 hours (Fiber minimum final_expiry_delta)
}) {
  const amt = typeof amount === 'bigint' ? amount : BigInt(amount);
  if (amt <= 0n) throw new Error('Route amount must be positive');
  if (sourcePubkey === targetPubkey) throw new Error('Source and target nodes cannot be identical');

  // Build directional adjacency list for matching asset & active channels
  const adj = new Map();
  for (const n of nodes) adj.set(n.pubkey, []);

  for (const ch of channels) {
    if (!ch.enabled || ch.state !== 'CHANNEL_READY') continue;
    if (ch.asset !== asset) continue;

    // Direction A -> B uses local_balance (node1 -> node2)
    if (adj.has(ch.node1) && ch.local_balance >= amt) {
      adj.get(ch.node1).push({
        from: ch.node1,
        to: ch.node2,
        channel_id: ch.channel_id,
        channel_outpoint: ch.channel_outpoint,
        available: ch.local_balance,
        fee_rate_ppm: ch.fee_rate_ppm ?? 1000,
        base_fee: BigInt(ch.base_fee ?? 1),
        tlc_expiry_delta_ms: ch.tlc_expiry_delta_ms ?? 86_400_000,
        latency_ms: ch.latency_ms ?? 14,
        direction: 'forward',
      });
    }
    // Direction B -> A uses remote_balance (node2 -> node1)
    if (adj.has(ch.node2) && ch.remote_balance >= amt) {
      adj.get(ch.node2).push({
        from: ch.node2,
        to: ch.node1,
        channel_id: ch.channel_id,
        channel_outpoint: ch.channel_outpoint,
        available: ch.remote_balance,
        fee_rate_ppm: ch.fee_rate_ppm ?? 1000,
        base_fee: BigInt(ch.base_fee ?? 1),
        tlc_expiry_delta_ms: ch.tlc_expiry_delta_ms ?? 86_400_000,
        latency_ms: ch.latency_ms ?? 14,
        direction: 'reverse',
      });
    }
  }

  // Run backward Dijkstra from targetPubkey -> sourcePubkey so exact compounded fees are known!
  // Build reverse adjacency for backward traversal
  const revAdj = new Map();
  for (const n of nodes) revAdj.set(n.pubkey, []);
  for (const [, edges] of adj.entries()) {
    for (const e of edges) {
      if (revAdj.has(e.to)) revAdj.get(e.to).push(e);
    }
  }

  const bestRequired = new Map(); // pubkey -> min total amount needed at this node to deliver `amt` to target
  const nextEdge = new Map();     // pubkey -> outgoing edge toward target
  const visited = new Set();

  bestRequired.set(targetPubkey, amt);

  while (true) {
    // Pick unvisited node with smallest bestRequired
    let current = null;
    let currentCost = null;
    for (const [pk, cost] of bestRequired.entries()) {
      if (visited.has(pk)) continue;
      if (currentCost === null || cost < currentCost) {
        current = pk;
        currentCost = cost;
      }
    }
    if (current === null) break;
    visited.add(current);
    if (current === sourcePubkey) break;

    const incomingEdges = revAdj.get(current) || [];
    for (const edge of incomingEdges) {
      if (visited.has(edge.from)) continue;
      // Only intermediate nodes charge forwarding fees (source never pays itself, target receives exact amt)
      const hopFee = current === targetPubkey ? 0n : computeHopFee(currentCost, edge.fee_rate_ppm, edge.base_fee);
      const requiredFromPrev = currentCost + hopFee;

      if (edge.available < requiredFromPrev) continue;

      const existing = bestRequired.get(edge.from);
      if (existing === undefined || requiredFromPrev < existing) {
        bestRequired.set(edge.from, requiredFromPrev);
        nextEdge.set(edge.from, { edge, hopFee, amountForwarded: currentCost, amountEntered: requiredFromPrev });
      }
    }
  }

  if (!nextEdge.has(sourcePubkey)) {
    throw new Error(
      `No ${asset} Fiber route with sufficient liquidity (${amt.toString()} base units) from source to gateway. Open or top up a channel first.`
    );
  }

  // Reconstruct ordered hops from source -> target
  const hops = [];
  let cursor = sourcePubkey;
  let totalLatencyMs = 0;
  const nodeMap = new Map(nodes.map((n) => [n.pubkey, n]));

  while (cursor !== targetPubkey) {
    const step = nextEdge.get(cursor);
    if (!step) break;
    hops.push(step);
    totalLatencyMs += step.edge.latency_ms;
    cursor = step.edge.to;
  }

  // Assign onion TLC expiry deltas backward from target
  let runningExpiry = finalTlcExpiryDeltaMs;
  const routeHops = new Array(hops.length);
  for (let i = hops.length - 1; i >= 0; i--) {
    const step = hops[i];
    const fromNode = nodeMap.get(step.edge.from);
    const toNode = nodeMap.get(step.edge.to);
    routeHops[i] = {
      hop_index: i + 1,
      from_pubkey: step.edge.from,
      from_alias: fromNode?.node_name || step.edge.from.slice(0, 10),
      to_pubkey: step.edge.to,
      to_alias: toNode?.node_name || step.edge.to.slice(0, 10),
      channel_id: step.edge.channel_id,
      channel_outpoint: step.edge.channel_outpoint,
      direction: step.edge.direction,
      amount: step.amountEntered,
      amount_hex: '0x' + step.amountEntered.toString(16),
      fee: step.hopFee,
      fee_hex: '0x' + step.hopFee.toString(16),
      tlc_expiry_delta_ms: runningExpiry,
      latency_ms: step.edge.latency_ms,
    };
    runningExpiry += step.edge.tlc_expiry_delta_ms;
  }

  const totalSent = bestRequired.get(sourcePubkey);
  const totalFee = totalSent - amt;

  return {
    asset,
    source_pubkey: sourcePubkey,
    target_pubkey: targetPubkey,
    delivered_amount: amt,
    total_sent: totalSent,
    total_fee: totalFee,
    total_fee_hex: '0x' + totalFee.toString(16),
    hop_count: routeHops.length,
    estimated_latency_ms: totalLatencyMs,
    path_aliases: [
      nodeMap.get(sourcePubkey)?.node_name || sourcePubkey.slice(0, 10),
      ...routeHops.map((h) => h.to_alias),
    ],
    hops: routeHops,
  };
}
