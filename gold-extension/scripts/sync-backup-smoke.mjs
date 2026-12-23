import assert from "node:assert/strict";
import manifestJson from "../public/manifest.json" with { type: "json" };
import { createBackupDocument, parseBackupDocument } from "../src/backup.ts";

const localData = {
  extensionSettings: { refreshInterval: 10, badgeQuoteId: "jd_zs_accumulation", hiddenQuoteIds: [] },
  priceAlerts: [],
  holdingTransactions: Array.from({ length: 80 }, (_, index) => ({
    id: `transaction-${index}`,
    quoteId: "jd_zs_accumulation",
    quoteName: "京东金融浙商积存金",
    valuationQuoteId: "jd_zs_accumulation",
    type: "buy",
    grams: 1,
    price: 800 + index,
    createdAt: index + 1,
  })),
};
const syncData = {};

function storageArea(data) {
  return {
    async get(keys) {
      const list = keys === null ? Object.keys(data) : Array.isArray(keys) ? keys : [keys];
      return Object.fromEntries(list.filter((key) => key in data).map((key) => [key, data[key]]));
    },
    async set(values) { Object.assign(data, values); },
    async remove(keys) { for (const key of Array.isArray(keys) ? keys : [keys]) delete data[key]; },
  };
}

globalThis.chrome = {
  storage: {
    local: storageArea(localData),
    sync: storageArea(syncData),
  },
};

const { applyRemoteSyncIfNewer, getPersonalData, initializeStorage } = await import("../src/storage.ts");
await initializeStorage();

const manifest = syncData.goldBeanSyncManifest;
if (!manifest || manifest.transactionChunks < 2) throw new Error("Expected transactions to be split into multiple sync chunks");
if (localData.personalSyncStatus?.state !== "synced") throw new Error("Expected a successful sync status");

const personal = await getPersonalData();
const backup = createBackupDocument(personal, manifestJson.version);
assert.equal(backup.appVersion, manifestJson.version);
const parsed = parseBackupDocument(JSON.stringify(backup));
if (parsed.data.transactions.length !== 80) throw new Error("Backup did not preserve transactions");

// Deliver a new manifest before all chunks. Never replace 80 local records with a partial set.
const chunk = syncData.goldBeanSyncTransactions1;
delete syncData.goldBeanSyncTransactions1;
syncData.goldBeanSyncManifest = { ...manifest, updatedAt: manifest.updatedAt + 1 };
await applyRemoteSyncIfNewer();
assert.equal(localData.personalSyncStatus.state, "error");
assert.equal(localData.personalDataMeta.updatedAt, manifest.updatedAt);
assert.equal(localData.holdingTransactions.length, 80);

// A leftover chunk from another revision has the correct length but the wrong content.
syncData.goldBeanSyncTransactions1 = chunk.map((item) => ({ ...item, price: 123 }));
await applyRemoteSyncIfNewer();
assert.equal(localData.personalSyncStatus.state, "error");
assert.equal(localData.personalDataMeta.updatedAt, manifest.updatedAt);
syncData.goldBeanSyncTransactions1 = chunk;
await applyRemoteSyncIfNewer();
assert.equal(localData.personalSyncStatus.state, "synced");
assert.equal(localData.personalDataMeta.updatedAt, manifest.updatedAt + 1);
assert.deepEqual(localData.holdingTransactions, personal.transactions);

// Existing v1 installations did not include a content hash.
const { contentHash, ...legacyManifest } = manifest;
syncData.goldBeanSyncTransactions0 = [{ ...personal.transactions[0], price: 999 }];
syncData.goldBeanSyncManifest = {
  ...legacyManifest,
  updatedAt: manifest.updatedAt + 10_000,
  transactionChunks: 1,
};
await applyRemoteSyncIfNewer();
const restored = await getPersonalData();
if (restored.transactions.length !== 1 || restored.transactions[0].price !== 999) throw new Error("Newer remote sync data was not applied locally");

let rejectedInvalidBackup = false;
try { parseBackupDocument('{"hello":"world"}'); } catch { rejectedInvalidBackup = true; }
if (!rejectedInvalidBackup) throw new Error("Invalid backup should be rejected");

console.log(JSON.stringify({
  transactionChunks: manifest.transactionChunks,
  backupTransactions: parsed.data.transactions.length,
  remoteApplied: restored.transactions[0].price,
}, null, 2));
