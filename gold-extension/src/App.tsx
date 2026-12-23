import {
  IconArrowDownRight,
  IconArrowUpRight,
  IconBell,
  IconBellPlus,
  IconCalculator,
  IconChevronRight,
  IconCoins,
  IconRefresh,
  IconSettings,
  IconTrash,
  IconTrendingUp,
  IconX,
} from "@tabler/icons-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  getAlerts,
  getHistory,
  getSettings,
  getSnapshot,
  getTransactions,
  saveAlerts,
  saveSettings,
  saveTransactions,
  STORAGE_KEYS,
} from "./storage";
import { ConverterView } from "./ConverterView";
import { HoldingsView } from "./HoldingsView";
import { SettingsView } from "./SettingsView";
import { SubHeader } from "./SubHeader";
import { formatTime, positiveNumber, relativeTime, signed } from "./format";
import { calculatePositions } from "./holdings";
import { chinaDayStart, getObservedDayRange, isFreshQuote, priceChange } from "./quoteMetrics";
import { TrendChart } from "./TrendChart";
import type {
  AlertDirection,
  AlertIntent,
  ExtensionSettings,
  HistoryPoint,
  HoldingPosition,
  HoldingTransaction,
  PriceAlert,
  Quote,
  QuoteCategory,
  QuoteHistory,
  QuoteSnapshot,
  RefreshResult,
} from "./types";
import { DEFAULT_SETTINGS, QUOTE_ORDER } from "./types";

type View = "list" | "detail" | "settings" | "alerts" | "holdings" | "converter";
type ChartPeriod = "day" | "week";

const categoryLabels: Record<QuoteCategory, string> = {
  accumulation: "积存金",
  domestic: "国内基准",
  international: "国际市场",
  retail: "实物参考",
};

export function App() {
  const [snapshot, setSnapshot] = useState<QuoteSnapshot | null>(null);
  const [history, setHistory] = useState<QuoteHistory>({});
  const [settings, setSettings] = useState<ExtensionSettings>(DEFAULT_SETTINGS);
  const [alerts, setAlerts] = useState<PriceAlert[]>([]);
  const [transactions, setTransactions] = useState<HoldingTransaction[]>([]);
  const [view, setView] = useState<View>("list");
  const [selectedQuoteId, setSelectedQuoteId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const refreshInFlight = useRef(false);

  const loadStorage = useCallback(async () => {
    const [storedSnapshot, storedHistory, storedSettings, storedAlerts, storedTransactions] = await Promise.all([
      getSnapshot(),
      getHistory(),
      getSettings(),
      getAlerts(),
      getTransactions(),
    ]);
    setSnapshot(storedSnapshot);
    setHistory(storedHistory);
    setSettings(storedSettings);
    setAlerts(storedAlerts);
    setTransactions(storedTransactions);
  }, []);

  const refresh = useCallback(async (force = false) => {
    if (refreshInFlight.current) return;
    refreshInFlight.current = true;
    setRefreshing(true);
    try {
      const result = await chrome.runtime.sendMessage({ type: "refreshQuotes", force }) as RefreshResult;
      if (!result?.ok) throw new Error(result?.error ?? "刷新失败");
      setError(null);
      if (result.snapshot) setSnapshot(result.snapshot);
    } catch (refreshError) {
      setError(refreshError instanceof Error ? refreshError.message : "刷新失败");
    } finally {
      refreshInFlight.current = false;
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadStorage().then(() => refresh());
    const listener = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area !== "local") return;
      if (changes[STORAGE_KEYS.snapshot]?.newValue) {
        setSnapshot(changes[STORAGE_KEYS.snapshot].newValue as QuoteSnapshot);
        setError(null);
      }
      if (changes[STORAGE_KEYS.history]?.newValue) setHistory(changes[STORAGE_KEYS.history].newValue as QuoteHistory);
      if (changes[STORAGE_KEYS.settings]?.newValue) setSettings(changes[STORAGE_KEYS.settings].newValue as ExtensionSettings);
      if (changes[STORAGE_KEYS.alerts]?.newValue) setAlerts(changes[STORAGE_KEYS.alerts].newValue as PriceAlert[]);
      if (changes[STORAGE_KEYS.transactions]?.newValue) setTransactions(changes[STORAGE_KEYS.transactions].newValue as HoldingTransaction[]);
    };
    chrome.storage.onChanged.addListener(listener);
    return () => chrome.storage.onChanged.removeListener(listener);
  }, [loadStorage, refresh]);

  useEffect(() => {
    const timer = window.setInterval(() => void refresh(), settings.refreshInterval * 1_000);
    return () => window.clearInterval(timer);
  }, [refresh, settings.refreshInterval]);

  const quotes = useMemo(() => {
    const quoteMap = new Map(snapshot?.quotes.map((quote) => [quote.id, quote]) ?? []);
    return QUOTE_ORDER.map((id) => quoteMap.get(id)).filter((quote): quote is Quote => Boolean(quote));
  }, [snapshot]);

  const freshQuotes = snapshot && !error ? quotes.filter((quote) => isFreshQuote(quote, snapshot)) : [];
  const selectedQuote = quotes.find((quote) => quote.id === selectedQuoteId) ?? null;
  const positions = useMemo(() => calculatePositions(transactions), [transactions]);

  function openDetail(quoteId: string) {
    setSelectedQuoteId(quoteId);
    setView("detail");
  }

  return (
    <main className="app-shell">
      {view === "list" && (
        <ListView
          snapshot={snapshot}
          quotes={quotes}
          settings={settings}
          alerts={alerts}
          refreshing={refreshing}
          error={error}
          onRefresh={() => void refresh(true)}
          onOpenDetail={openDetail}
          onOpenSettings={() => setView("settings")}
          onOpenAlerts={() => setView("alerts")}
          onOpenHoldings={() => setView("holdings")}
          onOpenConverter={() => setView("converter")}
        />
      )}
      {view === "detail" && !selectedQuote && (
        <>
          <SubHeader title="行情详情" onBack={() => setView("list")} />
          <div className="empty-state">该品种暂无报价，请稍后刷新</div>
        </>
      )}
      {view === "detail" && selectedQuote && (
        <DetailView
          quote={selectedQuote}
          snapshot={snapshot}
          points={history[selectedQuote.id] ?? []}
          alerts={alerts.filter((alert) => alert.quoteId === selectedQuote.id)}
          position={positions.find((position) => position.quoteId === selectedQuote.id)}
          onBack={() => setView("list")}
          onSaveAlert={async (alert) => {
            const updated = [...alerts, alert];
            setAlerts(updated);
            await saveAlerts(updated);
          }}
        />
      )}
      {view === "settings" && (
        <SettingsView
          quotes={quotes}
          settings={settings}
          onBack={() => setView("list")}
          onChange={async (nextSettings) => {
            setSettings(nextSettings);
            await saveSettings(nextSettings);
          }}
          onRestored={loadStorage}
        />
      )}
      {view === "alerts" && (
        <AlertsView
          alerts={alerts}
          onBack={() => setView("list")}
          onChange={async (nextAlerts) => {
            setAlerts(nextAlerts);
            await saveAlerts(nextAlerts);
          }}
        />
      )}
      {view === "holdings" && (
        <HoldingsView
          quotes={freshQuotes}
          positions={positions}
          transactions={transactions}
          onBack={() => setView("list")}
          onOpenDetail={openDetail}
          onChangeTransactions={saveTransactions}
        />
      )}
      {view === "converter" && (
        <ConverterView snapshot={snapshot} quotes={freshQuotes} onBack={() => setView("list")} />
      )}
    </main>
  );
}

interface ListViewProps {
  snapshot: QuoteSnapshot | null;
  quotes: Quote[];
  settings: ExtensionSettings;
  alerts: PriceAlert[];
  refreshing: boolean;
  error: string | null;
  onRefresh: () => void;
  onOpenDetail: (quoteId: string) => void;
  onOpenSettings: () => void;
  onOpenAlerts: () => void;
  onOpenHoldings: () => void;
  onOpenConverter: () => void;
}

function ListView(props: ListViewProps) {
  const visibleQuotes = props.quotes.filter((quote) => !props.settings.hiddenQuoteIds.includes(quote.id));
  const incomplete = props.snapshot !== null && props.quotes.length < QUOTE_ORDER.length;
  const { snapshot } = props;
  const delayed = snapshot !== null && (snapshot.stale || props.quotes.some(
    (quote) => quote.category !== "retail" && !isFreshQuote(quote, snapshot),
  ));
  const focusIds = ["jd_zs_accumulation", "london_gold"];
  const focusQuotes = focusIds.map((id) => visibleQuotes.find((quote) => quote.id === id)).filter((quote): quote is Quote => Boolean(quote));
  const grouped = (["accumulation", "domestic", "international", "retail"] as QuoteCategory[])
    .map((category) => ({ category, quotes: visibleQuotes.filter((quote) => quote.category === category && !focusIds.includes(quote.id)) }))
    .filter((group) => group.quotes.length > 0);

  return (
    <>
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark">Au</div>
          <div>
            <strong>金豆行情</strong>
            <span>Gold pulse</span>
          </div>
        </div>
        <div className="topbar-actions">
          <button className="icon-button" onClick={props.onOpenConverter} aria-label="金价换算">
            <IconCalculator size={18} />
          </button>
          <button className="icon-button" onClick={props.onOpenHoldings} aria-label="持仓与收益">
            <IconCoins size={18} />
          </button>
          <button className="icon-button" onClick={props.onOpenAlerts} aria-label="到价提醒">
            <IconBell size={18} />
            {props.alerts.filter((alert) => alert.enabled).length > 0 && <i className="notification-dot" />}
          </button>
          <button className="icon-button" onClick={props.onOpenSettings} aria-label="设置">
            <IconSettings size={18} />
          </button>
        </div>
      </header>

      <section className="content list-content">
        {focusQuotes.length > 0 && (
          <div className="focus-grid">
            {focusQuotes.map((quote) => (
              <FocusCard key={quote.id} quote={quote} snapshot={props.snapshot} onClick={() => props.onOpenDetail(quote.id)} />
            ))}
          </div>
        )}
        {visibleQuotes.length === 0 && (
          <div className="empty-state">
            {props.quotes.length ? "行情已全部隐藏，可在设置中恢复" : props.error ? "行情暂不可用" : "正在获取行情…"}
          </div>
        )}

        {grouped.map((group) => (
          <section className="quote-section" key={group.category}>
            <div className="section-title">
              <span>{categoryLabels[group.category]}</span>
            </div>
            <div className="quote-list">
              {group.quotes.map((quote) => (
                <QuoteRow
                  key={quote.id}
                  quote={quote}
                  snapshot={props.snapshot}
                  onClick={() => props.onOpenDetail(quote.id)}
                />
              ))}
            </div>
          </section>
        ))}
      </section>

      <footer className="statusbar">
        <div className={`status-indicator ${props.error ? "error" : delayed || incomplete ? "stale" : ""}`} />
        <span>{statusText(props.snapshot, props.error, incomplete, delayed)}</span>
        <button className="refresh-button" onClick={props.onRefresh} disabled={props.refreshing}>
          <IconRefresh size={15} className={props.refreshing ? "spin" : ""} />
          {props.refreshing ? "刷新中" : `${props.settings.refreshInterval}秒`}
        </button>
      </footer>
    </>
  );
}

function FocusCard({ quote, snapshot, onClick }: { quote: Quote; snapshot: QuoteSnapshot | null; onClick: () => void }) {
  const { direction, label } = quoteChange(quote, snapshot);
  return (
    <button className="focus-card" onClick={onClick}>
      <strong className="focus-name">{quote.id === "jd_zs_accumulation" ? "浙商积存金" : "伦敦现货"}</strong>
      <span className="focus-price">{quote.unit.startsWith("美元") ? "$" : "¥"}{formatQuotePrice(quote)}</span>
      <span className={`direction-text ${direction}`}>{label}</span>
    </button>
  );
}

function QuoteRow({ quote, snapshot, onClick }: { quote: Quote; snapshot: QuoteSnapshot | null; onClick: () => void }) {
  const { direction, label } = quoteChange(quote, snapshot);
  return (
    <button className="quote-row" onClick={onClick}>
      <div className="quote-name">
        <strong>{quote.name}</strong>
        <span>{quote.aggregation ? `${quote.aggregation.sampleCount} 家样本中位数` : quote.category === "retail" ? "每日参考价" : quote.unit}</span>
      </div>
      <div className="quote-value">
        <strong>{quote.unit.startsWith("美元") ? "$" : "¥"}{formatQuotePrice(quote)}</strong>
        <span className={`direction-text ${direction}`}>{label}</span>
      </div>
      <IconChevronRight size={17} className="row-chevron" />
    </button>
  );
}

interface DetailViewProps {
  quote: Quote;
  snapshot: QuoteSnapshot | null;
  points: HistoryPoint[];
  alerts: PriceAlert[];
  position?: HoldingPosition;
  onBack: () => void;
  onSaveAlert: (alert: PriceAlert) => Promise<void>;
}

function DetailView({ quote, snapshot, points, alerts, position, onBack, onSaveAlert }: DetailViewProps) {
  const isDaily = quote.category === "retail";
  const [period, setPeriod] = useState<ChartPeriod>(isDaily ? "week" : "day");
  const [alertError, setAlertError] = useState<string | null>(null);
  const [showAlertForm, setShowAlertForm] = useState(false);
  const [alertIntent, setAlertIntent] = useState<AlertIntent>("buy");
  const [alertDirection, setAlertDirection] = useState<AlertDirection>("below");
  const [threshold, setThreshold] = useState(quote.price.toFixed(2));
  const [percentThreshold, setPercentThreshold] = useState("5");
  const [notifyMode, setNotifyMode] = useState<"once" | "cross">("once");
  const { direction, label } = quoteChange(quote, snapshot);

  async function createAlert() {
    const input = positiveNumber(alertIntent === "costChange" ? percentThreshold : threshold);
    if (input === undefined) {
      setAlertError("请输入大于 0 的有效数字");
      return;
    }
    const numericThreshold = alertIntent === "costChange" && alertDirection === "below" ? -input : input;
    if (alertIntent === "costChange" && !position) return;
    await onSaveAlert({
      id: crypto.randomUUID(),
      quoteId: quote.id,
      quoteName: quote.name,
      direction: alertDirection,
      threshold: numericThreshold,
      kind: alertIntent === "costChange" ? "costPercent" : "price",
      intent: alertIntent,
      notifyMode,
      enabled: true,
      conditionMet: false,
      createdAt: Date.now(),
    });
    setShowAlertForm(false);
  }

  return (
    <>
      <SubHeader title={quote.name} onBack={onBack} />
      <section className="content detail-content">
        <div className="detail-price-block">
          <span className="eyebrow">{categoryLabels[quote.category]}</span>
          <div className="detail-price">
            <span>{quote.unit.startsWith("美元") ? "$" : "¥"}</span>
            {formatQuotePrice(quote)}
            <small>{quote.unit.includes("/克") ? "/克" : "/盎司"}</small>
          </div>
          <div className={`detail-change ${direction}`}>
            {direction === "up" ? <IconArrowUpRight size={16} /> : direction === "down" ? <IconArrowDownRight size={16} /> : <IconTrendingUp size={16} />}
            {label}
            <span>更新于 {isDaily ? quoteDate(quote) : formatTime(quote.sourceTime ?? snapshot?.fetchedAt)}</span>
          </div>
        </div>

        <div className="chart-card">
          <div className="chart-header">
            <div>
              <span className="eyebrow">价格趋势</span>
              <strong>{isDaily ? "最近每日报价" : period === "day" ? "今日走势" : "近7日"}</strong>
            </div>
            {!isDaily && (
              <div className="segmented compact">
                <button className={period === "day" ? "active" : ""} onClick={() => setPeriod("day")}>今日</button>
                <button className={period === "week" ? "active" : ""} onClick={() => setPeriod("week")}>7日</button>
              </div>
            )}
          </div>
          <TrendChart points={points} period={period} currentPrice={quote.price} dailySampling={isDaily} />
          {isDaily && <p className="chart-note">实物参考价每天保存一个价格点，历史数据会从安装后逐步积累。</p>}
        </div>

        {!quote.aggregation && (
          <div className="metrics-grid">
            {metricEntries(quote, points, snapshot).map(([label, value]) => (
              <div className="metric" key={label}>
                <span>{label}</span>
                <strong>{value}</strong>
              </div>
            ))}
          </div>
        )}

        {quote.aggregation && (
          <section className="sample-card">
            <div className="sample-heading">
              <span className="eyebrow">聚合样本</span>
              <span>中位数 ¥{formatQuotePrice(quote)}</span>
            </div>
            <div className="sample-list">
              {quote.aggregation.samples.map((sample) => (
                <div key={sample.name}><span>{sample.name}</span><strong>¥{formatMetric(sample.price)}</strong></div>
              ))}
            </div>
          </section>
        )}

        {!isDaily && (showAlertForm ? (
          <div className="alert-form">
            <div className="alert-form-title">
              <strong>设置交易提醒</strong>
              <button className="icon-button small" onClick={() => setShowAlertForm(false)}><IconX size={16} /></button>
            </div>
            <div className="segmented triple">
              <button className={alertIntent === "buy" ? "active" : ""} onClick={() => { setAlertIntent("buy"); setAlertDirection("below"); }}>买入价</button>
              <button className={alertIntent === "takeProfit" ? "active" : ""} onClick={() => { setAlertIntent("takeProfit"); setAlertDirection("above"); }}>止盈价</button>
              <button className={alertIntent === "costChange" ? "active" : ""} disabled={!position} onClick={() => { setAlertIntent("costChange"); setAlertDirection("above"); }}>成本涨跌</button>
            </div>
            {alertIntent === "costChange" ? (
              <>
                <div className="segmented alert-direction">
                  <button className={alertDirection === "above" ? "active" : ""} onClick={() => setAlertDirection("above")}>盈利达到</button>
                  <button className={alertDirection === "below" ? "active" : ""} onClick={() => setAlertDirection("below")}>回撤达到</button>
                </div>
                <label className="price-input">
                  <span>%</span>
                  <input aria-label="成本涨跌幅" value={percentThreshold} inputMode="decimal" onChange={(event) => setPercentThreshold(event.target.value)} />
                  <small>平均成本 {position?.averageCost.toFixed(2)}</small>
                </label>
              </>
            ) : (
              <label className="price-input">
                <span>{quote.unit.startsWith("美元") ? "$" : "¥"}</span>
                <input aria-label="提醒目标价格" value={threshold} inputMode="decimal" onChange={(event) => setThreshold(event.target.value)} />
                <small>{quote.unit.includes("/克") ? "元/克" : "美元/盎司"}</small>
              </label>
            )}
            <div className="segmented notify-mode">
              <button className={notifyMode === "once" ? "active" : ""} onClick={() => setNotifyMode("once")}>仅提醒一次</button>
              <button className={notifyMode === "cross" ? "active" : ""} onClick={() => setNotifyMode("cross")}>每次重新穿越</button>
            </div>
            {!position && <p className="form-hint">添加该产品持仓后，可设置相对成本涨跌提醒。</p>}
            {alertError && <p className="form-error">{alertError}</p>}
            <button className="primary-button" onClick={() => void createAlert()}>保存提醒</button>
          </div>
        ) : (
          <button className="alert-action" onClick={() => { setAlertError(null); setShowAlertForm(true); }}>
            <IconBellPlus size={19} />
            <span><strong>设置到价提醒</strong><small>{alerts.length > 0 ? `当前已有 ${alerts.length} 个提醒` : "价格穿越目标线时通知"}</small></span>
            <IconChevronRight size={18} />
          </button>
        ))}
      </section>
    </>
  );
}

function AlertsView({ alerts, onBack, onChange }: {
  alerts: PriceAlert[];
  onBack: () => void;
  onChange: (alerts: PriceAlert[]) => Promise<void>;
}) {
  return (
    <>
      <SubHeader title="到价提醒" onBack={onBack} />
      <section className="content alerts-content">
        {alerts.length === 0 ? (
          <div className="alerts-empty">
            <div className="empty-icon"><IconBell size={25} /></div>
            <strong>还没有到价提醒</strong>
            <span>进入任一行情详情即可添加</span>
          </div>
        ) : alerts.map((alert) => (
          <div className="alert-item" key={alert.id}>
            <div>
              <strong>{alert.quoteName}</strong>
              <span>{alertDescription(alert)} <b>{alert.kind === "costPercent" ? `${signed(alert.threshold)}%` : alert.threshold.toFixed(2)}</b></span>
              <small>{alert.completed ? "已完成" : alert.notifyMode === "once" ? "仅提醒一次" : "每次重新穿越提醒"}</small>
            </div>
            <label className="switch">
              <input
                type="checkbox"
                aria-label={`${alert.quoteName}提醒开关`}
                checked={alert.enabled}
                onChange={() => void onChange(alerts.map((item) => item.id === alert.id
                  ? { ...item, enabled: !item.enabled, completed: item.enabled ? item.completed : false, conditionMet: item.enabled ? item.conditionMet : false }
                  : item))}
              />
              <i />
            </label>
            <button className="delete-button" aria-label={`删除${alert.quoteName}提醒`} onClick={() => void onChange(alerts.filter((item) => item.id !== alert.id))}>
              <IconTrash size={17} />
            </button>
          </div>
        ))}
      </section>
    </>
  );
}

function metricEntries(quote: Quote, points: HistoryPoint[], snapshot: QuoteSnapshot | null): [string, string][] {
  if (quote.category === "retail") return [["报价类型", "每日参考"], ["当前报价", `¥${formatQuotePrice(quote)}`]];
  if (!snapshot || !isFreshQuote(quote, snapshot)) return [];
  const today = chinaDayStart(Date.now());
  const observedRange = quote.category === "accumulation" && points.some((point) => point.time >= today)
    ? getObservedDayRange(points, quote.price)
    : undefined;
  const candidates: [string, number | undefined][] = [
    [quote.high === undefined ? "今日采样最高" : "今日最高价", quote.high ?? observedRange?.high],
    [quote.low === undefined ? "今日采样最低" : "今日最低价", quote.low ?? observedRange?.low],
  ];
  return candidates.filter((entry): entry is [string, number] => entry[1] !== undefined)
    .slice(0, 3)
    .map(([label, value]) => [label, formatMetric(value)]);
}

function statusText(snapshot: QuoteSnapshot | null, error: string | null, incomplete: boolean, delayed: boolean): string {
  if (error) return `更新失败 · ${error}`;
  if (!snapshot) return "正在连接行情…";
  if (incomplete) return "部分品种暂无报价";
  if (delayed) return "部分数据沿用上次报价";
  return `行情正常 · ${relativeTime(snapshot.fetchedAt)}`;
}

function formatQuotePrice(quote: Quote): string {
  if (quote.category === "retail" && Number.isInteger(quote.price)) return quote.price.toFixed(0);
  return quote.price.toFixed(2);
}

function formatMetric(value: number): string {
  return value.toFixed(2);
}

function alertDescription(alert: PriceAlert): string {
  if (alert.kind === "costPercent") return alert.direction === "above" ? "盈利达到" : "回撤达到";
  if (alert.intent === "buy") return "目标买入价";
  if (alert.intent === "takeProfit") return "目标止盈价";
  return alert.direction === "above" ? "高于或等于" : "低于或等于";
}

function quoteDate(quote: Quote): string {
  if (!quote.sourceTime) return "日期未知";
  return new Intl.DateTimeFormat("zh-CN", {
    month: "numeric", day: "numeric", timeZone: "Asia/Shanghai",
  }).format(quote.sourceTime);
}

function quoteChange(quote: Quote, snapshot: QuoteSnapshot | null) {
  if (quote.category === "retail") return { direction: "flat", label: quoteDate(quote) };
  if (!snapshot || !isFreshQuote(quote, snapshot)) return { direction: "flat", label: "上次报价" };
  const { daily, amount, direction } = priceChange(quote, snapshot.previousPrices[quote.id]);
  if (amount === undefined) return { direction, label: "--" };
  const label = daily ? `较昨 ${signed(amount)}` : `较上次 ${signed(amount)}`;
  return { direction, label };
}
