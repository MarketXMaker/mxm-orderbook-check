export type SupportedExchange = "mexc" | "gateio" | "kucoin" | "bitget" | "bybit";

export interface OrderBookLevel {
  price: number;
  amount: number;
}

export interface OrderBookSnapshot {
  exchange?: string;
  pair?: string;
  bids: OrderBookLevel[];
  asks: OrderBookLevel[];
  timestamp?: string;
}

export interface OrderBookSummary {
  bestBid: number;
  bestAsk: number;
  midPrice: number;
  spreadAbs: number;
  spreadPct: number;
  spreadBps: number;
  depthBandPct: number;
  bidDepthWithinBandUsd: number;
  askDepthWithinBandUsd: number;
  totalDepthWithinBandUsd: number;
  bidLevelsWithinBand: number;
  askLevelsWithinBand: number;
  totalBidLevels: number;
  totalAskLevels: number;
}

/**
 * Normalizes raw `[price, amount]` tuples into sorted positive finite levels.
 */
export function normalizeLevels(
  raw: Array<[number | string, number | string]>,
  side: "bid" | "ask"
): OrderBookLevel[] {
  const parsed: OrderBookLevel[] = [];
  for (const row of raw) {
    if (!Array.isArray(row) || row.length < 2) continue;
    const price = Number(row[0]);
    const amount = Number(row[1]);
    if (Number.isFinite(price) && Number.isFinite(amount) && price > 0 && amount > 0) {
      parsed.push({ price, amount });
    }
  }
  parsed.sort((a, b) => (side === "bid" ? b.price - a.price : a.price - b.price));
  return parsed;
}

/**
 * Computes standard spot order-book spread and +/- depth band liquidity metrics.
 */
export function analyzeOrderBook(
  book: OrderBookSnapshot,
  depthBandPct = 2
): OrderBookSummary {
  if (!Number.isFinite(depthBandPct) || depthBandPct <= 0 || depthBandPct >= 100) {
    throw new Error("depthBandPct must be a finite number between 0 and 100.");
  }

  const bids = [...book.bids]
    .filter((l) => Number.isFinite(l.price) && Number.isFinite(l.amount) && l.price > 0 && l.amount > 0)
    .sort((a, b) => b.price - a.price);
  const asks = [...book.asks]
    .filter((l) => Number.isFinite(l.price) && Number.isFinite(l.amount) && l.price > 0 && l.amount > 0)
    .sort((a, b) => a.price - b.price);

  if (bids.length === 0 || asks.length === 0) {
    throw new Error("Order book must contain at least one valid bid and one valid ask level.");
  }

  const bestBid = bids[0].price;
  const bestAsk = asks[0].price;
  if (bestAsk < bestBid) {
    throw new Error(`Crossed order book detected (bestBid=${bestBid}, bestAsk=${bestAsk}).`);
  }

  const midPrice = (bestBid + bestAsk) / 2;
  const spreadAbs = bestAsk - bestBid;
  const spreadPct = midPrice > 0 ? (spreadAbs / midPrice) * 100 : 0;
  const spreadBps = spreadPct * 100;

  const minBidPrice = midPrice * (1 - depthBandPct / 100);
  const maxAskPrice = midPrice * (1 + depthBandPct / 100);

  let bidDepthWithinBandUsd = 0;
  let bidLevelsWithinBand = 0;
  for (const level of bids) {
    if (level.price < minBidPrice) break;
    bidDepthWithinBandUsd += level.price * level.amount;
    bidLevelsWithinBand += 1;
  }

  let askDepthWithinBandUsd = 0;
  let askLevelsWithinBand = 0;
  for (const level of asks) {
    if (level.price > maxAskPrice) break;
    askDepthWithinBandUsd += level.price * level.amount;
    askLevelsWithinBand += 1;
  }

  return {
    bestBid,
    bestAsk,
    midPrice,
    spreadAbs,
    spreadPct,
    spreadBps,
    depthBandPct,
    bidDepthWithinBandUsd,
    askDepthWithinBandUsd,
    totalDepthWithinBandUsd: bidDepthWithinBandUsd + askDepthWithinBandUsd,
    bidLevelsWithinBand,
    askLevelsWithinBand,
    totalBidLevels: bids.length,
    totalAskLevels: asks.length,
  };
}

/**
 * Parses pairs like "BTC/USDT", "BTC-USDT", or "BTC_USDT" into [base, quote].
 */
export function parseSpotPair(pair: string): [string, string] {
  const cleaned = pair.trim().toUpperCase().replace(/[_/]/g, "-");
  const parts = cleaned.split("-").filter(Boolean);
  if (parts.length !== 2) {
    throw new Error(`Invalid pair "${pair}". Expected format like BTC/USDT or BTC-USDT.`);
  }
  return [parts[0], parts[1]];
}

async function fetchJson<T>(url: string, timeoutMs = 8000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: "application/json", "User-Agent": "@marketxmaker/orderbook-check" },
    });
    if (!res.ok) {
      throw new Error(`Exchange API returned HTTP ${res.status} for ${url}`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fetches a live public spot order book directly from supported exchange REST APIs.
 */
export async function fetchPublicOrderBook(
  exchange: SupportedExchange,
  pair: string,
  limit = 100
): Promise<OrderBookSnapshot> {
  const [base, quote] = parseSpotPair(pair);
  const clampedLimit = Math.max(10, Math.min(200, Math.floor(limit)));
  const timestamp = new Date().toISOString();
  const displayPair = `${base}/${quote}`;

  switch (exchange) {
    case "mexc": {
      const symbol = `${base}${quote}`;
      const data = await fetchJson<{ bids: [string, string][]; asks: [string, string][] }>(
        `https://api.mexc.com/api/v3/depth?symbol=${symbol}&limit=${clampedLimit}`
      );
      return {
        exchange,
        pair: displayPair,
        bids: normalizeLevels(data.bids ?? [], "bid"),
        asks: normalizeLevels(data.asks ?? [], "ask"),
        timestamp,
      };
    }
    case "gateio": {
      const symbol = `${base}_${quote}`;
      const data = await fetchJson<{ bids: [string, string][]; asks: [string, string][] }>(
        `https://api.gateio.ws/api/v4/spot/order_book?currency_pair=${symbol}&limit=${clampedLimit}`
      );
      return {
        exchange,
        pair: displayPair,
        bids: normalizeLevels(data.bids ?? [], "bid"),
        asks: normalizeLevels(data.asks ?? [], "ask"),
        timestamp,
      };
    }
    case "kucoin": {
      const symbol = `${base}-${quote}`;
      const data = await fetchJson<{ data?: { bids: [string, string][]; asks: [string, string][] } }>(
        `https://api.kucoin.com/api/v1/market/orderbook/level2_100?symbol=${symbol}`
      );
      return {
        exchange,
        pair: displayPair,
        bids: normalizeLevels(data.data?.bids ?? [], "bid"),
        asks: normalizeLevels(data.data?.asks ?? [], "ask"),
        timestamp,
      };
    }
    case "bitget": {
      const symbol = `${base}${quote}`;
      const data = await fetchJson<{ data?: { bids: [string, string][]; asks: [string, string][] } }>(
        `https://api.bitget.com/api/v2/spot/market/orderbook?symbol=${symbol}&type=step0&limit=${clampedLimit}`
      );
      return {
        exchange,
        pair: displayPair,
        bids: normalizeLevels(data.data?.bids ?? [], "bid"),
        asks: normalizeLevels(data.data?.asks ?? [], "ask"),
        timestamp,
      };
    }
    case "bybit": {
      const symbol = `${base}${quote}`;
      const data = await fetchJson<{ result?: { b: [string, string][]; a: [string, string][] } }>(
        `https://api.bybit.com/v5/market/orderbook?category=spot&symbol=${symbol}&limit=${Math.min(200, clampedLimit)}`
      );
      return {
        exchange,
        pair: displayPair,
        bids: normalizeLevels(data.result?.b ?? [], "bid"),
        asks: normalizeLevels(data.result?.a ?? [], "ask"),
        timestamp,
      };
    }
  }
}
