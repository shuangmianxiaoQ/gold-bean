import assert from "node:assert/strict";
import { previewTrades } from "../src/tradeImport.ts";
import { portfolio, validateTransactions } from "../src/holdings.ts";
import example from "../examples/zheshang-trades.json" with { type: "json" };
import { ALIPAY, AU, MS, ZS } from "../src/catalog.ts";
import { createBackupDocument, parseBackupDocument } from "../src/backup.ts";
import { DEFAULT_SETTINGS } from "../src/types.ts";

const [buy, sell] = example.transactions;
const now = Date.parse("2026-02-01T00:00:00+08:00");
const input = (transactions, platform = "浙商积存金") => JSON.stringify({ platform, transactions });
const review = (rows, existing = []) => previewTrades(input(rows), existing, now);
const [first, second] = review([sell, buy]);
assert.equal(first.trade.createdAt, Date.parse("2026-01-03T06:15:25Z"));
assert.equal(second.trade.createdAt, Date.parse("2026-01-03T06:16:00Z"));
assert.equal(first.trade.quoteId, ZS);
assert.equal(first.trade.price, 895.62);
assert.notEqual(first.trade.id, second.trade.id);
const trades = [first.trade, second.trade];
const book = portfolio(trades, [], now);
assert.ok(Math.abs(book.weight - 3.2368) < 1e-9);
assert.ok(Math.abs(book.realized - ((950 - 895.62 - 1.23 / 5.2368) * 2 - 2)) < 1e-9);
assert.throws(() => validateTransactions([second.trade]), /超过/);
assert.throws(() => validateTransactions([...trades, review([{ ...sell, grams: 4 }])[0].trade]), /超过/);
assert.deepEqual(
  review([buy, buy, sell]).map((r) => r.selected),
  [true, false, true],
);
assert.deepEqual(
  review([sell, buy], trades).map((r) => r.selected),
  [false, false],
);
assert.ok(review([{ ...buy, time: "2026-01-03 14:15:26" }], trades)[0].selected);
assert.equal(review([{ ...buy, fee: undefined }])[0].trade.fee, 0);
assert.equal(previewTrades(input([buy], "支付宝积存金"), [], now)[0].trade.valuationQuoteId, AU);
assert.equal(previewTrades(input([buy], "民生积存金"), trades, now)[0].trade.quoteId, MS);

for (const invalid of [
  { type: "买入" },
  { type: "BUY" },
  { time: "2025-02-29 10:00" },
  { time: "2025-01-10 24:00" },
  { time: "2026-02-01 00:00:01" },
  { time: "bad" },
  { price: 0 },
  { price: "895" },
  { grams: -1 },
  { fee: -1 },
  { fee: null },
  { type: "sell", fee: 5000 },
  { platform: "民生积存金" },
]) {
  assert.throws(() => review([buy, { ...buy, ...invalid }]), /第 2 笔/);
}
assert.throws(() => review([]), /至少/);
assert.throws(() => previewTrades("abc", []), /JSON/);
assert.throws(() => previewTrades(input([buy], "未知"), []), /platform/);
const backup = JSON.stringify(
  createBackupDocument({ transactions: trades, settings: DEFAULT_SETTINGS, alerts: [] }, "test"),
);
assert.throws(() => previewTrades(backup, []), /完整备份/);
assert.deepEqual(parseBackupDocument(backup).data.transactions, trades);
console.log("Trade import, duplicates, Beijing timestamps, accounting and backup round trip passed");
