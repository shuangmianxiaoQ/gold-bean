import type {
  BackupDocument,
  ExtensionSettings,
  HoldingTransaction,
  PersonalData,
  PriceAlert,
} from "./types.ts";
import { DEFAULT_SETTINGS } from "./types.ts";

export function createBackupDocument(data: PersonalData, appVersion: string): BackupDocument {
  return {
    format: "gold-bean-backup",
    version: 1,
    appVersion,
    exportedAt: Date.now(),
    data,
  };
}

export function parseBackupDocument(text: string): BackupDocument {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error("文件不是有效的 JSON 备份");
  }
  if (
    !isRecord(value) ||
    value.format !== "gold-bean-backup" ||
    value.version !== 1 ||
    !isRecord(value.data)
  ) {
    throw new Error("不是金豆行情备份文件，或版本暂不支持");
  }
  const data = value.data;
  if (!isPersonalData(data)) {
    throw new Error("备份内容不完整或格式错误");
  }
  return {
    format: "gold-bean-backup",
    version: 1,
    appVersion: typeof value.appVersion === "string" ? value.appVersion : "unknown",
    exportedAt: typeof value.exportedAt === "number" ? value.exportedAt : Date.now(),
    data: {
      settings: { ...DEFAULT_SETTINGS, ...data.settings },
      alerts: data.alerts,
      transactions: data.transactions,
    },
  };
}

export function isPersonalData(data: unknown): data is PersonalData {
  return (
    isRecord(data) &&
    isSettings(data.settings) &&
    Array.isArray(data.alerts) &&
    data.alerts.every(isAlert) &&
    Array.isArray(data.transactions) &&
    data.transactions.every(isTransaction)
  );
}

function isOneOf(value: unknown, choices: string[]) {
  return typeof value === "string" && choices.includes(value);
}

function isSettings(value: unknown): value is ExtensionSettings {
  return (
    isRecord(value) &&
    (value.refreshInterval === 10 || value.refreshInterval === 30 || value.refreshInterval === 60) &&
    typeof value.badgeQuoteId === "string" &&
    (value.theme === undefined || isOneOf(value.theme, ["system", "light", "dark"])) &&
    (value.badgeMode === undefined || isOneOf(value.badgeMode, ["price", "change", "return"])) &&
    (value.privacy === undefined || typeof value.privacy === "boolean") &&
    (value.watchOrder === undefined ||
      (Array.isArray(value.watchOrder) && value.watchOrder.every((item) => typeof item === "string"))) &&
    (value.quiet === undefined ||
      (isRecord(value.quiet) &&
        typeof value.quiet.enabled === "boolean" &&
        validTime(value.quiet.start) &&
        validTime(value.quiet.end))) &&
    Array.isArray(value.hiddenQuoteIds) &&
    value.hiddenQuoteIds.every((item) => typeof item === "string")
  );
}

function validTime(value: unknown) {
  return typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

// Date inputs and trade grouping require a four-digit year in Beijing time.
function validTimestamp(value: unknown) {
  return isFiniteNumber(value) && value > 0 && value < Date.UTC(10000, 0, 1, -8);
}

function isAlert(value: unknown): value is PriceAlert {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.quoteId === "string" &&
    typeof value.quoteName === "string" &&
    (value.direction === "above" || value.direction === "below") &&
    isFiniteNumber(value.threshold) &&
    (value.kind === undefined || isOneOf(value.kind, ["price", "costPercent", "movement"])) &&
    (value.intent === undefined || isOneOf(value.intent, ["buy", "takeProfit", "costChange", "movement"])) &&
    (value.notifyMode === undefined || isOneOf(value.notifyMode, ["once", "cross"])) &&
    (value.completed === undefined || typeof value.completed === "boolean") &&
    (value.kind === "costPercent" || value.threshold > 0) &&
    typeof value.enabled === "boolean" &&
    typeof value.conditionMet === "boolean" &&
    validTimestamp(value.createdAt)
  );
}

function isTransaction(value: unknown): value is HoldingTransaction {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.quoteId === "string" &&
    typeof value.quoteName === "string" &&
    (value.valuationQuoteId === undefined || typeof value.valuationQuoteId === "string") &&
    (value.type === "buy" || value.type === "sell") &&
    (value.fee === undefined || (isFiniteNumber(value.fee) && value.fee >= 0)) &&
    isFiniteNumber(value.grams) &&
    value.grams > 0 &&
    isFiniteNumber(value.price) &&
    value.price > 0 &&
    validTimestamp(value.createdAt)
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}
