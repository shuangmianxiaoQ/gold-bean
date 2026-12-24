import assert from "node:assert/strict";
import { evaluate, inQuietHours } from "../src/alerts.ts";
import { createBackupDocument, parseBackupDocument } from "../src/backup.ts";
import { ALIPAY, AU, MS, ZS, visibleIds } from "../src/catalog.ts";
import { mergeHistory, movement, MINUTE } from "../src/history.ts";
import { portfolio, validateTransactions } from "../src/holdings.ts";
import { chinaDayStart, DAY_MS, isFreshQuote } from "../src/quoteMetrics.ts";

const at = (clock) => Date.parse("2026-12-24T" + clock + ":00+08:00");
const now = at("14:32");
const buy = {
  id: "1",
  quoteId: ZS,
  quoteName: "浙商积存金",
  type: "buy",
  grams: 10,
  price: 759,
  fee: 10,
  createdAt: now - DAY_MS,
};
const sell = { ...buy, id: "2", type: "sell", grams: 4, price: 780, fee: 2, createdAt: now };
const quote = { id: ZS, price: 779, yesterdayPrice: 774, sourceTime: now, unit: "元/克" };
const book = portfolio([sell, buy], [quote], now);
assert.deepEqual(
  [book.weight, book.average, book.realized, book.profit, book.total, book.today],
  [6, 760, 78, 114, 192, 52],
);
const closed = portfolio([buy, { ...sell, grams: 10 }], [quote], now);
assert.deepEqual([closed.weight, closed.marketValue, closed.total, closed.today], [0, 0, 198, 58]);
assert.equal(portfolio([buy], [{ ...quote, yesterdayPrice: undefined }], now).today, undefined);
assert.equal(portfolio([{ ...buy, quoteId: ALIPAY }], [{ ...quote, id: AU }], now).profit, 190);
assert.throws(() => validateTransactions([buy, { ...sell, fee: 3200 }]), /手续费/);
assert.throws(() => validateTransactions([sell]), /超过当时持仓/);
const stale = { ...quote, id: MS, sourceTime: now - 3 * MINUTE };
const payload = { sources: { jdZheshang: { ok: true }, jdMinsheng: { ok: true } }, fetchedAt: now };
const fresh = [quote, stale].filter((q) => isFreshQuote(q, payload, now));
assert.deepEqual(fresh, [quote]);
const partial = portfolio([buy, { ...buy, id: "3", quoteId: MS }], fresh, now);
assert.equal(partial.marketValue, undefined);
assert.equal(partial.total, undefined);
assert.equal(partial.rows[0].profit, 190);

const pts = Array.from({ length: 6 }, (_, i) => ({
  time: now - (5 - i) * MINUTE,
  price: i === 5 ? 101 : 100,
}));
const tick = { ...quote, price: 101 };
assert.equal(movement(pts.slice(1), tick), undefined);
assert.equal(
  movement(
    pts.filter((_, i) => i !== 2),
    tick,
  ),
  undefined,
);
assert.equal(evaluate({ kind: "movement", threshold: 1 }, tick, undefined, pts).met, true);
assert.equal(
  evaluate({ kind: "costPercent", threshold: -5, direction: "below" }, { price: 722 }, book.positions[0], [])
    .met,
  true,
);
assert.equal(
  evaluate({ kind: "costPercent", threshold: -5, direction: "below" }, tick, undefined, []),
  undefined,
);
const quiet = { enabled: true, start: "23:00", end: "07:00" };
assert.deepEqual(
  ["22:59", "23:00", "00:00", "06:59", "07:00"].map((t) => inQuietHours(quiet, at(t))),
  [false, true, true, true, false],
);
assert.equal(inQuietHours({ ...quiet, start: "13:00", end: "16:00" }, now), true);

const start = chinaDayStart(now);
const history = mergeHistory(
  {
    [ZS]: [
      { time: start - 30 * DAY_MS, price: 99 },
      { time: start - 8 * DAY_MS + MINUTE, price: 100 },
      { time: start - 8 * DAY_MS + 2 * MINUTE, price: 101 },
      ...pts,
    ],
    gold_recycle: pts,
  },
  { [ZS]: [{ time: now + 500, price: 102 }] },
  now,
);
assert.equal(history[ZS].length, 7);
assert.deepEqual(history[ZS][0], { time: start - 8 * DAY_MS, price: 101 });
assert.equal(history[ZS].at(-1).price, 102);
assert.deepEqual(history.gold_recycle, [{ time: start, price: 101 }]);

const legacy = createBackupDocument(
  {
    settings: { badgeQuoteId: ZS, refreshInterval: 30, hiddenQuoteIds: [MS] },
    transactions: [{ ...buy, fee: undefined }],
    alerts: [],
  },
  "0.5.1",
);
const parse = (data) => parseBackupDocument(JSON.stringify(data)).data;
const restored = parse(legacy);
assert.equal(restored.settings.theme, "system");
assert.equal(portfolio(restored.transactions, [quote], now).average, 759);
const settings = { ...restored.settings, theme: "dark", quiet, watchOrder: [MS, AU, AU, ZS] };
assert.deepEqual(visibleIds(settings).slice(0, 2), [AU, ZS]);
const current = createBackupDocument({ settings, transactions: [buy, sell], alerts: [] }, "1.0.0");
assert.deepEqual(parse(current), current.data);
current.data.settings.quiet.start = "25:00";
assert.throws(() => parse(current), /格式错误/);
console.log("v1.0 portfolio, stale feeds, alerts, history and backup checks passed");
