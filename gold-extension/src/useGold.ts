import { useCallback, useEffect, useRef, useState } from "react";
import {
  getHistory,
  getPersonalData,
  getSnapshot,
  getSyncStatus,
  saveSettings,
  STORAGE_KEYS,
} from "./storage";
import {
  DEFAULT_SETTINGS,
  type AlertEvent,
  type ExtensionSettings,
  type PersonalData,
  type QuoteHistory,
  type QuoteSnapshot,
  type RefreshResult,
  type SyncStatus,
} from "./types";
import { isFreshQuote } from "./quoteMetrics";
import { portfolio } from "./holdings";
import { message } from "./format";

export type Tab = "home" | "portfolio" | "spread" | "alerts";
type Screen = Tab | "detail" | "converter" | "settings" | "watch" | "trades" | "trade" | "alert" | "history";
export type Route = { page: Screen; id?: string; edit?: string };
export type Model = ReturnType<typeof useGold>;
export type ViewProps = { model: Model };

export function useGold() {
  const [stack, setStack] = useState<Route[]>([{ page: "home" }]);
  const route = stack[stack.length - 1];
  const go = (page: Screen, id?: string, edit?: string) => setStack((prev) => [...prev, { page, id, edit }]);
  const back = () => setStack((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev));
  const tab = (page: Tab) => setStack([{ page }]);
  const [snapshot, setSnapshot] = useState<QuoteSnapshot | null>(null);
  const [history, setHistory] = useState<QuoteHistory>({});
  const [personal, setPersonal] = useState<PersonalData>({
    settings: DEFAULT_SETTINGS,
    alerts: [],
    transactions: [],
  });
  const [events, setEvents] = useState<AlertEvent[]>([]);
  const [sync, setSync] = useState<SyncStatus>({ state: "idle" });
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const refreshing = useRef(false);
  const [loaded, setLoaded] = useState(false);
  const { settings, transactions } = personal;

  const refresh = useCallback(async (force = false) => {
    if (refreshing.current) return;
    refreshing.current = true;
    setBusy(true);
    try {
      const result: RefreshResult = await chrome.runtime.sendMessage({ type: "refreshQuotes", force });
      if (!result?.ok) throw new Error(result?.error ?? "刷新失败");
      if (result.snapshot) setSnapshot(result.snapshot);
      setError("");
    } catch (e) {
      setError(message(e));
    } finally {
      refreshing.current = false;
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const keys = STORAGE_KEYS;
    async function load() {
      const [personal, quotes, history, sync, log] = await Promise.all([
        getPersonalData(),
        getSnapshot(),
        getHistory(),
        getSyncStatus(),
        chrome.storage.local.get(keys.events),
      ]);
      if (!active) return;
      setPersonal(personal);
      setSnapshot(quotes);
      setHistory(history);
      setSync(sync);
      setEvents((log[keys.events] ?? []) as AlertEvent[]);
      setLoaded(true);
      void refresh();
    }
    const onChange = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area !== "local") return;
      if (changes[keys.snapshot]) {
        setSnapshot(changes[keys.snapshot].newValue as QuoteSnapshot);
        setError("");
      }
      if (changes[keys.history]) setHistory(changes[keys.history].newValue as QuoteHistory);
      if (changes[keys.events]) setEvents(changes[keys.events].newValue as AlertEvent[]);
      if (changes[keys.syncStatus]) setSync(changes[keys.syncStatus].newValue as SyncStatus);
      if ([keys.alerts, keys.transactions, keys.settings].some((k) => changes[k]))
        void getPersonalData()
          .then(setPersonal)
          .catch((e) => setNotice(message(e)));
    };
    chrome.storage.onChanged.addListener(onChange);
    void load().catch((e) => setError(message(e)));
    return () => {
      active = false;
      chrome.storage.onChanged.removeListener(onChange);
    };
  }, [refresh]);
  useEffect(() => {
    const timer = setInterval(() => void refresh(), settings.refreshInterval * 1000);
    return () => clearInterval(timer);
  }, [refresh, settings.refreshInterval]);
  useEffect(() => {
    if (!notice) return;
    const timeout = setTimeout(() => setNotice(""), 3500);
    return () => clearTimeout(timeout);
  }, [notice]);

  const update = async (patch: Partial<ExtensionSettings>) => {
    try {
      await saveSettings({ ...settings, ...patch });
      return true;
    } catch (e) {
      setNotice(message(e));
      return false;
    }
  };
  const quotes = snapshot?.quotes ?? [];
  const fresh = snapshot && !error ? quotes.filter((q) => isFreshQuote(q, snapshot)) : [];
  const quote = (id: string) => quotes.find((q) => q.id === id);
  const live = (id: string) => fresh.find((q) => q.id === id);
  const book = portfolio(transactions, fresh);
  return {
    route,
    go,
    back,
    tab,
    loaded,
    ...personal,
    update,
    events,
    sync,
    snapshot,
    history,
    book,
    quote,
    live,
    fresh,
    refresh,
    busy,
    error,
    notice,
    setNotice,
  };
}
