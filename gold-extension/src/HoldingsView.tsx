import { IconChevronRight, IconClock, IconPlus, IconReceipt, IconTrash } from "@tabler/icons-react";
import { useState } from "react";
import { positiveNumber, signed } from "./format";
import { validateTransactions, valueHoldings } from "./holdings";
import { SubHeader } from "./SubHeader";
import type { HoldingPosition, HoldingTransaction, Quote } from "./types";

const HOLDING_PRODUCTS = [
  { id: "jd_zs_accumulation", name: "京东金融浙商积存金", valuationQuoteId: "jd_zs_accumulation" },
  { id: "jd_ms_accumulation", name: "京东金融民生积存金", valuationQuoteId: "jd_ms_accumulation" },
  { id: "alipay_accumulation", name: "支付宝积存金", valuationQuoteId: "au9999", referenceLabel: "按 Au99.99 参考估值" },
] as const;

export function HoldingsView({ quotes, positions, transactions, onBack, onOpenDetail, onChangeTransactions }: {
  quotes: Quote[];
  positions: HoldingPosition[];
  transactions: HoldingTransaction[];
  onBack: () => void;
  onOpenDetail: (quoteId: string) => void;
  onChangeTransactions: (transactions: HoldingTransaction[]) => Promise<void>;
}) {
  const defaultProduct = HOLDING_PRODUCTS[0];
  const [showForm, setShowForm] = useState(transactions.length === 0);
  const [productId, setProductId] = useState<string>(defaultProduct.id);
  const [type, setType] = useState<"buy" | "sell">("buy");
  const [grams, setGrams] = useState("");
  const [price, setPrice] = useState(quotes.find((quote) => quote.id === defaultProduct.valuationQuoteId)?.price.toFixed(2) ?? "");
  const [formError, setFormError] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const selectedProduct = HOLDING_PRODUCTS.find((product) => product.id === productId) ?? defaultProduct;
  const selectedPosition = positions.find((position) => position.quoteId === productId);

  const totals = valueHoldings(positions, quotes);

  async function deleteTransaction(transaction: HoldingTransaction) {
    const next = transactions.filter((item) => item.id !== transaction.id);
    try {
      validateTransactions(next);
      if (!window.confirm(`确认删除这笔${transaction.quoteName}的${transaction.type === "buy" ? "买入" : "卖出"}记录？`)) return;
      await onChangeTransactions(next);
      setDeleteError(null);
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : "无法删除交易记录");
    }
  }

  function changeProduct(nextProductId: string) {
    setProductId(nextProductId);
    const product = HOLDING_PRODUCTS.find((item) => item.id === nextProductId);
    const quote = quotes.find((item) => item.id === product?.valuationQuoteId);
    setPrice(quote?.price.toFixed(2) ?? "");
    setFormError(null);
  }

  async function addTransaction() {
    const numericGrams = positiveNumber(grams);
    const numericPrice = positiveNumber(price);
    if (!numericGrams || !numericPrice) {
      setFormError("请输入有效的克数和成交价");
      return;
    }
    if (type === "sell" && numericGrams > (selectedPosition?.grams ?? 0) + 0.000001) {
      setFormError(`最多可卖出 ${(selectedPosition?.grams ?? 0).toFixed(4)} 克`);
      return;
    }
    const next = [...transactions, {
      id: crypto.randomUUID(),
      quoteId: selectedProduct.id,
      quoteName: selectedProduct.name,
      valuationQuoteId: selectedProduct.valuationQuoteId,
      type,
      grams: numericGrams,
      price: numericPrice,
      createdAt: Date.now(),
    } satisfies HoldingTransaction];
    try {
      await onChangeTransactions(next);
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "无法保存交易记录");
      return;
    }
    setDeleteError(null);
    setGrams("");
    setFormError(null);
    setShowForm(false);
  }

  return (
    <>
      <SubHeader title="持仓与收益" onBack={onBack} />
      <section className="content holdings-content">
        <div className="portfolio-card">
          <span className="eyebrow">持仓总市值</span>
          <strong>{formatCurrency(totals.marketValue)}</strong>
          {totals.marketValue === undefined && <p className="form-hint">部分持仓暂无有效报价，暂不计算总市值和盈亏</p>}
          <div className="portfolio-stats">
            <div><span>持仓成本</span><b>{formatCurrency(totals.cost)}</b></div>
            <div><span>浮动盈亏</span><b className={profitClass(totals.profit)}>{signedMoney(totals.profit)}</b></div>
            <div><span>收益率</span><b className={profitClass(totals.profit)}>{returnRate(totals.profit, totals.cost)}</b></div>
          </div>
        </div>

        <div className="section-heading">
          <div><strong>我的持仓</strong><span>{positions.length > 0 ? `${positions.length} 个产品` : "添加第一笔买入"}</span></div>
          <button className="mini-action" onClick={() => setShowForm((value) => !value)}><IconPlus size={15} />记一笔</button>
        </div>

        {showForm && (
          <div className="transaction-form">
            <div className="segmented">
              <button className={type === "buy" ? "active" : ""} onClick={() => { setType("buy"); setFormError(null); }}>买入</button>
              <button className={type === "sell" ? "active" : ""} onClick={() => { setType("sell"); setFormError(null); }}>卖出</button>
            </div>
            <select className="select-input" value={productId} onChange={(event) => changeProduct(event.target.value)}>
              {HOLDING_PRODUCTS.map((product) => <option key={product.id} value={product.id}>{product.name}</option>)}
            </select>
            {"referenceLabel" in selectedProduct && <p className="valuation-note">{selectedProduct.referenceLabel}</p>}
            <div className="transaction-inputs">
              <label><span>克数</span><input value={grams} inputMode="decimal" placeholder="0.0000" onChange={(event) => setGrams(event.target.value)} /><small>克</small></label>
              <label><span>成交价</span><input value={price} inputMode="decimal" placeholder="0.00" onChange={(event) => setPrice(event.target.value)} /><small>元/克</small></label>
            </div>
            {type === "sell" && <p className="form-hint">当前可卖出 {(selectedPosition?.grams ?? 0).toFixed(4)} 克</p>}
            {formError && <p className="form-error">{formError}</p>}
            <button className="primary-button" onClick={() => void addTransaction()}>保存{type === "buy" ? "买入" : "卖出"}记录</button>
          </div>
        )}

        {positions.length === 0 ? (
          !showForm && <div className="holding-empty"><IconReceipt size={25} /><strong>还没有持仓记录</strong><span>点击“记一笔”录入积存金买入</span></div>
        ) : (
          <div className="position-list">
            {totals.rows.map(({ position, quote, marketValue, profit }) => {
              const isAlipay = position.quoteId === "alipay_accumulation";
              return (
                <button className="position-card" key={position.quoteId} disabled={isAlipay || !quote} onClick={() => onOpenDetail(position.valuationQuoteId)}>
                  <div className="position-title"><strong>{position.quoteName}</strong>{isAlipay ? <span className="reference-badge">Au99.99 估值</span> : quote && <IconChevronRight size={16} />}</div>
                  <div className="position-value"><strong>{formatCurrency(marketValue)}</strong><span className={profitClass(profit)}>{profit === undefined ? "暂无有效报价" : `${signedMoney(profit)} · ${returnRate(profit, position.cost)}`}</span></div>
                  <div className="position-meta"><span>{position.grams.toFixed(4)} 克</span><span>成本 {position.averageCost.toFixed(2)}</span><span>{isAlipay ? "参考价" : "现价"} {quote?.price.toFixed(2) ?? "--"}</span></div>
                </button>
              );
            })}
          </div>
        )}

        <div className="section-heading transaction-heading">
          <div><strong>交易明细</strong><span>移动平均成本</span></div>
        </div>
        {deleteError && <p className="form-error" role="alert">{deleteError}</p>}
        <div className="transaction-list">
          {[...transactions].sort((a, b) => b.createdAt - a.createdAt).map((transaction) => (
            <div className="transaction-item" key={transaction.id}>
              <div className={`transaction-badge ${transaction.type}`}>{transaction.type === "buy" ? "买" : "卖"}</div>
              <div><strong>{transaction.quoteName}</strong><span><IconClock size={12} />{formatTransactionTime(transaction.createdAt)}</span></div>
              <div><strong>{transaction.grams.toFixed(4)} 克</strong><span>¥{transaction.price.toFixed(2)}/克</span></div>
              <button className="delete-button" aria-label="删除交易记录" onClick={() => void deleteTransaction(transaction)}><IconTrash size={16} /></button>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}

function returnRate(profit: number | undefined, cost: number): string {
  if (profit === undefined) return "--";
  return `${signed(cost > 0 ? profit / cost * 100 : 0)}%`;
}

function formatCurrency(value: number | undefined): string {
  if (value === undefined) return "--";
  return `¥${value.toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function signedMoney(value: number | undefined): string {
  if (value === undefined) return "--";
  return `${value >= 0 ? "+" : "-"}¥${Math.abs(value).toFixed(2)}`;
}

function profitClass(value: number | undefined): "profit-up" | "profit-down" | "profit-flat" {
  if (value === undefined) return "profit-flat";
  if (value > 0.005) return "profit-up";
  if (value < -0.005) return "profit-down";
  return "profit-flat";
}

function formatTransactionTime(timestamp: number): string {
  return new Intl.DateTimeFormat("zh-CN", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(timestamp);
}
