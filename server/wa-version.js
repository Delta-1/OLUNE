// WhatsApp Web protocol version selection.
// WhatsApp rejects stale versions with 405 "Connection Failure" before any QR is
// emitted. Baileys' own source (master Defaults) can lag behind, so we compare it
// with a second public tracker and use the highest version, with an env override.
export const WA_VERSION_SOURCES = [
  { name: "wppconnect", url: "https://raw.githubusercontent.com/wppconnect-team/wa-version/main/versions.json",
    parse: text => parseVersion(JSON.parse(text)?.currentVersion) },
];

export function parseVersion(value) {
  const m = /^\s*\[?\s*(\d+)\s*[.,]\s*(\d+)\s*[.,]\s*(\d+)/.exec(String(value ?? ""));
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

export function compareVersions(a, b) {
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
}

export function highestVersion(candidates) {
  return candidates.filter(Boolean).reduce((best, v) => (!best || compareVersions(v, best) > 0 ? v : best), null);
}

// fetchBaileys: () => Promise<{version}>; fetchText: url => Promise<string>
export async function resolveWaVersion({ env = process.env, fetchBaileys, fetchText, sources = WA_VERSION_SOURCES, onWarn = () => {} }) {
  const forced = parseVersion(env.WA_VERSION);
  if (forced) return { version: forced, source: "env" };
  const found = [];
  try { const { version } = await fetchBaileys(); const v = parseVersion(version?.join(".")); if (v) found.push({ v, source: "baileys" }); }
  catch (e) { onWarn("baileys", e); }
  for (const s of sources) {
    try { const v = s.parse(await fetchText(s.url)); if (v) found.push({ v, source: s.name }); }
    catch (e) { onWarn(s.name, e); }
  }
  const best = highestVersion(found.map(f => f.v));
  if (!best) return null;
  return { version: best, source: found.find(f => compareVersions(f.v, best) === 0).source };
}

// Reconnect delay: 2.5s, doubling per consecutive failure, capped at 60s.
export function reconnectDelay(failures, base = 2500, cap = 60000) {
  return Math.min(cap, base * 2 ** Math.max(0, failures - 1));
}

// Cached provider (1h). Returns undefined when nothing resolves (Baileys then uses its built-in version).
export function createWaVersionProvider({ fetchBaileys, fetchText = defaultFetchText, env = process.env, ttlMs = 3600000, log = console, now = Date.now } = {}) {
  let cached = null, at = 0;
  return async function waVersion() {
    if (cached && now() - at < ttlMs) return cached;
    try {
      const r = await resolveWaVersion({ env, fetchBaileys, fetchText, onWarn: (src, e) => log.error?.(`WA version via ${src} failed: ${e?.message || e}`) });
      if (r) { cached = r.version; at = now(); log.log?.(`WA version ${r.version.join(".")} (${r.source})`); }
    } catch (e) { log.error?.(`WA version resolution failed: ${e?.message || e}`); }
    return cached ?? undefined;
  };
}
async function defaultFetchText(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}
