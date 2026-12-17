#!/usr/bin/env node
import { readFileSync } from "node:fs";
import {
  analyzeOrderBook,
  fetchPublicOrderBook,
  normalizeLevels,
  type OrderBookSnapshot,
  type SupportedExchange,
} from "./index.js";

const SUPPORTED: SupportedExchange[] = ["mexc", "gateio", "kucoin", "bitget", "bybit"];

function printHelp(): void {
  console.log(`@marketxmaker/orderbook-check — Spot CEX Spread & Depth CLI

Usage:
  mxm-orderbook-check --exchange mexc --pair BTC/USDT [--band 2] [--json]
  mxm-orderbook-check --file sample-book.json [--band 2] [--json]

Options:
  --exchange <id>   Public exchange REST API (${SUPPORTED.join(", ")})
  --pair <symbol>   Spot pair such as BTC/USDT or ETH-USDT
  --file <path>     Local JSON order book snapshot ({ bids: [...], asks: [...] })
  --band <pct>      Depth band percentage around mid-price (default: 2)
  --json            Output machine-readable JSON
  -h, --help        Show help

Full 101-CEX cross-exchange audit & ST survival diagnostics:
  https://marketxmaker.com/audit`);
}

function getArg(args: string[], flag: string): string | undefined {
  const idx = args.indexOf(flag);
  if (idx !== -1 && idx + 1 < args.length) return args[idx + 1];
  return undefined;
}

function fmtUsd(value: number): string {
  return `$${value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function fmtPrice(value: number): string {
  if (value >= 100) return value.toFixed(2);
  if (value >= 1) return value.toFixed(4);
  return value.toFixed(6);
}

function loadSnapshotFromFile(filePath: string): OrderBookSnapshot {
  const raw = JSON.parse(readFileSync(filePath, "utf8")) as {
    exchange?: string;
    pair?: string;
    bids?: Array<[number | string, number | string] | { price: number; amount: number }>;
    asks?: Array<[number | string, number | string] | { price: number; amount: number }>;
  };

  const mapSide = (
    items: typeof raw.bids,
    side: "bid" | "ask"
  ) => {
    if (!Array.isArray(items)) return [];
    const tuples: Array<[number | string, number | string]> = items.map((entry) =>
      Array.isArray(entry) ? [entry[0], entry[1]] : [entry.price, entry.amount]
    );
    return normalizeLevels(tuples, side);
  };

  return {
    exchange: raw.exchange ?? "local-snapshot",
    pair: raw.pair ?? "UNKNOWN/USDT",
    bids: mapSide(raw.bids, "bid"),
    asks: mapSide(raw.asks, "ask"),
  };
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args.includes("-h") || args.includes("--help") || args.length === 0) {
    printHelp();
    process.exit(0);
  }

  const file = getArg(args, "--file");
  const exchange = getArg(args, "--exchange")?.toLowerCase() as SupportedExchange | undefined;
  const pair = getArg(args, "--pair");
  const band = Number(getArg(args, "--band") ?? "2");
  const asJson = args.includes("--json");

  let snapshot: OrderBookSnapshot;
  if (file) {
    snapshot = loadSnapshotFromFile(file);
  } else if (exchange && pair) {
    if (!SUPPORTED.includes(exchange)) {
      console.error(`Unsupported exchange "${exchange}". Supported: ${SUPPORTED.join(", ")}`);
      process.exit(1);
    }
    snapshot = await fetchPublicOrderBook(exchange, pair);
  } else {
    console.error("Provide either --file <path> or both --exchange <id> and --pair <BASE/QUOTE>.");
    process.exit(1);
  }

  const summary = analyzeOrderBook(snapshot, band);

  if (asJson) {
    console.log(
      JSON.stringify(
        {
          exchange: snapshot.exchange,
          pair: snapshot.pair,
          timestamp: snapshot.timestamp ?? null,
          summary,
          fullTerminalUrl: "https://marketxmaker.com/audit",
        },
        null,
        2
      )
    );
    return;
  }

  console.log(`\nMXM Order Book Check — ${snapshot.exchange ?? "spot"} (${snapshot.pair ?? "pair"})`);
  console.log("────────────────────────────────────────────────────────");
  console.log(`  Best Bid / Ask : ${fmtPrice(summary.bestBid)} / ${fmtPrice(summary.bestAsk)}`);
  console.log(`  Mid Price      : ${fmtPrice(summary.midPrice)}`);
  console.log(`  Spread         : ${summary.spreadPct.toFixed(4)}% (${summary.spreadBps.toFixed(2)} bps)`);
  console.log(`  +${summary.depthBandPct}% Ask Depth  : ${fmtUsd(summary.askDepthWithinBandUsd)} (${summary.askLevelsWithinBand} levels)`);
  console.log(`  -${summary.depthBandPct}% Bid Depth  : ${fmtUsd(summary.bidDepthWithinBandUsd)} (${summary.bidLevelsWithinBand} levels)`);
  console.log(`  Total ±${summary.depthBandPct}%     : ${fmtUsd(summary.totalDepthWithinBandUsd)}`);
  console.log("────────────────────────────────────────────────────────");
  console.log("Full 101-CEX diagnostics & listing survival audit: https://marketxmaker.com/audit\n");
}

main().catch((err: unknown) => {
  console.error("Error:", err instanceof Error ? err.message : String(err));
  process.exit(1);
});
