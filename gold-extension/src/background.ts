import {
  applyRemoteSyncIfNewer,
  getAlerts,
  getHistory,
  getSettings,
  getSnapshot,
  getTransactions,
  initializeStorage,
  saveAlerts,
  STORAGE_KEYS,
} from "./storage";
import { isFreshQuote, priceChange } from "./quoteMetrics";
import { weekendClosed, weekendReopenAt } from "./marketHours";
import { formatTime } from "./format";
import { alertTitle, evaluate, inQuietHours } from "./alerts";
import { appendQuotes, mergeHistory } from "./history";
import { calculatePositions, lastValuations, portfolio } from "./holdings";
import type {
  GoldApiPayload,
  HistoryApiPayload,
  AlertEvent,
  PriceDirection,
  Quote,
  QuoteHistory,
  QuoteSnapshot,
  RefreshResult,
} from "./types";

const API_URL = "https://gold-api.pixidou.com/v1/quotes";
const HISTORY_API_URL = "https://gold-api.pixidou.com/v1/history?days=7";
const ALARM_NAME = "refresh-gold-quotes";
const BACKGROUND_INTERVAL_MINUTES = 0.5;
const REQUEST_TIMEOUT_MS = 20_000;
chrome.runtime.onInstalled.addListener(() => {
  void bootstrap();
});

chrome.runtime.onStartup.addListener(() => {
  void bootstrap();
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name !== ALARM_NAME) return;
  if (!alarm.periodInMinutes || weekendClosed()) void schedulePolling();
  else void refreshQuotes();
});

chrome.runtime.onMessage.addListener((message: unknown, _sender, sendResponse) => {
  if (!isRefreshMessage(message)) return false;
  void refreshQuotes(message.force)
    .then(sendResponse)
    .catch((error: unknown) => sendResponse({ ok: false, error: errorMessage(error) }));
  return true;
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === "sync") {
    void applyRemoteSyncIfNewer();
    return;
  }
  if (areaName === "local" && (changes[STORAGE_KEYS.settings] || changes[STORAGE_KEYS.transactions])) {
    void updateBadge();
  }
});

chrome.notifications.onClicked.addListener(() => {
  void chrome.action.openPopup().catch(() => undefined);
});

async function bootstrap(): Promise<void> {
  await initializeStorage();
  await schedulePolling();
}

async function schedulePolling(): Promise<void> {
  const reopenAt = weekendReopenAt();
  if (reopenAt !== null) {
    // Reuse the same name to replace the 30s alarm with a single wake-up.
    await chrome.alarms.create(ALARM_NAME, { when: reopenAt });
    await updateBadge();
    return;
  }
  const existing = await chrome.alarms.get(ALARM_NAME);
  if (existing?.periodInMinutes !== BACKGROUND_INTERVAL_MINUTES) {
    await chrome.alarms.create(ALARM_NAME, { periodInMinutes: BACKGROUND_INTERVAL_MINUTES });
  }
  await refreshQuotes();
  if (!weekendClosed()) await refreshHistoryFromServer();
}

// Alarms and popup messages can arrive together. Only one request may update storage at a time.
let inFlight: Promise<RefreshResult> | undefined;
function refreshQuotes(force = false): Promise<RefreshResult> {
  if (!force && weekendClosed()) return Promise.resolve({ ok: true });
  inFlight ??= fetchAndStoreQuotes(force).finally(() => {
    inFlight = undefined;
  });
  return inFlight;
}

async function fetchAndStoreQuotes(force: boolean): Promise<RefreshResult> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(`${API_URL}${force ? "?refresh=1" : ""}`, {
      cache: "no-store",
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`行情接口返回 ${response.status}`);

    const payload = (await response.json()) as GoldApiPayload;
    if (!payload.success || !Number.isFinite(payload.fetchedAt) || !Array.isArray(payload.quotes)) {
      throw new Error("行情数据格式异常");
    }
    payload.quotes = payload.quotes.filter((quote) => Number.isFinite(quote?.price) && quote.price > 0);
    if (!payload.quotes.length) throw new Error("暂无有效报价");

    const previousSnapshot = await getSnapshot();
    if (previousSnapshot && payload.fetchedAt < previousSnapshot.fetchedAt) {
      return { ok: true, snapshot: previousSnapshot };
    }
    const previousPrices =
      previousSnapshot?.fetchedAt === payload.fetchedAt
        ? previousSnapshot.previousPrices
        : Object.fromEntries(previousSnapshot?.quotes.map((quote) => [quote.id, quote.price]) ?? []);
    const snapshot: QuoteSnapshot = {
      ...payload,
      previousPrices,
      lastValuations: lastValuations([
        ...(previousSnapshot?.lastValuations ?? []),
        ...(previousSnapshot?.quotes ?? []),
        ...payload.quotes,
      ]),
    };
    // Manual weekend refreshes update the display only, including an in-flight
    // request that started before Friday's close and finished just afterwards.
    if (weekendClosed()) {
      await chrome.storage.local.set({ [STORAGE_KEYS.snapshot]: snapshot });
      await updateBadge(snapshot);
      return { ok: true, snapshot };
    }
    const freshQuotes = payload.quotes.filter(
      (quote) => isFreshQuote(quote, payload) && !weekendClosed(quote.sourceTime),
    );
    const history = appendQuotes(await getHistory(), freshQuotes, payload.fetchedAt);

    await chrome.storage.local.set({
      [STORAGE_KEYS.snapshot]: snapshot,
      [STORAGE_KEYS.history]: history,
    });

    await updateBadge(snapshot);
    await evaluateAlerts(freshQuotes, history);
    return { ok: true, snapshot };
  } catch (error) {
    await markBadgeStale("更新失败：" + errorMessage(error));
    return { ok: false, error: errorMessage(error) };
  } finally {
    clearTimeout(timeout);
  }
}

async function refreshHistoryFromServer(): Promise<void> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(HISTORY_API_URL, {
      cache: "no-store",
      signal: controller.signal,
    });
    if (!response.ok) return;
    const payload = (await response.json()) as Partial<HistoryApiPayload>;
    if (!payload.success || !payload.history || weekendClosed()) return;
    // Other clients can still poll the shared Worker over the weekend.
    const marketHistory: QuoteHistory = {};
    for (const [id, points] of Object.entries(payload.history)) {
      if (!Array.isArray(points)) continue;
      const tradingPoints = points.filter((point) => Number.isFinite(point?.time) && !weekendClosed(point.time));
      if (tradingPoints.length) marketHistory[id] = tradingPoints;
    }
    if (!Object.keys(marketHistory).length) return;
    // Older cloud points may fill gaps but must never replace local samples.
    const merged = mergeHistory(marketHistory, await getHistory(), Date.now());
    await chrome.storage.local.set({ [STORAGE_KEYS.history]: merged });
  } catch {
    // The locally collected history remains available when the public history endpoint is offline.
  } finally {
    clearTimeout(timeout);
  }
}

async function evaluateAlerts(quotes: Quote[], history: QuoteHistory) {
  const [alerts, transactions, settings] = await Promise.all([getAlerts(), getTransactions(), getSettings()]);
  if (!alerts.length) return;
  const positions = calculatePositions(transactions);
  const events: AlertEvent[] = [];
  const now = Date.now();
  const muted = inQuietHours(settings.quiet, now);
  let changed = false;
  for (const alert of alerts) {
    if (!alert.enabled || alert.completed) continue;
    const quote = quotes.find((q) => q.id === alert.quoteId);
    if (!quote) continue;
    const state = evaluate(
      alert,
      quote,
      positions.find((p) => p.quoteId === alert.quoteId),
      history[quote.id] ?? [],
    );
    if (!state || state.met === alert.conditionMet) continue;
    alert.conditionMet = state.met;
    changed = true;
    if (!state.met) continue;
    const event: AlertEvent = {
      id: crypto.randomUUID(),
      time: now,
      kind: alert.kind ?? "price",
      direction: alert.direction,
      title: alertTitle(alert),
      message: state.message,
      muted,
    };
    if (!muted) {
      try {
        await chrome.notifications.create("gold-alert-" + event.id, {
          type: "basic",
          iconUrl: "icons/icon128.png",
          title: event.title,
          message: event.message,
          priority: 2,
        });
      } catch {
        alert.conditionMet = false;
        continue;
      }
    }
    events.push(event);
    if (alert.notifyMode === "once") {
      alert.enabled = false;
      alert.completed = true;
    }
  }
  if (events.length) {
    const key = STORAGE_KEYS.events;
    const prior = (await chrome.storage.local.get(key))[key] as AlertEvent[] | undefined;
    await chrome.storage.local.set({ [key]: [...events, ...(prior ?? [])].slice(0, 100) });
  }
  if (changed) await saveAlerts(alerts);
}

async function updateBadge(snapshot?: QuoteSnapshot | null): Promise<void> {
  const [currentSnapshot, settings] = await Promise.all([
    snapshot === undefined ? getSnapshot() : Promise.resolve(snapshot),
    getSettings(),
  ]);
  if (!currentSnapshot) return markBadgeUnavailable();
  if (weekendClosed()) return markBadgeStale("周末休市");
  if (settings.badgeMode === "return") {
    if (settings.privacy) return markBadgeUnavailable("已隐藏持仓收益率");
    const fresh = currentSnapshot.quotes.filter((q) => isFreshQuote(q, currentSnapshot));
    const book = portfolio(await getTransactions(), fresh);
    if (!book.cost || book.profit == null) return markBadgeUnavailable("暂无有效持仓估值");
    const percent = (book.profit / book.cost) * 100;
    return showPercent(percent, "持仓浮动收益率 " + percent.toFixed(2) + "%");
  }
  const quote = currentSnapshot.quotes.find((item) => item.id === settings.badgeQuoteId);
  if (!quote) return markBadgeUnavailable();
  if (!isFreshQuote(quote, currentSnapshot)) return markBadgeStale("暂无新报价");
  const title =
    quote.name +
    " " +
    formatPrice(quote.price) +
    " " +
    quote.unit +
    "\n更新于 " +
    formatTime(quote.sourceTime);
  if (settings.badgeMode === "change") {
    const percent =
      quote.changePercent ??
      (quote.yesterdayPrice ? (quote.price / quote.yesterdayPrice - 1) * 100 : undefined);
    if (percent == null) return markBadgeUnavailable(quote.name + " 暂无日涨跌幅");
    return showPercent(percent, title);
  }
  const { direction } = priceChange(quote, currentSnapshot.previousPrices[quote.id]);
  await showBadge(formatBadgePrice(quote.price), title, direction);
}

function showPercent(percent: number, title: string) {
  const text = percent.toFixed(Math.abs(percent) < 10 ? 1 : 0) + "%";
  return showBadge(text, title, percent === 0 ? "flat" : percent > 0 ? "up" : "down");
}

async function showBadge(text: string, title: string, direction: PriceDirection) {
  await Promise.all([
    chrome.action.setBadgeText({ text }),
    chrome.action.setBadgeBackgroundColor({ color: badgeColor(direction) }),
    chrome.action.setTitle({ title }),
  ]);
}

async function markBadgeUnavailable(title = "暂无报价"): Promise<void> {
  await Promise.all([
    chrome.action.setBadgeText({ text: "--" }),
    chrome.action.setTitle({ title }),
    chrome.action.setBadgeBackgroundColor({ color: "#555A60" }),
  ]);
}

async function markBadgeStale(reason: string): Promise<void> {
  const [snapshot, settings] = await Promise.all([getSnapshot(), getSettings()]);
  if (settings.badgeMode === "return") return markBadgeUnavailable(weekendClosed() ? "周末休市" : "无法更新持仓收益率");
  const quote = snapshot?.quotes.find((item) => item.id === settings.badgeQuoteId);
  if (!quote) return markBadgeUnavailable();
  await Promise.all([
    chrome.action.setBadgeText({
      text: settings.badgeMode && settings.badgeMode !== "price" ? "--" : formatBadgePrice(quote.price),
    }),
    chrome.action.setBadgeBackgroundColor({ color: "#555A60" }),
    chrome.action.setTitle({
      title: `${quote.name} ${formatPrice(quote.price)} ${quote.unit}\n${reason}`,
    }),
  ]);
}

function badgeColor(direction: PriceDirection): string {
  if (direction === "up") return "#C84E57";
  if (direction === "down") return "#2F9567";
  return "#A77B2F";
}

function formatBadgePrice(price: number): string {
  return String(Math.round(price));
}

function formatPrice(price: number): string {
  return price.toFixed(2);
}

function errorMessage(error: unknown): string {
  if (error instanceof DOMException && error.name === "AbortError") return "行情请求超时";
  return error instanceof Error ? error.message : "未知错误";
}

function isRefreshMessage(value: unknown): value is { type: "refreshQuotes"; force?: boolean } {
  return typeof value === "object" && value !== null && "type" in value && value.type === "refreshQuotes";
}
