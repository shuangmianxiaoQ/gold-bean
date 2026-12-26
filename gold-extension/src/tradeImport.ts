import { PRODUCTS, labels, valuationId } from "./catalog.ts";
import { dateInput } from "./format.ts";
import type { HoldingTransaction } from "./types.ts";

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseTime(value: unknown, now: number) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2})?$/.test(value))
    throw new Error("time 请按北京时间填写，例如 2026-01-08 14:32 或 2026-01-08 14:32:16");
  const input = value.replace(" ", "T") + (value.length === 16 ? ":00" : "");
  const time = Date.parse(input + "+08:00");
  // Date.parse may silently turn February 30 into a day in March.
  if (!Number.isFinite(time) || time <= 0 || dateInput(time, true) !== input)
    throw new Error("time 不是有效的成交日期或时间");
  if (time > now) throw new Error("成交时间不能晚于现在");
  return time;
}

function parseTrade(row: unknown, quoteId: string, now: number): HoldingTransaction {
  if (!isObject(row)) throw new Error("每笔交易应为一个 JSON 对象");
  const { type, grams, price, fee = 0 } = row;
  if (row.platform !== undefined && row.platform !== labels[quoteId])
    throw new Error("平台不一致，请按平台分开导入");
  if (type !== "buy" && type !== "sell") throw new Error("type 只能是 buy 或 sell");
  if (typeof grams !== "number" || !Number.isFinite(grams) || grams <= 1e-8)
    throw new Error("grams 请填写有效的正数克重");
  if (typeof price !== "number" || !Number.isFinite(price) || price <= 0)
    throw new Error("price 请填写大于 0 的成交单价");
  if (typeof fee !== "number" || !Number.isFinite(fee) || fee < 0) throw new Error("fee 请填写非负数手续费");
  if (!Number.isFinite(grams * price + fee)) throw new Error("成交金额过大");
  if (type === "sell" && fee > grams * price) throw new Error("手续费不能超过卖出金额");
  return {
    id: crypto.randomUUID(),
    quoteId,
    quoteName: labels[quoteId],
    valuationQuoteId: valuationId(quoteId),
    type,
    createdAt: parseTime(row.time, now),
    grams,
    price,
    fee,
  };
}

function tradeKey(t: HoldingTransaction) {
  return JSON.stringify([t.quoteId, t.createdAt, t.type, t.grams, t.price, t.fee ?? 0]);
}

export function previewTrades(text: string, existing: HoldingTransaction[], now = Date.now()) {
  let data: unknown;
  try {
    data = JSON.parse(text.trim());
  } catch {
    throw new Error("无法解析 JSON，请检查引号、逗号和括号");
  }
  if (!isObject(data)) throw new Error("请提供包含 platform 和 transactions 的 JSON 对象");
  if (data.format === "gold-bean-backup") throw new Error("这是完整备份，请在「设置 → 数据备份」中导入");
  const quoteId = PRODUCTS.find((id) => labels[id] === data.platform);
  if (!quoteId) throw new Error("platform 请填写浙商积存金、民生积存金或支付宝积存金");
  if (!Array.isArray(data.transactions) || !data.transactions.length)
    throw new Error("transactions 里至少需要一笔交易");

  const saved = new Set(existing.map(tradeKey));
  const seen = new Set<string>();
  return data.transactions
    .map((row, index) => {
      try {
        const trade = parseTrade(row, quoteId, now);
        const key = tradeKey(trade);
        const duplicate = saved.has(key) ? "已有相同记录" : seen.has(key) ? "本批重复" : "";
        seen.add(key);
        return { trade, duplicate, selected: !duplicate };
      } catch (e) {
        throw new Error("第 " + (index + 1) + " 笔：" + (e instanceof Error ? e.message : "交易格式有误"));
      }
    })
    .sort((a, b) => a.trade.createdAt - b.trade.createdAt);
}
