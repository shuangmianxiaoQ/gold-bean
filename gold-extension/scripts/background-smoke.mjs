import assert from "node:assert/strict";
const data = {};
const syncData = {};
// The mock refresh and its three-day-old server point must both be in trading hours.
const realNow = Date.now;
const now = Date.parse("2026-12-10T12:00:00+08:00");
Date.now = () => now;
data.extensionSettings = {
  refreshInterval: 60,
  badgeQuoteId: "gold_recycle",
  hiddenQuoteIds: [],
};
data.quoteHistory = {
  jd_zs_accumulation: [
    { time: now - 31 * 86_400_000, price: 765 },
    { time: now - 8 * 24 * 60 * 60_000, price: 800 },
    { time: now - 2 * 24 * 60 * 60_000, price: 850 },
  ],
};
data.holdingTransactions = [
  {
    id: "holding-1",
    quoteId: "jd_zs_accumulation",
    quoteName: "京东金融浙商积存金",
    type: "buy",
    grams: 1,
    price: 1,
    createdAt: Date.now() - 1_000,
  },
];
data.priceAlerts = [
  {
    id: "cost-alert-1",
    quoteId: "jd_zs_accumulation",
    quoteName: "京东金融浙商积存金",
    direction: "above",
    threshold: -100,
    kind: "costPercent",
    intent: "costChange",
    notifyMode: "once",
    enabled: true,
    conditionMet: false,
    createdAt: Date.now(),
  },
];
const events = {
  installed: [],
  startup: [],
  alarm: [],
  message: [],
  changed: [],
  notificationClicked: [],
};

function event(name) {
  return {
    addListener(listener) {
      events[name].push(listener);
    },
  };
}

globalThis.chrome = {
  runtime: {
    onInstalled: event("installed"),
    onStartup: event("startup"),
    onMessage: event("message"),
  },
  alarms: {
    onAlarm: event("alarm"),
    async get() {
      return undefined;
    },
    async create(name, options) {
      data.alarm = { name, ...options };
    },
  },
  storage: {
    local: {
      async get(keys) {
        const list = Array.isArray(keys) ? keys : [keys];
        return Object.fromEntries(list.filter((key) => key in data).map((key) => [key, data[key]]));
      },
      async set(values) {
        Object.assign(data, values);
      },
    },
    sync: {
      async get(keys) {
        const list = keys === null ? Object.keys(syncData) : Array.isArray(keys) ? keys : [keys];
        return Object.fromEntries(list.filter((key) => key in syncData).map((key) => [key, syncData[key]]));
      },
      async set(values) {
        Object.assign(syncData, values);
      },
      async remove(keys) {
        for (const key of Array.isArray(keys) ? keys : [keys]) delete syncData[key];
      },
    },
    onChanged: event("changed"),
  },
  action: {
    async setBadgeText(value) {
      data.badgeText = value.text;
    },
    async setBadgeBackgroundColor(value) {
      data.badgeColor = value.color;
    },
    async setTitle(value) {
      data.title = value.title;
    },
    async openPopup() {},
  },
  notifications: {
    onClicked: event("notificationClicked"),
    async create(id, options) {
      data.notification = { id, options };
    },
  },
};

const liveFetch = globalThis.fetch;
// Keep the regression suite independent of network availability and trading hours.
const quoteId = "jd_zs_accumulation";
const quote = {
  id: quoteId,
  category: "accumulation",
  name: "京东金融浙商积存金",
  unit: "元/克",
  price: 800,
  sourceTime: now,
};
const payload = {
  success: true,
  stale: false,
  sources: { jdZheshang: { ok: true } },
  fetchedAt: now,
  quotes: [quote],
};
const serverPoint = { time: now - 3 * 86_400_000, price: 825 };
globalThis.fetch = async (url) =>
  url.includes("/v1/history")
    ? Response.json({ success: true, history: { [quoteId]: [serverPoint] } })
    : Response.json(payload);
await import("../dist/assets/background.js");
events.installed[0]();
for (let attempt = 0; attempt < 100 && !data.quoteHistory[quoteId].some((p) => p.price === 825); attempt++) {
  await new Promise((resolve) => setTimeout(resolve, 10));
}
assert.ok(
  data.quoteHistory[quoteId].some((p) => p.price === 825),
  "Server history was not restored",
);
if (!data.quoteSnapshot?.success) throw new Error("Background refresh did not store a valid snapshot");
if (data.badgeText === undefined) throw new Error("Badge was not updated");
if (!data.title?.startsWith("京东金融浙商积存金"))
  throw new Error("Unsupported physical badge selection was not migrated");
if (data.alarm?.periodInMinutes !== 0.5) throw new Error("Background alarm is not set to 30 seconds");
const retainedHistory = data.quoteHistory.jd_zs_accumulation;
assert.ok(!retainedHistory.some((p) => p.price === 765), "31-day samples must expire");
assert.ok(
  retainedHistory.some((p) => p.price === 800 && p.time % 900000 === 0),
  "Older history must be compacted to 15 minute buckets",
);
if (!retainedHistory.some((point) => point.price === 850))
  throw new Error("History from the previous seven days was lost");
if (!data.notification) throw new Error("Cost-based alert did not create a notification");
if (!data.priceAlerts[0]?.completed || data.priceAlerts[0]?.enabled)
  throw new Error("One-time alert was not completed");
if (!syncData.goldBeanSyncManifest) throw new Error("Personal data was not mirrored to Chrome Sync");

const offlinePoint = { time: Date.now() - 60_000, price: 123.45 };
data.quoteHistory.offline_only = [offlinePoint];
const nativeFetch = globalThis.fetch;
let offlineHistoryAttempted = false;
globalThis.fetch = (input, init) => {
  const url = typeof input === "string" ? input : input.url;
  if (url.includes("/v1/history")) {
    offlineHistoryAttempted = true;
    return Promise.reject(new Error("offline"));
  }
  return nativeFetch(input, init);
};
events.startup[0]();
for (let attempt = 0; attempt < 30 && !offlineHistoryAttempted; attempt += 1) {
  await new Promise((resolve) => setTimeout(resolve, 500));
}
globalThis.fetch = nativeFetch;
assert.ok(offlineHistoryAttempted);
if (data.quoteHistory.offline_only?.[0]?.price !== offlinePoint.price) {
  throw new Error("Local history was lost when the server endpoint was unavailable");
}

const dailyQuoteIds = new Set(["shuibei_gold", "retail_store_gold", "bank_investment_bar", "gold_recycle"]);
const dayMs = 24 * 60 * 60_000;
const chinaOffsetMs = 8 * 60 * 60_000;
for (const [quoteId, points] of Object.entries(data.quoteHistory)) {
  const buckets = points.map((point) =>
    dailyQuoteIds.has(quoteId)
      ? Math.floor((point.time + chinaOffsetMs) / dayMs) * dayMs - chinaOffsetMs
      : Math.floor(point.time / 60_000) * 60_000,
  );
  if (new Set(buckets).size !== buckets.length) {
    throw new Error(`Duplicate history bucket for ${quoteId}`);
  }
}

function refresh(force = false) {
  return new Promise((resolve) => events.message[0]({ type: "refreshQuotes", force }, null, resolve));
}

data.priceAlerts = [{ ...data.priceAlerts[0], enabled: true, completed: false, conditionMet: false }];
delete data.notification;
const historyBefore = structuredClone(data.quoteHistory);
let requests = 0;
globalThis.fetch = async () => {
  requests++;
  return Response.json({
    ...payload,
    fetchedAt: now + 1,
    stale: true,
    staleSources: ["jdZheshang"],
    quotes: [{ ...quote, price: 750, sourceTime: now - 180_000 }],
  });
};
const results = await Promise.all([refresh(), refresh()]);
assert.ok(results.every((result) => result.ok));
assert.equal(requests, 1);
assert.equal(data.notification, undefined);
assert.equal(data.priceAlerts[0].completed, false);
assert.deepEqual(data.quoteHistory, historyBefore);
assert.equal(data.badgeColor, "#555A60");

globalThis.fetch = async () => Response.json({ ...payload, fetchedAt: now + 2 });
await refresh();
assert.ok(data.notification);
assert.equal(data.priceAlerts[0].completed, true);
globalThis.fetch = async () => Response.json({ ...payload, quotes: [{ ...quote, price: 790 }] });
await refresh();
assert.equal(data.quoteSnapshot.quotes[0].price, 800);

// Quiet hours still record crossings. Remaining above the target is not a new crossing.
const originalSettings = data.extensionSettings;
const originalAlerts = data.priceAlerts;
const nearNow = (minutes) => new Date(Date.now() + 8 * 3600000 + minutes * 60000).toISOString().slice(11, 16);
data.extensionSettings = {
  ...originalSettings,
  badgeMode: "return",
  badgeQuoteId: "london_gold",
  quiet: { enabled: true, start: nearNow(-3), end: nearNow(3) },
};
data.priceAlerts = [
  {
    ...originalAlerts[0],
    kind: "price",
    threshold: 795,
    notifyMode: "cross",
    conditionMet: false,
    enabled: true,
    completed: false,
  },
];
delete data.notification;
const previousCount = data.alertEvents.length;
let revision = now + 10;
for (const price of [800, 800, 790, 800]) {
  globalThis.fetch = async () =>
    Response.json({ ...payload, quotes: [{ ...quote, price }], fetchedAt: revision++ });
  await refresh();
}
assert.equal(data.notification, undefined);
assert.equal(data.alertEvents.length, previousCount + 2);
assert.equal(data.alertEvents[0].muted, true);
assert.match(data.badgeText, /%$/);
data.extensionSettings.privacy = true;
await refresh();
assert.equal(data.badgeText, "--");
data.extensionSettings = originalSettings;
data.priceAlerts = originalAlerts;

Date.now = realNow;
if (process.argv.includes("--live")) {
  globalThis.fetch = liveFetch;
  delete data.quoteSnapshot;
  const live = await refresh(true);
  assert.ok(live.ok, live.error);
  assert.equal(live.snapshot.quotes.length, 9);
  console.log("Live background refresh passed");
}

console.log(
  JSON.stringify(
    {
      quoteCount: data.quoteSnapshot.quotes.length,
      badgeText: data.badgeText,
      badgeColor: data.badgeColor,
      alarmMinutes: data.alarm.periodInMinutes,
      title: data.title,
      costAlertCompleted: data.priceAlerts[0].completed,
      serverHistoryRestored: true,
      offlineHistoryPreserved: true,
    },
    null,
    2,
  ),
);
