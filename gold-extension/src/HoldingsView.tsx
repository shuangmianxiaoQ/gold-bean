import { useState } from "react";
import {
  IconAdjustmentsHorizontal,
  IconCalendarMonth,
  IconChevronRight,
  IconFileImport,
  IconInfoCircle,
  IconListDetails,
  IconPlus,
} from "@tabler/icons-react";
import { ALIPAY, PRODUCTS, labels, valuationId } from "./catalog";
import { amount, color, dateInput, formatTime, grams, message, shortDate, shortTime, signed } from "./format";
import { saveTransactions } from "./storage";
import type { HoldingTransaction, TransactionType } from "./types";
import type { ViewProps } from "./useGold";
import { Brand, Empty, Eye, Header, LinkRow, Segments } from "./ui";
import "./portfolio.css";

function EntryButton({ model }: ViewProps) {
  return (
    <button className="outline" onClick={() => model.go("trade")}>
      <IconPlus size={18} />
      记一笔
    </button>
  );
}
export function HoldingsView({ model }: ViewProps) {
  const { book, settings } = model;
  const hidden = settings.privacy;
  const showAllocation = !hidden && book.rows.length > 1;
  function metric(label: string, value?: number) {
    return (
      <span>
        {label}
        <b className={hidden ? "" : color(value)}>{hidden ? "••••" : signed(value)}</b>
      </span>
    );
  }
  const missing = book.marketValue == null;
  const referenceTime = book.referenceTime;
  return (
    <>
      <Header
        title="我的持仓"
        action={
          <>
            <Eye model={model} />
            <EntryButton model={model} />
          </>
        }
      >
        <Brand />
      </Header>
      <div className="scroll portfolio">
        <div className="wave balance">
          持仓市值（元）
          <div className="price">{hidden ? "••••" : amount(book.marketValue)}</div>
        </div>
        <div className="stats">
          {metric("今日收益", book.today)}
          {metric("累计收益", book.total)}
        </div>
        <div className="stats secondary">
          {metric("浮动盈亏", book.profit)}
          {metric("已实现", book.realized)}
        </div>
        {book.invalid && <p className="warning">{book.invalid}</p>}
        {(missing || referenceTime || book.today == null) && (
          <p className="quote-note">
            <IconInfoCircle size={16} />
            {missing
              ? "缺少有效报价，暂不汇总市值与盈亏"
              : referenceTime
                ? (book.referenceCount > 1 ? "参考估值 · 最早报价 " : "参考估值 · 上次报价 ") +
                  dateInput(referenceTime).replace("T", " ")
                : "缺少昨价，暂不计算今日收益"}
          </p>
        )}
        {book.weight > 0 ? (
          <>
            <details className="totals">
              <summary className="between weights">
                <span>
                  持有 <b>{hidden ? "••••" : grams(book.weight)}</b> 克
                </span>
                <span>
                  综合均价 <b>{hidden ? "••••" : amount(book.average)}</b> 元/克
                </span>
                <IconChevronRight className="disclosure-arrow" size={16} />
              </summary>
              {!hidden && (
                <div className="between breakdown">
                  <span>持仓成本 ¥{amount(book.cost)}</span>
                  <span>
                    收益率 {book.profit == null ? "—" : signed((book.profit / book.cost) * 100) + "%"}
                  </span>
                </div>
              )}
            </details>
            {showAllocation && (
              <div className="allocation" aria-label="克数占比">
                {book.rows.map(({ position }) => {
                  const percent = (position.grams / book.weight) * 100;
                  return (
                    <span
                      key={position.quoteId}
                      data-product={position.quoteId}
                      style={{ width: percent + "%" }}
                    >
                      {percent >= 12 && Math.round(percent) + "%"}
                    </span>
                  );
                })}
              </div>
            )}
            {showAllocation && (
              <div className="legend">
                {book.positions.map((p) => (
                  <span key={p.quoteId}>
                    <i data-product={p.quoteId} />
                    {labels[p.quoteId] ?? p.quoteName} {Math.round((p.grams / book.weight) * 100)}%
                  </span>
                ))}
              </div>
            )}
            <h2>平台持仓</h2>
            {book.rows.map(({ position: p, profit, marketValue, quote, referenceTime: asOf }) => (
              <details className="holding" key={p.quoteId}>
                <summary>
                  <span>
                    <i data-product={p.quoteId} />
                    {labels[p.quoteId] ?? p.quoteName}
                  </span>
                  <span>{hidden ? "••••" : grams(p.grams) + " 克"}</span>
                  <b className={hidden ? "" : color(profit)}>{hidden ? "••••" : signed(profit)}</b>
                </summary>
                {!hidden && (
                  <div className="holding-info">
                    <span>市值 {amount(marketValue)}</span>
                    <span>成本 {amount(p.averageCost)} 元/克</span>
                    <span>收益率 {profit == null ? "—" : signed((profit / p.cost) * 100) + "%"}</span>
                    <button className="accent" onClick={() => model.go("detail", p.valuationQuoteId)}>
                      {p.quoteId === ALIPAY ? "Au99.99 参考价" : asOf ? "上次报价" : "现价"} {amount(quote?.price)}
                      <IconChevronRight size={14} />
                    </button>
                    {asOf && (
                      <small className="holding-time">报价时间 {dateInput(asOf).replace("T", " ")}（北京时间）</small>
                    )}
                  </div>
                )}
              </details>
            ))}
            {book.rows.some((r) => r.position.quoteId === ALIPAY) && <small>支付宝按 Au99.99 参考估值</small>}
          </>
        ) : (
          <Empty>{model.transactions.length ? "已全部卖出" : "暂无持仓，可导入交易记录或手动记一笔"}</Empty>
        )}
        <LinkRow onClick={() => model.go("trades")}>
          <span className="inline"><IconListDetails size={19} />交易明细</span>
        </LinkRow>
        <LinkRow onClick={() => model.go("importTrades")}>
          <span className="inline"><IconFileImport size={19} />批量导入交易</span>
        </LinkRow>
      </div>
    </>
  );
}

export function Trades({ model }: ViewProps) {
  const months = [...new Set(model.transactions.map((t) => dateInput(t.createdAt).slice(0, 7)))]
    .sort()
    .reverse();
  const [month, setMonth] = useState(months[0] ?? "");
  const [product, setProduct] = useState("");
  const [type, setType] = useState("all");
  const rows = model.transactions
    .filter(
      (t) =>
        (!month || dateInput(t.createdAt).startsWith(month)) &&
        (!product || product === t.quoteId) &&
        (type === "all" || type === t.type),
    )
    .sort((a, b) => b.createdAt - a.createdAt);
  function weight(kind: TransactionType) {
    return grams(rows.filter((t) => t.type === kind).reduce((sum, t) => sum + t.grams, 0));
  }
  return (
    <>
      <Header title="交易明细" back={model.back} action={<EntryButton model={model} />} />
      <div className="scroll trades">
        <Segments
          items={[
            ["all", "全部"],
            ["buy", "买入"],
            ["sell", "卖出"],
          ]}
          value={type}
          onChange={setType}
        />
        <div className="between filters">
          <label>
            <IconCalendarMonth />
            <select aria-label="月份" value={month} onChange={(e) => setMonth(e.target.value)}>
              <option value="">全部月份</option>
              {months.map((v) => (
                <option key={v} value={v}>
                  {v.replace("-", " 年 ")} 月
                </option>
              ))}
            </select>
          </label>
          <label>
            <IconAdjustmentsHorizontal />
            <select aria-label="平台" value={product} onChange={(e) => setProduct(e.target.value)}>
              <option value="">全部平台</option>
              {PRODUCTS.map((id) => (
                <option key={id} value={id}>
                  {labels[id]}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="pair tinted">
          <span>
            买入 <b>{weight("buy")}</b> 克
          </span>
          <span>
            卖出 <b>{weight("sell")}</b> 克
          </span>
        </div>
        {rows.map((t) => (
          <button className="trade line" key={t.id} onClick={() => model.go("trade", t.quoteId, t.id)}>
            <b className={t.type === "buy" ? "up" : "down"}>{t.type === "buy" ? "买" : "卖"}</b>
            <span>
              <strong>{labels[t.quoteId] ?? t.quoteName}</strong>
              <small>
                {shortDate(t.createdAt)}　{t.createdAt % 60000 ? formatTime(t.createdAt) : shortTime(t.createdAt)}
              </small>
            </span>
            <span>
              <strong>{grams(t.grams)} 克</strong>
              <small>¥{amount(t.price)}/克</small>
            </span>
            <IconChevronRight size={17} />
          </button>
        ))}
        <p>共 {rows.length} 笔交易</p>
      </div>
    </>
  );
}

function editablePrice(value: number) {
  return Number(value.toFixed(2)) === value ? value.toFixed(2) : String(value);
}
export function TradeEditor({ model }: ViewProps) {
  const original = model.transactions.find((t) => t.id === model.route.edit);
  const [id, setId] = useState(original?.quoteId ?? PRODUCTS[0]);
  const [type, setType] = useState<TransactionType>(original?.type ?? "buy");
  const showSeconds = !!(original && original.createdAt % 60000);
  const [time, setTime] = useState(dateInput(original?.createdAt ?? Date.now(), showSeconds));
  const [weight, setWeight] = useState(original ? editablePrice(original.grams) : "");
  const [price, setPrice] = useState(
    original ? editablePrice(original.price) : (model.live(valuationId(id))?.price.toFixed(2) ?? ""),
  );
  const [fee, setFee] = useState(editablePrice(original?.fee ?? 0));
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const buy = type === "buy";
  const total = Number(weight) * Number(price) + (buy ? 1 : -1) * Number(fee);
  async function submit(remove = false) {
    if (saving) return;
    setSaving(true);
    try {
      const createdAt =
        original && time === dateInput(original.createdAt, showSeconds)
          ? original.createdAt
          : Date.parse(time + "+08:00");
      const trade: HoldingTransaction = {
        id: original?.id ?? crypto.randomUUID(),
        quoteId: id,
        quoteName: labels[id],
        valuationQuoteId: valuationId(id),
        type,
        createdAt,
        grams: Number(weight),
        price: Number(price),
        fee: Number(fee),
      };
      if (!remove && (!Number.isFinite(createdAt) || createdAt > Date.now() || createdAt <= 0))
        throw new Error("请检查成交时间，不能晚于现在");
      if (model.route.edit && !original) throw new Error("这笔交易已不存在，请返回刷新");
      if (remove && !confirm("确认删除这笔交易？")) return;
      const next = remove
        ? model.transactions.filter((t) => t.id !== original?.id)
        : original
          ? model.transactions.map((t) => (t.id === original.id ? trade : t))
          : [...model.transactions, trade];
      await saveTransactions(next);
      model.back();
    } catch (e) {
      setError(message(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <Header
        title={original ? "编辑交易" : "记一笔"}
        back={model.back}
        action={
          original && (
            <button className="danger" onClick={() => void submit(true)}>
              删除
            </button>
          )
        }
      />
      <div className="scroll edit-trade">
        <Segments<TransactionType>
          items={[
            ["buy", "买入"],
            ["sell", "卖出"],
          ]}
          value={type}
          onChange={setType}
        />
        <label className="line">
          交易平台
          <select
            value={id}
            onChange={(e) => {
              const next = e.target.value;
              setId(next);
              if (!original) setPrice(model.live(valuationId(next))?.price.toFixed(2) ?? "");
            }}
          >
            {PRODUCTS.map((key) => (
              <option key={key} value={key}>
                {labels[key]}
              </option>
            ))}
          </select>
        </label>
        <label className="line">
          成交时间
          <input
            title="北京时间"
            aria-label="成交时间"
            type="datetime-local"
            value={time}
            step={showSeconds ? 1 : 60}
            max={dateInput(Date.now(), showSeconds)}
            onChange={(e) => setTime(e.target.value)}
          />
        </label>
        <label className="line">
          {buy ? "买入" : "卖出"}克数
          <input
            type="number"
            step="any"
            min="0"
            placeholder="0.00"
            value={weight}
            onChange={(e) => setWeight(e.target.value)}
          />
          克
        </label>
        <label className="line">
          成交单价
          <input type="number" step="any" min="0" value={price} onChange={(e) => setPrice(e.target.value)} />
          元/克
        </label>
        <label className="line">
          手续费
          <input type="number" min="0" step="any" value={fee} onChange={(e) => setFee(e.target.value)} />元
        </label>
        <div className="tinted total">
          <div className="line">
            {buy ? "实际支出" : "实际收入"}
            <b>¥{amount(total)}</b>
          </div>
          <div className="line">
            {buy ? "含费成本" : "扣费单价"}
            <strong>{Number(weight) > 0 ? amount(total / Number(weight)) : "—"} 元/克</strong>
          </div>
        </div>
        {id === ALIPAY && <small>按 Au99.99 参考估值，请填入实际成交单价。</small>}
        {error && (
          <p role="alert" className="danger">
            {error}
          </p>
        )}
      </div>
      <footer>
        <button className="primary" disabled={saving} onClick={() => void submit()}>
          {original ? "保存修改" : "保存交易"}
        </button>
      </footer>
    </>
  );
}
