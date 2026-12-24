import { PHYSICAL } from "./catalog.ts";
import { chinaDayStart, DAY_MS } from "./quoteMetrics.ts";
import type { HistoryPoint, Quote, QuoteHistory } from "./types.ts";

export const MINUTE = 60_000;
export function interval(id: string, time: number, now: number) {
  if (PHYSICAL.includes(id)) return DAY_MS;
  return time < chinaDayStart(now) - 6 * DAY_MS ? 15 * MINUTE : MINUTE;
}

// Retain detail for the last seven calendar days. Older minute samples collapse
// into 15-minute buckets so the complete month fits in chrome.storage.local.
export function mergeHistory(local: QuoteHistory, incoming: QuoteHistory, now: number): QuoteHistory {
  const result: QuoteHistory = {};
  const cutoff = chinaDayStart(now) - 29 * DAY_MS;
  for (const id of new Set([...Object.keys(local), ...Object.keys(incoming)])) {
    const buckets = new Map<number, HistoryPoint>();
    for (const point of [...(local[id] ?? []), ...(incoming[id] ?? [])]) {
      if (
        !point ||
        !Number.isFinite(point.time) ||
        !Number.isFinite(point.price) ||
        point.price <= 0 ||
        point.time < cutoff ||
        point.time > now + 120000
      )
        continue;
      const step = interval(id, point.time, now);
      const time = step === DAY_MS ? chinaDayStart(point.time) : Math.floor(point.time / step) * step;
      buckets.set(time, { time, price: point.price });
    }
    result[id] = [...buckets.values()].sort((a, b) => a.time - b.time);
  }
  return result;
}

export function appendQuotes(local: QuoteHistory, quotes: Quote[], now: number) {
  const incoming = Object.fromEntries(
    quotes.map((q) => [q.id, [{ time: q.sourceTime ?? now, price: q.price }]]),
  );
  return mergeHistory(local, incoming, now);
}

export function movement(points: HistoryPoint[], quote: Quote) {
  if (!quote.sourceTime) return;
  const end = Math.floor(quote.sourceTime / MINUTE) * MINUTE;
  const window = points.filter((p) => p.time >= end - 5 * MINUTE && p.time <= end);
  if (window.length !== 6 || window[0].time !== end - 5 * MINUTE) return;
  return (quote.price / window[0].price - 1) * 100;
}
