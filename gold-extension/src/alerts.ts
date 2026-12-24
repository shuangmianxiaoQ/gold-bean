import { labels } from "./catalog.ts";
import { amount, shortTime, signed } from "./format.ts";
import { movement } from "./history.ts";
import type { PriceAlert, Quote, HistoryPoint, QuietHours, HoldingPosition } from "./types.ts";

export function inQuietHours(hours: QuietHours | undefined, now: number) {
  if (!hours?.enabled) return false;
  const { start, end } = hours;
  if (start === end) return false;
  const time = shortTime(now);
  return start < end ? time >= start && time < end : time >= start || time < end;
}

export function alertTitle(alert: PriceAlert) {
  const name = labels[alert.quoteId] ?? alert.quoteName;
  const kind =
    alert.kind === "movement"
      ? "快速波动"
      : alert.kind === "costPercent"
        ? "成本涨跌"
        : alert.intent === "takeProfit"
          ? "止盈"
          : alert.intent === "buy"
            ? "买入"
            : "到价";
  return name + " · " + kind;
}

export function conditionText(alert: PriceAlert, unit: string) {
  if (alert.kind === "movement") return "5 分钟内涨跌达到 " + Number(alert.threshold.toFixed(3)) + "%";
  if (alert.kind === "costPercent")
    return (
      "相对成本" + (alert.direction === "above" ? "盈利 " : "亏损 ") + amount(Math.abs(alert.threshold)) + "%"
    );
  return (alert.direction === "above" ? "涨至 " : "跌至 ") + amount(alert.threshold) + " " + unit;
}

export function evaluate(
  alert: PriceAlert,
  quote: Quote,
  position: HoldingPosition | undefined,
  points: HistoryPoint[],
) {
  if (alert.kind === "movement") {
    const rate = movement(points, quote);
    if (rate == null) return;
    return {
      met: Math.abs(rate) + 1e-9 >= alert.threshold,
      message: "5 分钟内" + (rate > 0 ? "上涨 " : "下跌 ") + amount(Math.abs(rate)) + "%",
    };
  }
  if (alert.kind === "costPercent" && !position) return;
  const percent =
    alert.kind === "costPercent" && position ? (quote.price / position.averageCost - 1) * 100 : undefined;
  const value = percent ?? quote.price;
  const met = alert.direction === "above" ? value >= alert.threshold - 1e-9 : value <= alert.threshold + 1e-9;
  const message =
    percent != null
      ? "相对成本 " + signed(percent) + "%"
      : (alert.direction === "above" ? "涨至 " : "跌至 ") + amount(quote.price) + " " + quote.unit;
  return { met, message };
}
