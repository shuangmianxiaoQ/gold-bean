import type { GoldApiPayload, HistoryPoint, Quote } from "./types";

export interface ObservedPriceRange {
  high: number;
  low: number;
}

export function getObservedDayRange(
  points: HistoryPoint[],
  currentPrice: number,
  now = Date.now(),
): ObservedPriceRange {
  const start = chinaDayStart(now);
  const end = start + DAY_MS;

  const prices = points
    .filter((point) => point.time >= start && point.time < end)
    .map((point) => point.price)
    .filter((price) => Number.isFinite(price));

  if (Number.isFinite(currentPrice)) prices.push(currentPrice);

  return {
    high: Math.max(...prices),
    low: Math.min(...prices),
  };
}

export const DAY_MS = 86_400_000;
const CHINA_OFFSET_MS = 8 * 60 * 60_000;
const MAX_QUOTE_AGE_MS = 2 * 60_000;

export function chinaDayStart(time: number): number {
  return Math.floor((time + CHINA_OFFSET_MS) / DAY_MS) * DAY_MS - CHINA_OFFSET_MS;
}

// The API may fill individual failed feeds from its five-minute cache.
export function isFreshQuote(quote: Quote, payload: GoldApiPayload, now = Date.now()): boolean {
  const source = quote.id === "jd_zs_accumulation" ? "jdZheshang"
    : quote.id === "jd_ms_accumulation" ? "jdMinsheng" : "market";
  if (!Number.isFinite(quote.price) || quote.price <= 0 || !payload.sources?.[source]?.ok) return false;
  if (payload.staleSources?.includes(source) || (payload.stale && !payload.staleSources?.length)) return false;
  const time = quote.sourceTime;
  if (!time || time > now + MAX_QUOTE_AGE_MS) return false;
  if (quote.category === "retail") return chinaDayStart(time) === chinaDayStart(now);
  return now - time <= MAX_QUOTE_AGE_MS && now - payload.fetchedAt <= MAX_QUOTE_AGE_MS;
}

export function priceChange(quote: Quote, previous?: number) {
  const daily = quote.yesterdayPrice !== undefined || quote.changeAmount !== undefined;
  const amount = quote.changeAmount ?? (quote.yesterdayPrice !== undefined
    ? quote.price - quote.yesterdayPrice
    : previous === undefined ? undefined : quote.price - previous);
  const direction = !amount ? "flat" : amount > 0 ? "up" : "down";
  return { daily, amount, direction } as const;
}
