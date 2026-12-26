export type QuoteCategory = "accumulation" | "domestic" | "international" | "retail";
export type PriceDirection = "up" | "down" | "flat";
export type RefreshInterval = 10 | 30 | 60;
export type AlertDirection = "above" | "below";
export type AlertKind = "price" | "costPercent" | "movement";
export type AlertIntent = "buy" | "takeProfit" | "costChange" | "movement";
export type AlertNotifyMode = "once" | "cross";
export type TransactionType = "buy" | "sell";

export interface Quote {
  id: string;
  name: string;
  category: QuoteCategory;
  price: number;
  unit: string;
  sellPrice?: number;
  yesterdayPrice?: number;
  changeAmount?: number;
  changePercent?: number;
  high?: number;
  low?: number;
  sourceTime?: number;
  aggregation?: QuoteAggregation;
}

export interface QuoteAggregation {
  method: "median";
  sampleCount: number;
  min: number;
  max: number;
  samples: Array<{ name: string; price: number }>;
}

export interface SourceStatus {
  ok: boolean;
  sourceTime?: number;
  error?: string;
}

export interface GoldApiPayload {
  success: boolean;
  fetchedAt: number;
  stale: boolean;
  staleSources?: Array<"jdZheshang" | "jdMinsheng" | "market" | "exchangeRate">;
  quotes: Quote[];
  sources: {
    jdZheshang: SourceStatus;
    jdMinsheng: SourceStatus;
    market: SourceStatus;
    exchangeRate?: SourceStatus;
  };
  exchangeRates?: ExchangeRates;
}

export interface ExchangeRates {
  usdCny: number;
  sourceTime: number;
}

export interface QuoteSnapshot extends GoldApiPayload {
  previousPrices: Record<string, number>;
  lastValuations?: Quote[];
}

export interface HistoryPoint {
  time: number;
  price: number;
}

export type QuoteHistory = Record<string, HistoryPoint[]>;

export interface HistoryApiPayload {
  success: boolean;
  from: number;
  to: number;
  retentionDays: number;
  history: QuoteHistory;
}

export type Theme = "system" | "light" | "dark";
export interface QuietHours {
  enabled: boolean;
  start: string;
  end: string;
}
export interface AlertEvent {
  id: string;
  title: string;
  message: string;
  time: number;
  direction: AlertDirection;
  kind: AlertKind;
  muted: boolean;
}

export interface ExtensionSettings {
  theme?: Theme;
  watchOrder?: string[];
  privacy?: boolean;
  quiet?: QuietHours;
  badgeMode?: "price" | "change" | "return";
  refreshInterval: RefreshInterval;
  badgeQuoteId: string;
  hiddenQuoteIds: string[];
}

export interface PriceAlert {
  id: string;
  quoteId: string;
  quoteName: string;
  direction: AlertDirection;
  threshold: number;
  kind?: AlertKind;
  intent?: AlertIntent;
  notifyMode?: AlertNotifyMode;
  enabled: boolean;
  conditionMet: boolean;
  completed?: boolean;
  createdAt: number;
}

export interface HoldingTransaction {
  id: string;
  quoteId: string;
  quoteName: string;
  valuationQuoteId?: string;
  type: TransactionType;
  grams: number;
  fee?: number;
  price: number;
  createdAt: number;
}

export interface HoldingPosition {
  quoteId: string;
  quoteName: string;
  valuationQuoteId: string;
  grams: number;
  cost: number;
  averageCost: number;
}

export interface PersonalData {
  settings: ExtensionSettings;
  alerts: PriceAlert[];
  transactions: HoldingTransaction[];
}

export interface SyncStatus {
  state: "idle" | "syncing" | "synced" | "error";
  lastSyncedAt?: number;
  error?: string;
}

export interface BackupDocument {
  format: "gold-bean-backup";
  version: 1;
  appVersion: string;
  exportedAt: number;
  data: PersonalData;
}

export interface RefreshResult {
  ok: boolean;
  snapshot?: QuoteSnapshot;
  error?: string;
}

export const DEFAULT_SETTINGS: ExtensionSettings = {
  theme: "system",
  refreshInterval: 10,
  badgeQuoteId: "jd_zs_accumulation",
  hiddenQuoteIds: [],
};

export const QUOTE_ORDER = [
  "jd_zs_accumulation",
  "jd_ms_accumulation",
  "au9999",
  "london_gold",
  "new_york_gold",
  "retail_store_gold",
  "bank_investment_bar",
  "shuibei_gold",
  "gold_recycle",
];
