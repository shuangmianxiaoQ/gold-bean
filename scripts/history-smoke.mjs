import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

class FakeStatement {
  constructor(database, sql) {
    this.database = database;
    this.sql = sql;
    this.params = [];
  }

  bind(...params) {
    this.params = params;
    return this;
  }

  async all() {
    return { success: true, results: this.database.queryRows, meta: { changes: 0 } };
  }
}

class FakeDatabase {
  statements = [];
  queryRows = [];

  prepare(sql) {
    assert.match(sql.trim(), /^SELECT\b/i, "History access must be read-only");
    const statement = new FakeStatement(this, sql);
    this.statements.push(statement);
    return statement;
  }

}

Object.defineProperty(globalThis, "caches", {
  value: { default: { async match() {}, async put() {} } },
  configurable: true,
});

const { historyResponse } = await import("../src/history.ts");
const { default: worker } = await import("../src/index.ts");
const config = JSON.parse(await readFile(new URL("../wrangler.jsonc", import.meta.url), "utf8"));
assert.deepEqual(config.triggers.crons, [], "Deployments must remove all Cron triggers");
assert.equal(worker.scheduled, undefined, "Worker must not expose scheduled collection");
const minuteTimestamp = Math.floor(Date.now() / 60_000) * 60_000;

const readDb = new FakeDatabase();
readDb.queryRows = [
  { quote_id: "jd_zs_accumulation", sampled_at: minuteTimestamp, price: 880 },
];
const response = await historyResponse(
  new URL("https://gold-api.test/v1/history?quoteId=jd_zs_accumulation&days=7"),
  readDb,
);
const payload = await response.json();
if (!response.ok || payload.retentionDays !== 7 || payload.history.jd_zs_accumulation?.[0]?.price !== 880) {
  throw new Error("History endpoint did not return the stored point");
}

const invalidResponse = await historyResponse(
  new URL("https://gold-api.test/v1/history?quoteId=unknown&days=7"),
  readDb,
);
if (invalidResponse.status !== 400) throw new Error("Unknown quote ID should be rejected");

const tooManyDaysResponse = await historyResponse(
  new URL("https://gold-api.test/v1/history?days=8"),
  readDb,
);
if (tooManyDaysResponse.status !== 400) throw new Error("History longer than seven days should be rejected");

const emptyDb = new FakeDatabase();
const emptyResponse = await worker.fetch(new Request("https://gold-api.test/v1/history?days=7"), { DB: emptyDb }, {});
const emptyPayload = await emptyResponse.json();
assert.equal(emptyResponse.status, 200);
assert.equal(emptyPayload.success, true);
assert.equal(Object.keys(emptyPayload.history).length, 9);
assert.ok(Object.values(emptyPayload.history).every((points) => points.length === 0));
assert.equal(readDb.statements.length, 1, "Invalid queries must not access D1");
assert.deepEqual(readDb.statements[0].params.slice(0, 1), ["jd_zs_accumulation"]);
const cutoff = readDb.statements[0].params[1];
assert.ok(Math.abs(cutoff - (Date.now() - 7 * 24 * 60 * 60_000)) < 5_000);

console.log(JSON.stringify({ scheduledCollection: false, historyReadOnly: true, historyPoints: payload.history.jd_zs_accumulation.length, emptyHistorySupported: true }));
