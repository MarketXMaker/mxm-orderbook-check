# @marketxmaker/orderbook-check

Lightweight TypeScript CLI & utility for inspecting spot centralized exchange (CEX) **bid-ask spreads** and **±2% order-book depth** directly from public exchange REST APIs or local JSON snapshots.

> For cross-exchange scanning across 100+ CEXs, listing/delisting feeds, and full ST-survival diagnostics, visit the **[MXM Liquidity Audit Terminal](https://marketxmaker.com/audit)**.

---

## Features

- Zero external runtime dependencies (uses native Node.js 20+ `fetch`).
- Computes best bid/ask, mid-price, inside spread (% and bps), and cumulative ±N% quote liquidity depth.
- Supports direct public spot endpoints for `mexc`, `gateio`, `kucoin`, `bitget`, and `bybit`, plus offline JSON snapshots.
- Strictly read-only — no API keys or private credentials required.

## Quick Start

```bash
npm install
npm run build

# Run offline using the included sample order book
node dist/src/cli.js --file sample-book.json

# Query a live public order book directly from an exchange
node dist/src/cli.js --exchange mexc --pair BTC/USDT --band 2
```

### Sample Output

```text
MXM Order Book Check — sample-cex (TOKEN/USDT)
────────────────────────────────────────────────────────
  Best Bid / Ask : 0.998000 / 1.0020
  Mid Price      : 1.0000
  Spread         : 0.4000% (40.00 bps)
  +2% Ask Depth  : $22,047.10 (4 levels)
  -2% Bid Depth  : $22,246.40 (4 levels)
  Total ±2%     : $44,293.50
────────────────────────────────────────────────────────
Full 101-CEX diagnostics & listing survival audit: https://marketxmaker.com/audit
```

## Library Usage

```ts
import { analyzeOrderBook, fetchPublicOrderBook } from "@marketxmaker/orderbook-check";

const snapshot = await fetchPublicOrderBook("gateio", "ETH/USDT");
const metrics = analyzeOrderBook(snapshot, 2);

console.log(metrics.spreadBps, metrics.bidDepthWithinBandUsd, metrics.askDepthWithinBandUsd);
```

## Testing

```bash
npm test
```

## About MXM (Market X Maker)

- **Website:** [marketxmaker.com](https://marketxmaker.com)
- **Liquidity Audit:** [marketxmaker.com/audit](https://marketxmaker.com/audit)
- **Exchange Index:** [marketxmaker.com/exchanges](https://marketxmaker.com/exchanges)
- **Telegram:** [@MXM_official](https://t.me/MXM_official)

## License

MIT © 2026 MXM — Market X Maker
