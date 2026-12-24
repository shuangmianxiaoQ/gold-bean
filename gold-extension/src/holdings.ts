import type { HoldingPosition, HoldingTransaction, Quote } from "./types.ts";
import { valuationId } from "./catalog.ts";
import { chinaDayStart } from "./quoteMetrics.ts";

const EPSILON = 1e-8;

// Replay in execution order. Fees belong to buy cost or reduce sell proceeds.
function replay(transactions: HoldingTransaction[]) {
  const book = new Map<string, HoldingPosition>();
  let realized = 0;
  let invalid: string | undefined;
  for (const trade of [...transactions].sort((a, b) => a.createdAt - b.createdAt)) {
    const { quoteId, quoteName, grams, price, fee = 0 } = trade;
    const row = book.get(quoteId) ?? {
      quoteId,
      quoteName,
      valuationQuoteId: trade.valuationQuoteId ?? valuationId(quoteId),
      grams: 0,
      cost: 0,
      averageCost: 0,
    };
    if (!(grams > EPSILON && price > 0 && fee >= 0 && Number.isFinite(grams * price + fee))) {
      invalid ??= "请输入有效的克数、单价和手续费";
      continue;
    }
    if (trade.type === "buy") {
      row.cost += grams * price + fee;
      row.grams += grams;
    } else {
      if (grams > row.grams + EPSILON) {
        invalid ??= quoteName + "的卖出克数超过当时持仓，请检查交易顺序";
        continue;
      }
      if (fee > grams * price) invalid ??= "手续费不能超过卖出金额";
      realized += grams * (price - row.averageCost) - fee;
      row.cost -= grams * row.averageCost;
      row.grams -= grams;
    }
    if (row.grams < EPSILON) book.delete(quoteId);
    else {
      row.averageCost = row.cost / row.grams;
      book.set(quoteId, row);
    }
  }
  return { positions: [...book.values()], realized, invalid };
}

export function validateTransactions(transactions: HoldingTransaction[]) {
  const { invalid } = replay(transactions);
  if (invalid) throw new Error(invalid);
}
export function calculatePositions(transactions: HoldingTransaction[]) {
  return replay(transactions).positions;
}
export function valueHoldings(positions: HoldingPosition[], quotes: Quote[]) {
  const rows = positions.map((position) => {
    const quote = quotes.find((q) => q.id === position.valuationQuoteId);
    const marketValue = quote ? position.grams * quote.price : undefined;
    const profit = marketValue == null ? undefined : marketValue - position.cost;
    return { position, quote, marketValue, profit };
  });
  const cost = positions.reduce((sum, p) => sum + p.cost, 0);
  const marketValue = rows.some((row) => row.marketValue == null)
    ? undefined
    : rows.reduce((sum, row) => sum + (row.marketValue ?? 0), 0);
  return { rows, cost, marketValue, profit: marketValue == null ? undefined : marketValue - cost };
}

export function portfolio(transactions: HoldingTransaction[], quotes: Quote[], now = Date.now()) {
  const book = replay(transactions);
  const current = valueHoldings(book.positions, quotes);
  const weight = book.positions.reduce((sum, p) => sum + p.grams, 0);
  const total = current.profit == null ? undefined : current.profit + book.realized;

  // Subtract yesterday's cumulative P&L. This handles partial sales, fees and closed positions.
  const start = chinaDayStart(now);
  const opening = replay(transactions.filter((t) => t.createdAt < start));
  const prior = quotes.flatMap((q) =>
    q.yesterdayPrice && q.yesterdayPrice > 0 ? [{ ...q, price: q.yesterdayPrice }] : [],
  );
  const previous = valueHoldings(opening.positions, prior);
  const today =
    total == null || previous.profit == null ? undefined : total - opening.realized - previous.profit;
  return { ...book, ...current, weight, total, today, average: weight ? current.cost / weight : undefined };
}
