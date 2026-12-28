// Event log + console mirror, persisted across sessions.
//
// The buffer survives reloads and tab eviction by being mirrored into
// localStorage, so the logs are still useful AFTER a call ends (or after a
// crash/refresh) — exactly when you want to inspect what went wrong. It's
// bounded so a long call or many sessions can't OOM or blow the storage
// quota.
import { VERSION } from "/video-chat/js/version.js";
import { serverUrl } from "/video-chat/js/site.js";

const MAX_LINES = 2000;
const STORAGE_KEY = "webvideochat.logs";
// Tells apart two page loads of one browser in the server log.
const PAGE_ID = Math.random().toString(36).slice(2, 10);

// Restore prior sessions' lines so "Download logs" on the home screen shows
// the history from the call you just left.
const buffer = loadPersisted();

function loadPersisted() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.slice(-MAX_LINES) : [];
  } catch {
    return [];
  }
}

// Persisting on every line would thrash localStorage, so we mark the buffer
// dirty and flush on a timer plus on the page-hide lifecycle events (which
// are the last reliable hook before iOS Safari freezes/kills the tab).
let dirty = false;
function flush() {
  if (!dirty) return;
  dirty = false;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(buffer));
    localStorage.setItem(UNSENT_KEY, JSON.stringify(unsent));
  } catch { /* quota / private mode — keep going in-memory */ }
}
setInterval(flush, 2000);
// Not sendBeacon: it says "true" with no network at all, and the lines about the
// broken network would be dropped as delivered.
let lastWords = () => {};
/** fn runs when the page is left, before the lines are sent for the last time. */
export function beforeLeaving(fn) { lastWords = fn; }
window.addEventListener("pagehide", () => {
  lastWords();
  push("LOG", ["[ui] page is being left"]); // without it a crash looks the same
  flush();
  sendUnsent({ keepalive: true });
});
window.addEventListener("beforeunload", flush);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") { flush(); sendUnsent({ keepalive: true }); }
});

// Copy of the log for the server, so nobody has to ask a friend to download
// and forward a file. Lines wait here, also across page loads, until the
// server confirms them: they matter most when the network is bad.
const UNSENT_KEY = "webvideochat.unsent"; // boot.js writes here too
// Each is [line, page, room], or a bare line from boot.js and older versions.
// The start of a call explains why it failed, so it has to fit in here even when
// the server is closed for the whole call.
const MAX_UNSENT = 2000;
// A bad network has to manage a batch in SEND_TIMEOUT_MS, and a page being
// closed may send 64 KB at most.
const BATCH_LINES = 50;
const SEND_EVERY_MS = 5000;
const SEND_TIMEOUT_MS = 10_000;
const unsent = takeUnsent();

function takeUnsent() {
  try {
    const arr = JSON.parse(localStorage.getItem(UNSENT_KEY) || "[]");
    return Array.isArray(arr) ? arr.slice(-MAX_UNSENT) : [];
  } catch {
    return [];
  }
}

let currentRoom = null;
/** The id of the room on our server: the log shows by it who talked to whom. */
export function setLogRoom(id) {
  currentRoom = id;
  for (const entry of unsent) if (Array.isArray(entry) && entry[1] === PAGE_ID) entry[2] = id;
}
const textOf = (entry) => (Array.isArray(entry) ? entry[0] : entry);

/** The oldest lines, all of one page: another page may have been another call. */
function nextBatch() {
  const origin = (entry) => (Array.isArray(entry) ? entry.slice(1) : [PAGE_ID, currentRoom]);
  const [page, room] = origin(unsent[0]);
  const end = unsent.findIndex((entry) => { const [p, r] = origin(entry); return p !== page || r !== room; });
  return { page, room, lines: unsent.slice(0, end < 0 ? BATCH_LINES : Math.min(end, BATCH_LINES)).map(textOf) };
}

function packBatch(batch) {
  let clientId = null;
  try { clientId = localStorage.getItem("webvideochat.clientId"); } catch { /* storage blocked */ }
  return JSON.stringify({ clientId, ...batch });
}

let sending = false;
async function sendUnsent({ keepalive = false } = {}) {
  if (sending || !unsent.length) return;
  sending = true;
  const batch = nextBatch();
  try {
    const res = await fetch(serverUrl("/log"), {
      method: "POST", body: packBatch(batch), keepalive, signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
    // 400 and 413: the server will never take this batch, and keeping it would
    // block everything behind it.
    if (res.ok || res.status === 400 || res.status === 413) dropSent(batch.lines);
    sending = false;
    if (res.ok && !keepalive) await sendUnsent(); // the lines of the next page
  } catch { /* offline or blocked: the next tick retries */ }
  sending = false;
}

function dropSent(lines) {
  const sent = new Set(lines);
  for (let i = unsent.length - 1; i >= 0; i--) if (sent.has(textOf(unsent[i]))) unsent.splice(i, 1);
  dirty = true;
  flush();
}
setInterval(sendUnsent, SEND_EVERY_MS);

// "Back" revives the page with the arrays it had when it was left; saving them
// would erase what other pages have logged since.
window.addEventListener("pageshow", (e) => {
  if (!e.persisted) return;
  buffer.splice(0, buffer.length, ...loadPersisted());
  unsent.splice(0, unsent.length, ...takeUnsent());
});

function push(level, args) {
  const time = new Date().toISOString();
  // Stringify args defensively — Errors print stack, objects compress to JSON.
  const text = args
    .map((a) => {
      if (a instanceof Error) return `${a.name}: ${a.message}${a.stack ? "\n" + a.stack : ""}`;
      if (typeof a === "object") {
        try { return JSON.stringify(a); }
        catch { return String(a); }
      }
      return String(a);
    })
    .join(" ");
  // An error can quote the address, and there is the key to the room.
  const line = `${time} ${level.padEnd(5)} ${text}`.replace(/([#&][kia]=)[\w-]+/g, "$1…");
  buffer.push(line);
  unsent.push([line, PAGE_ID, currentRoom]);
  if (unsent.length > MAX_UNSENT) unsent.splice(0, unsent.length - MAX_UNSENT);
  if (buffer.length > MAX_LINES) buffer.splice(0, buffer.length - MAX_LINES);
  dirty = true;
}

export const log = (...a) => { push("LOG",   a); console.log(...a); };
export const warn = (...a) => { push("WARN",  a); console.warn(...a); };
export const error = (...a) => { push("ERROR", a); console.error(...a); };

function dump() {
  return buffer.join("\n");
}

export function hasLogs() {
  return buffer.length > 0;
}

// Force-persist now. Callers use this right after logging something critical
// just before the tab may freeze (e.g. backgrounding), since the periodic
// flush timer is suspended in the background.
export function flushLogs() {
  flush();
}

export function clearLogs() {
  buffer.length = 0;
  unsent.length = 0;
  dirty = false;
  try { localStorage.removeItem(STORAGE_KEY); } catch {}
  push("LOG", ["--- logs cleared ---"]);
  flush();
}

export function downloadLogs(filename = "webvideochat.log") {
  const blob = new Blob([dump()], { type: "text/plain" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Session marker so multiple page loads are distinguishable in one dump.
push("LOG", [`=== session start === v${VERSION} ${location.host}${location.pathname.replace(/\/r\/.*/, "/r/…")} ua="${navigator.userAgent}"`
  + ` lang=${navigator.language} net=${navigator.connection?.effectiveType || "?"}`]);
window.__bootDone?.();

// Slow start and a cold server look the same to a person ("it does not open");
// ttfb tells them apart.
const ms = (n) => `${Math.round(n)}ms`;
const nav = performance.getEntriesByType?.("navigation")?.[0];
if (nav) {
  push("LOG", [`[load] dns=${ms(nav.domainLookupEnd - nav.domainLookupStart)} connect=${ms(nav.connectEnd - nav.connectStart)}`
    + ` ttfb=${ms(nav.responseStart - nav.requestStart)} scripts-ready=${ms(performance.now())}`]);
}

// Names what the Content-Security-Policy has forbidden: a server missing there
// would be one spare way less, and nobody would know.
window.addEventListener("securitypolicyviolation", (e) => error("[csp] blocked:", e.violatedDirective, e.blockedURI));

// Capture uncaught errors and unhandled rejections so we have context if
// something goes wrong silently.
window.addEventListener("error", (e) => error("uncaught:", e.message, e.filename + ":" + e.lineno));
window.addEventListener("unhandledrejection", (e) => error("unhandled-rejection:", e.reason));
