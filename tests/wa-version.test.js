import test from "node:test";
import assert from "node:assert/strict";
import { parseVersion, highestVersion, resolveWaVersion, reconnectDelay } from "../server/wa-version.js";

const src = (text) => ({ name: "t", url: "u", parse: t => parseVersion(JSON.parse(t).currentVersion) });

test("parseVersion reads tracker strings and arrays", () => {
  assert.deepEqual(parseVersion("2.3000.1056643362-alpha"), [2, 3000, 1056643362]);
  assert.deepEqual(parseVersion("2,3000,10"), [2, 3000, 10]);
  assert.equal(parseVersion("x"), null);
});
test("picks the highest version over a stale Baileys one", async () => {
  const r = await resolveWaVersion({ env: {}, fetchBaileys: async () => ({ version: [2, 3000, 1043857760] }),
    fetchText: async () => JSON.stringify({ currentVersion: "2.3000.1056643362-alpha" }), sources: [src()] });
  assert.deepEqual(r.version, [2, 3000, 1056643362]);
});
test("falls back to Baileys when the tracker fails, null when all fail", async () => {
  const bad = async () => { throw new Error("down"); };
  const r = await resolveWaVersion({ env: {}, fetchBaileys: async () => ({ version: [2, 3000, 5] }), fetchText: bad, sources: [src()] });
  assert.deepEqual(r.version, [2, 3000, 5]);
  assert.equal(await resolveWaVersion({ env: {}, fetchBaileys: bad, fetchText: bad, sources: [src()] }), null);
});
test("WA_VERSION env overrides", async () => {
  const r = await resolveWaVersion({ env: { WA_VERSION: "2.3000.9" }, fetchBaileys: async () => { throw new Error("no"); }, fetchText: async () => "" });
  assert.deepEqual(r, { version: [2, 3000, 9], source: "env" });
});
test("highestVersion and reconnectDelay", () => {
  assert.deepEqual(highestVersion([[2, 1, 1], null, [2, 1, 3]]), [2, 1, 3]);
  assert.deepEqual([1, 2, 3, 10].map(n => reconnectDelay(n)), [2500, 5000, 10000, 60000]);
});

test("provider caches and falls back to undefined", async () => {
  const { createWaVersionProvider } = await import("../server/wa-version.js");
  let calls = 0; const log = { log() {}, error() {} };
  const p = createWaVersionProvider({ env: {}, log, fetchBaileys: async () => { calls++; return { version: [2, 3000, 7] }; }, fetchText: async () => { throw new Error("x"); } });
  assert.deepEqual(await p(), [2, 3000, 7]); await p(); assert.equal(calls, 1);
  const bad = async () => { throw new Error("x"); };
  assert.equal(await createWaVersionProvider({ env: {}, log, fetchBaileys: bad, fetchText: bad })(), undefined);
});
