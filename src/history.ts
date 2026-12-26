const HISTORY_RETENTION_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1_000;
const MINUTE_MS = 60_000;
const CHINA_OFFSET_MS = 8 * 60 * MINUTE_MS;
// Leave the archived data from the former scheduled collector untouched.
const PASSIVE_HISTORY_START = Date.parse("2026-12-26T00:00:00+08:00");

interface HistoryQuote {
  id: string;
  price: number;
  sourceTime?: number;
}

interface HistoryRow {
  quote_id: string;
  sampled_at: number;
  price: number;
}

const minuteHistoryQuoteIds = [
  "jd_zs_accumulation",
  "jd_ms_accumulation",
  "au9999",
  "london_gold",
  "new_york_gold",
] as const;

const dailyHistoryQuoteIds = [
  "shuibei_gold",
  "retail_store_gold",
  "bank_investment_bar",
  "gold_recycle",
] as const;

const historyQuoteIds = [...minuteHistoryQuoteIds, ...dailyHistoryQuoteIds] as const;
const historyQuoteIdSet = new Set<string>(historyQuoteIds);
const dailyIds = new Set<string>(dailyHistoryQuoteIds);

function chinaDayStart(time: number) {
  return Math.floor((time + CHINA_OFFSET_MS) / DAY_MS) * DAY_MS - CHINA_OFFSET_MS;
}

// Only pass quotes fetched directly from upstream, before any cache fallback.
export async function recordHistory(db: D1Database, quotes: HistoryQuote[], now = Date.now()) {
  const values: (string | number)[] = [];
  const rows: string[] = [];
  for (const { id, price, sourceTime } of quotes) {
    if (!historyQuoteIdSet.has(id) || !Number.isFinite(price) || price <= 0) continue;
    if (!sourceTime || !Number.isSafeInteger(sourceTime) || sourceTime > now + 5_000) continue;
    const daily = dailyIds.has(id);
    if (daily ? chinaDayStart(sourceTime) !== chinaDayStart(now) : now - sourceTime > 2 * MINUTE_MS) continue;
    const time = daily ? chinaDayStart(sourceTime) : Math.floor(sourceTime / MINUTE_MS) * MINUTE_MS;
    if (time > now) continue;
    rows.push("(?, ?, ?, ?, ?)");
    values.push(id, time, price, sourceTime, daily ? "daily" : "minute");
  }
  if (!rows.length) return;

  // One atomic upsert for every eligible product. Late responses cannot undo a newer price.
  const write = db.prepare(`
    INSERT INTO quote_history (quote_id, sampled_at, price, source_time, granularity)
    VALUES ${rows.join(", ")}
    ON CONFLICT (quote_id, sampled_at) DO UPDATE SET
      price = excluded.price, source_time = excluded.source_time
    WHERE quote_history.source_time IS NULL OR excluded.source_time > quote_history.source_time
  `).bind(...values);

  const cutoff = now - HISTORY_RETENTION_DAYS * DAY_MS;
  if (cutoff <= PASSIVE_HISTORY_START) {
    await write.run();
    return;
  }
  // Bound catch-up after prolonged inactivity. The composite key supports the range lookup.
  const expire = db.prepare(`
    DELETE FROM quote_history WHERE (quote_id, sampled_at) IN (
      SELECT quote_id, sampled_at FROM quote_history
      WHERE quote_id IN (${historyQuoteIds.map(() => "?").join(", ")})
        AND sampled_at >= ? AND sampled_at < ?
      LIMIT 100
    )
  `).bind(...historyQuoteIds, PASSIVE_HISTORY_START, cutoff);
  await db.batch([write, expire]);
}

export async function historyResponse(url: URL, db: D1Database): Promise<Response> {
  const quoteId = url.searchParams.get("quoteId");
  if (quoteId && !historyQuoteIdSet.has(quoteId)) {
    return jsonResponse({ success: false, error: "Unknown quoteId" }, 400);
  }

  const daysValue = url.searchParams.get("days") ?? "7";
  if (!/^\d+$/.test(daysValue)) {
    return jsonResponse({ success: false, error: "days must be an integer from 1 to 7" }, 400);
  }
  const days = Number.parseInt(daysValue, 10);
  if (days < 1 || days > HISTORY_RETENTION_DAYS) {
    return jsonResponse({ success: false, error: "days must be an integer from 1 to 7" }, 400);
  }

  const ids = quoteId ? [quoteId] : [...historyQuoteIds];
  const to = Date.now();
  const from = to - days * DAY_MS;
  const placeholders = ids.map(() => "?").join(", ");
  const result = await db.prepare(`
    SELECT quote_id, sampled_at, price
    FROM quote_history
    WHERE quote_id IN (${placeholders}) AND sampled_at >= ?
    ORDER BY quote_id ASC, sampled_at ASC
  `).bind(...ids, from).all<HistoryRow>();
  const history: Record<string, Array<{ time: number; price: number }>> = Object.fromEntries(
    ids.map((id) => [id, []]),
  );
  for (const row of result.results) {
    history[row.quote_id]?.push({ time: row.sampled_at, price: row.price });
  }

  return jsonResponse({
    success: true,
    from,
    to,
    retentionDays: HISTORY_RETENTION_DAYS,
    history,
  }, 200, { "Cache-Control": "public, max-age=60" });
}

function jsonResponse(
  data: unknown,
  status = 200,
  extraHeaders: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      ...extraHeaders,
    },
  });
}
