import { useState } from "react";
import {
  IconAdjustmentsHorizontal,
  IconBell,
  IconCalculator,
  IconChevronDown,
  IconChevronRight,
  IconInfoCircle,
  IconScale,
  IconSettings,
} from "@tabler/icons-react";
import {
  AU,
  DOMESTIC,
  LONDON,
  MARKETS,
  MS,
  OUNCE,
  PHYSICAL,
  ZS,
  currency,
  labels,
  visibleIds,
} from "./catalog";
import { amount, color, formatTime, shortDate, shortTime, signed } from "./format";
import { chinaDayStart, priceChange } from "./quoteMetrics";
import type { Quote } from "./types";
import { TrendChart, timeRange, type Period } from "./TrendChart";
import { Brand, Empty, Eye, Header, LinkRow, Refresh, Segments } from "./ui";
import type { Model, ViewProps } from "./useGold";
import "./market.css";

function Change({ q, model, compact = false }: { q: Quote; model: Model; compact?: boolean }) {
  if (!model.live(q.id)) {
    const date = model.reopenAt && q.sourceTime ? shortDate(q.sourceTime) + " " : "";
    return (
      <small className={model.reopenAt ? "muted" : "warning"}>
        {compact ? "上次报价" : "上次报价 " + date + formatTime(q.sourceTime)}
      </small>
    );
  }
  const { amount: delta, daily } = priceChange(q, model.snapshot?.previousPrices[q.id]);
  const percent =
    q.changePercent ?? (q.yesterdayPrice && delta != null ? (delta / q.yesterdayPrice) * 100 : undefined);
  if (delta == null && percent == null) return <span>—</span>;
  return (
    <span className={"change " + color(delta ?? percent)} title={daily ? "较昨日" : "较上次刷新"}>
      {(!compact || percent == null) && signed(delta)}
      {percent != null && <span>{signed(percent)}%</span>}
      {(!compact || !daily) && <small>{daily ? "较昨" : "较上次"}</small>}
    </span>
  );
}

function Mini({ q, model }: { q: Quote; model: Model }) {
  const today = chinaDayStart(Date.now());
  const points = (model.history[q.id] ?? []).filter((p) => p.time >= today);
  return (
    <TrendChart
      mini
      points={points}
      falling={(q.changeAmount ?? q.price - (points[0]?.price ?? q.price)) < 0}
    />
  );
}

export function Home({ model }: ViewProps) {
  const [expanded, setExpanded] = useState(false);
  const [focus, setFocus] = useState("");
  const ids = visibleIds(model.settings);
  const markets = ids.filter((id) => MARKETS.includes(id));
  const retail = ids.filter((id) => PHYSICAL.includes(id));
  const first = markets.includes(focus) ? focus : markets[0];
  const q = model.quote(first);
  const { book, settings } = model;
  return (
    <>
      <Header
        title="金豆行情"
        action={
          <>
            <button className="icon" aria-label="金价换算" onClick={() => model.go("converter")}>
              <IconCalculator />
            </button>
            <button className="icon" aria-label="价格提醒" onClick={() => model.tab("alerts")}>
              <IconBell />
              {model.alerts.some((a) => a.enabled) && <i className="dot" />}
            </button>
            <button className="icon" aria-label="设置" onClick={() => model.go("settings")}>
              <IconSettings />
            </button>
          </>
        }
      >
        <Brand />
      </Header>
      <div className={markets.length > 4 ? "scroll home dense" : "scroll home"}>
        <div className="between">
          {first ? (
            <label className="picker strong">
              {labels[first]}
              <IconChevronDown size={19} />
              <select aria-label="切换主行情" value={first} onChange={(e) => setFocus(e.target.value)}>
                {markets.map((id) => (
                  <option key={id} value={id}>
                    {labels[id]}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <strong>行情</strong>
          )}
          <Refresh model={model} stale={Boolean(first && q && !model.live(first))} />
        </div>
        {q ? (
          <button className="hero" onClick={() => model.go("detail", first)}>
            <div>
              <small>{q.unit}</small>
              <div className="price">{amount(q.price)}</div>
              <Change q={q} model={model} />
            </div>
            <Mini q={q} model={model} />
          </button>
        ) : (
          <Empty>
            {!first ? "暂无自选行情" : model.busy ? "正在获取行情…" :
              model.reopenAt ? "暂无本地报价，点击右上角手动刷新" : "当前品种暂无报价"}
          </Empty>
        )}
        <div className="summary">
          <button onClick={() => model.tab("portfolio")}>
            <span>
              {book.referenceTime && book.marketValue != null && !settings.privacy ? (
                <>参考市值 <small className="summary-time">{shortDate(book.referenceTime)} {shortTime(book.referenceTime)}</small></>
              ) : "持仓市值"}
              <b>
                {settings.privacy ? "••••" : book.marketValue == null ? "—" : "¥" + amount(book.marketValue)}
              </b>
            </span>
            <span>
              今日收益
              <b className={settings.privacy ? "" : color(book.today)}>
                {settings.privacy ? "••••" : signed(book.today, "¥")}
              </b>
            </span>
          </button>
          <Eye model={model} />
          <button className="icon" aria-label="查看持仓" onClick={() => model.tab("portfolio")}>
            <IconChevronRight size={18} />
          </button>
        </div>
        <div className="between list-title">
          <h2>我的自选</h2>
          <button className="inline" onClick={() => model.go("watch")}>
            编辑 <IconAdjustmentsHorizontal size={19} />
          </button>
        </div>
        {markets
          .filter((id) => id !== first)
          .map((id) => {
            const item = model.quote(id);
            return (
              <button key={id} className="quote-row" onClick={() => model.go("detail", id)}>
                <strong>{labels[id]}</strong>
                {item ? (
                  <>
                    <Mini q={item} model={model} />
                    <b>
                      {currency(item) === "$" ? "$" : ""}
                      {amount(item.price)}
                    </b>
                    <Change q={item} model={model} compact />
                  </>
                ) : (
                  <small>暂无报价</small>
                )}
              </button>
            );
          })}
        {!!retail.length && (
          <>
            <button
              className="between retail"
              aria-expanded={expanded}
              onClick={() => setExpanded(!expanded)}
            >
              实物黄金
              <IconChevronRight className="disclosure-arrow" size={19} />
            </button>
            {expanded &&
              retail.map((id) => {
                const item = model.quote(id);
                return (
                  <LinkRow key={id} onClick={() => model.go("detail", id)}>
                    <strong>{labels[id]}</strong>
                    <small>{item?.sourceTime ? shortDate(item.sourceTime) : "日期未知"}</small>
                    <b>{amount(item?.price)}</b>
                  </LinkRow>
                );
              })}
          </>
        )}
        {model.error && <p className="warning">{model.error}，请点击右上角刷新</p>}
      </div>
    </>
  );
}

export function Detail({ model }: ViewProps) {
  const id = model.route.id!;
  const q = model.quote(id);
  const [selectedPeriod, setPeriod] = useState<Period>();
  const [cost, setCost] = useState(true);
  const [marks, setMarks] = useState(true);
  const [compare, setCompare] = useState("");
  if (!q)
    return (
      <>
        <Header title={labels[id]} back={model.back} />
        <Empty>
          该品种暂无报价
          <Refresh model={model} />
        </Empty>
      </>
    );
  const daily = q.category === "retail";
  const period = selectedPeriod ?? (daily ? "week" : "day");
  const range = timeRange(period, Date.now());
  const pointsFor = (key: string) =>
    (model.history[key] ?? []).filter((p) => p.time >= range[0] && p.time <= range[1]);
  const points = pointsFor(id);
  const other = pointsFor(compare);
  // Index comparison prices to the first common observation, independent of currency.
  const anchor = points.find((p) => p.time >= (other[0]?.time ?? Infinity));
  const peer = anchor && other.find((p) => p.time >= anchor.time);
  const comparison =
    anchor && peer
      ? other
          .filter((p) => p.time >= peer.time)
          .map((p) => ({ ...p, price: (p.price / peer.price) * anchor.price }))
      : undefined;
  const position = !model.settings.privacy && model.book.positions.find((p) => p.quoteId === id);
  const trades = model.settings.privacy
    ? []
    : model.transactions.filter(
        (t) => t.quoteId === id && t.createdAt >= range[0] && t.createdAt <= range[1],
      );
  const targets = model.alerts.filter(
    (a) => a.quoteId === id && a.enabled && (!a.kind || a.kind === "price"),
  );
  const guides = targets.map((a) => ({
    label: a.direction === "above" ? "目标" : "买入",
    price: a.threshold,
  }));
  if (cost && position) guides.push({ label: "成本", price: position.averageCost });
  const prices = points.map((p) => p.price);
  const official = period === "day" && q.high != null && q.low != null && model.live(id);
  const high = official ? q.high : prices.length ? Math.max(...prices) : undefined;
  const low = official ? q.low : prices.length ? Math.min(...prices) : undefined;
  const basis = official ? "今日" : period === "day" ? "今日采样" : "区间";
  return (
    <>
      <Header
        title={labels[id]}
        back={model.back}
        action={
          daily ? (
            <Refresh model={model} />
          ) : (
            <button className="icon" aria-label="价格提醒" onClick={() => model.tab("alerts")}>
              <IconBell />
            </button>
          )
        }
      />
      <div className="scroll detail">
        <div className="price">
          {amount(q.price)}
          <small>{q.unit}</small>
        </div>
        <div className="between">
          {daily ? (
            <span>每日报价 {q.sourceTime ? shortDate(q.sourceTime) : "日期未知"}</span>
          ) : (
            <Change q={q} model={model} />
          )}
          <small>{!daily && model.live(id) && formatTime(q.sourceTime)}</small>
        </div>
        <Segments<Period>
          underline
          items={
            daily
              ? [
                  ["week", "7日"],
                  ["month", "30日"],
                ]
              : [
                  ["hour", "1小时"],
                  ["day", "今日"],
                  ["week", "7日"],
                  ["month", "30日"],
                ]
          }
          value={period}
          onChange={setPeriod}
        />
        <TrendChart
          points={points}
          guides={guides}
          daily={daily}
          range={range}
          trades={marks ? trades : []}
          comparison={comparison}
        />
        <div className="stats">
          <span>
            {basis}最高<b>{amount(high)}</b>
          </span>
          <span>
            {basis}最低<b>{amount(low)}</b>
          </span>
        </div>
        {daily ? (
          <div className="samples">
            {q.aggregation && (
              <>
                <h3>{q.aggregation.sampleCount} 家样本 · 中位数</h3>
                {q.aggregation.samples.map((item) => (
                  <div className="line" key={item.name}>
                    {item.name}
                    <b>¥{amount(item.price)}</b>
                  </div>
                ))}
              </>
            )}
            <p>每日保留一个报价点，以标注日期为准。</p>
          </div>
        ) : (
          <>
            <div className="line options">
              <label>
                <input
                  type="checkbox"
                  disabled={model.settings.privacy}
                  checked={!model.settings.privacy && cost}
                  onChange={() => setCost(!cost)}
                />
                成本线
              </label>
              <label>
                <input
                  type="checkbox"
                  disabled={model.settings.privacy}
                  checked={!model.settings.privacy && marks}
                  onChange={() => setMarks(!marks)}
                />
                买卖点
              </label>
              <label className="picker accent">
                {compare ? labels[compare] : "对比 ＋"}
                <select aria-label="对比行情" value={compare} onChange={(e) => setCompare(e.target.value)}>
                  <option value="">取消对比</option>
                  {MARKETS.filter((key) => key !== id).map((key) => (
                    <option value={key} key={key}>
                      {labels[key]}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {model.settings.privacy && <small>显示金额后可查看成本线和买卖点</small>}
            {compare && (
              <small className="blue">
                {comparison ? "蓝线按相同起点折算，仅对比涨跌" : "暂无重叠的采样记录"}
              </small>
            )}
          </>
        )}
      </div>
      {!daily && (
        <footer>
          <button className="primary" onClick={() => model.go("alert", id)}>
            <IconBell size={20} />
            设置到价提醒
          </button>
        </footer>
      )}
    </>
  );
}

export function Spread({ model }: ViewProps) {
  const [base, setBase] = useState(AU);
  const [more, setMore] = useState(false);
  const a = model.live(ZS),
    b = model.live(MS);
  const diff = a && b ? a.price - b.price : undefined;
  const fx = model.snapshot?.exchangeRates?.usdCny;
  const london = model.live(LONDON);
  const baseline = model.live(base)?.price;
  return (
    <>
      <Header title="金价对比" action={<Refresh model={model} stale={diff == null} />}>
        <Brand />
      </Header>
      <div className="scroll spread">
        <div className="wave spread-top">
          <div className="inline">
            <IconScale size={22} />
            {diff == null
              ? "暂无同步报价"
              : diff === 0
                ? "浙商与民生报价相同"
                : "浙商比民生每克" + (diff > 0 ? "贵" : "便宜")}
          </div>
          <div className="price">{diff == null ? "—" : "¥" + amount(Math.abs(diff))}</div>
        </div>
        <div className="pair tinted">
          <span>
            浙商积存金 <b>{amount(a?.price)}</b>
          </span>
          <span>
            民生积存金 <b>{amount(b?.price)}</b>
          </span>
        </div>
        <div className="between benchmark">
          <h2>基准价</h2>
          <select aria-label="基准价" value={base} onChange={(e) => setBase(e.target.value)}>
            {DOMESTIC.map((id) => (
              <option key={id} value={id}>
                {labels[id]}　{amount(model.live(id)?.price)}
              </option>
            ))}
          </select>
        </div>
        <div className="spread-line muted">
          <span>品种</span>
          <span>元/克</span>
          <span>较基准</span>
        </div>
        {[
          ...DOMESTIC.filter((id) => id !== base),
          LONDON,
          "shuibei_gold",
          "gold_recycle",
          ...(more ? ["retail_store_gold", "bank_investment_bar"] : []),
        ].map((id) => {
          const item = PHYSICAL.includes(id) ? model.quote(id) : model.live(id);
          const value =
            id === LONDON ? (fx && london ? (london.price * fx) / OUNCE : undefined) : item?.price;
          const delta = value != null && baseline != null ? value - baseline : undefined;
          return (
            <button key={id} className="spread-line" onClick={() => model.go("detail", id)}>
              <span>
                {id === LONDON ? "伦敦金折算" : labels[id]}
                {item?.category === "retail" && item.sourceTime && (
                  <small> {shortDate(item.sourceTime)}</small>
                )}
              </span>
              <b>{amount(value)}</b>
              <b className={color(delta)}>{signed(delta)}</b>
            </button>
          );
        })}
        <div className="between spread-note">
          <p className="inline">
            <IconInfoCircle size={16} />
            不同渠道报价时间可能不同
            {model.snapshot?.staleSources?.includes("exchangeRate") ? "，汇率沿用缓存" : ""}
          </p>
          <button className="accent" aria-expanded={more} onClick={() => setMore(!more)}>
            {more ? "收起" : "更多实物"}
          </button>
        </div>
      </div>
    </>
  );
}
