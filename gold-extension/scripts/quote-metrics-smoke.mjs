import assert from "node:assert/strict";
import { getObservedDayRange, isFreshQuote, priceChange } from "../src/quoteMetrics.ts";

const now = Date.UTC(2026, 6, 29, 15 - 8, 0);
const points = [
  { time: Date.UTC(2026, 6, 28, 23 - 8, 59), price: 999 },
  { time: Date.UTC(2026, 6, 29, 9 - 8, 30), price: 4010.24 },
  { time: Date.UTC(2026, 6, 29, 11 - 8, 20), price: 4037.72 },
  { time: Date.UTC(2026, 6, 30, 0 - 8, 1), price: 1000 },
];

const range = getObservedDayRange(points, 4028.6, now);
if (range.high !== 4037.72) throw new Error(`Unexpected observed high: ${range.high}`);
if (range.low !== 4010.24) throw new Error(`Unexpected observed low: ${range.low}`);

const currentOnly = getObservedDayRange([], 4028.6, now);
if (currentOnly.high !== 4028.6 || currentOnly.low !== 4028.6) {
  throw new Error("Current price should seed an empty observed range");
}

console.log(JSON.stringify({ range, currentOnly }, null, 2));

const quote = { id: "jd_zs_accumulation", price: 799, sourceTime: now };
const payload = { fetchedAt: now, sources: { jdZheshang: { ok: true } } };
assert.ok(isFreshQuote(quote, payload, now));
assert.ok(!isFreshQuote({ ...quote, sourceTime: now - 180_000 }, payload, now));
assert.ok(!isFreshQuote(quote, { ...payload, stale: true, staleSources: ["jdZheshang"] }, now));
assert.ok(isFreshQuote(quote, { ...payload, stale: true, staleSources: ["exchangeRate"] }, now));
assert.equal(priceChange({ ...quote, yesterdayPrice: 790 }, 800).amount, 9);
assert.equal(priceChange(quote, 800).amount, -1);
assert.equal(priceChange(quote).amount, undefined);
