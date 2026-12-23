import type { HoldingPosition, HoldingTransaction, Quote } from "./types";

const EPSILON = 0.000001;

export function calculatePositions(transactions: HoldingTransaction[]): HoldingPosition[] {
  return replayTransactions(transactions).positions;
}

export function validateTransactions(transactions: HoldingTransaction[]): void {
  const { oversold } = replayTransactions(transactions);
  if (oversold) throw new Error(`${oversold} 的卖出克数超过当时持仓，请先检查交易记录`);
}

function replayTransactions(transactions: HoldingTransaction[]) {
  let oversold: string | undefined;
  const positions = new Map<string, HoldingPosition>();
  const ordered = [...transactions].sort((a, b) => a.createdAt - b.createdAt);

  for (const transaction of ordered) {
    const current = positions.get(transaction.quoteId) ?? {
      quoteId: transaction.quoteId,
      quoteName: transaction.quoteName,
      valuationQuoteId: transaction.valuationQuoteId ?? transaction.quoteId,
      grams: 0,
      cost: 0,
      averageCost: 0,
    };

    if (transaction.type === "buy") {
      current.valuationQuoteId = transaction.valuationQuoteId ?? transaction.quoteId;
      current.grams += transaction.grams;
      current.cost += transaction.grams * transaction.price;
    } else {
      // Still render legacy records, but reject changes that leave an invalid balance.
      if (transaction.grams > current.grams + EPSILON) oversold ??= transaction.quoteName;
      const soldGrams = Math.min(transaction.grams, current.grams);
      current.cost -= soldGrams * current.averageCost;
      current.grams -= soldGrams;
    }

    if (current.grams <= EPSILON) {
      current.grams = 0;
      current.cost = 0;
      current.averageCost = 0;
    } else {
      current.averageCost = current.cost / current.grams;
    }
    positions.set(transaction.quoteId, current);
  }

  return { positions: [...positions.values()].filter((position) => position.grams > EPSILON), oversold };
}

export function valueHoldings(positions: HoldingPosition[], quotes: Quote[]) {
  const rows = positions.map((position) => {
    const quote = quotes.find((item) => item.id === position.valuationQuoteId);
    const marketValue = quote ? position.grams * quote.price : undefined;
    const profit = marketValue === undefined ? undefined : marketValue - position.cost;
    return { position, quote, marketValue, profit };
  });
  const cost = positions.reduce((sum, position) => sum + position.cost, 0);
  const marketValue = rows.every((row) => row.marketValue !== undefined)
    ? rows.reduce((sum, row) => sum + row.marketValue!, 0)
    : undefined;
  const profit = marketValue === undefined ? undefined : marketValue - cost;
  return { rows, cost, marketValue, profit };
}
