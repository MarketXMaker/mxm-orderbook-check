import test from "node:test";
import assert from "node:assert/strict";
import { analyzeOrderBook, normalizeLevels, parseSpotPair } from "../src/index.js";

test("parseSpotPair normalizes delimiters", () => {
  assert.deepEqual(parseSpotPair("btc/usdt"), ["BTC", "USDT"]);
  assert.deepEqual(parseSpotPair("eth_usdc"), ["ETH", "USDC"]);
  assert.deepEqual(parseSpotPair("SOL-USDT"), ["SOL", "USDT"]);
  assert.throws(() => parseSpotPair("BTCUSDT"));
});

test("analyzeOrderBook computes spread and +-2% depth accurately", () => {
  const summary = analyzeOrderBook(
    {
      bids: normalizeLevels(
        [
          ["0.99", "1000"],
          ["0.98", "2000"],
          ["0.95", "10000"], // outside -2%
        ],
        "bid"
      ),
      asks: normalizeLevels(
        [
          ["1.01", "1500"],
          ["1.02", "2000"],
          ["1.05", "10000"], // outside +2%
        ],
        "ask"
      ),
    },
    2
  );

  assert.equal(summary.bestBid, 0.99);
  assert.equal(summary.bestAsk, 1.01);
  assert.equal(summary.midPrice, 1);
  assert.ok(Math.abs(summary.spreadPct - 2) < 1e-9);
  assert.ok(Math.abs(summary.spreadBps - 200) < 1e-9);
  assert.equal(summary.bidLevelsWithinBand, 2);
  assert.equal(summary.askLevelsWithinBand, 2);
  assert.ok(Math.abs(summary.bidDepthWithinBandUsd - (0.99 * 1000 + 0.98 * 2000)) < 1e-9);
  assert.ok(Math.abs(summary.askDepthWithinBandUsd - (1.01 * 1500 + 1.02 * 2000)) < 1e-9);
});

test("analyzeOrderBook rejects empty or crossed books", () => {
  assert.throws(() => analyzeOrderBook({ bids: [], asks: [{ price: 1, amount: 1 }] }));
  assert.throws(() =>
    analyzeOrderBook({
      bids: [{ price: 1.05, amount: 10 }],
      asks: [{ price: 1.0, amount: 10 }],
    })
  );
});
