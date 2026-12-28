// Keeps the whole page in the phone: it opens at once, and also when the
// address of the site is blocked. The calls themselves then go over the public
// servers or by link.
//
// The line below is filled in by server/page.js. A change of any file changes
// it, and that is how the browser learns about a new version.
const PAGE = {"base":"/video-chat/","room":"404.html","version":"c4126c321481a4b3","files":{"css/styles.css":"2cb293b0772e6a0d832041c41bcad1bacd8bfd06249090f30a782a33db3a1221","icons/icon-180.png":"701aff3dd552312477f819c4c5e73c4c75c36b1582497ee720870743aac14a76","icons/icon-192.png":"45131e2c8a7eee88837e90aa4eb89cb43577767910ca0a3a443974f6a928144f","icons/icon-512.png":"259b3bda6979f5451747096d1bd18cd202a21acfae72d82c25e8cf6c69c8b1d1","index.html":"89d8ebb74ff446de022ebff02b0972cbd0bd5f091704c18272f885531485b443","js/boot.js":"2e52aaed9099dd95f49aea37c243cc1c471a003735f2e6b8bdf526179260cdf8","js/bytes.js":"d67b30ec066a564f17c7c7ce05422311fa95eea9bcc39d3036a3693902f20c07","js/call.js":"722d6e705e18f9800b092d81ab45d8a13d47e60d584387e2e4669cfe24b37bf0","js/channels.js":"25df8dd47a9373fef0cac02eab57cab1fcfb972359911d8212b548f682843eb4","js/chat.js":"bfff0e08504746a790cf40ade978d566f63b5c07011c9cd11c91994b5f3011c2","js/check.js":"a1b39d046859bea907dbd6655420cf5dcea161eedf955d483246d3eb23b7e8b3","js/device.js":"06aef15153b9ed967275814478d83e346eb51d030dfea954a4ebd27c6fad0665","js/i18n.js":"8842c37d633ff04340ac18286ba6251d3c37fb3002bc7bb538df4c5789e40d8e","js/icons.js":"6c170d7afd9196a13797a653e6aca0b9d41c0b4af54a96a9d924e44021d4ca38","js/invite.js":"11768a12434da01a4826c9189f3d063dafbcd71457a8f6076e8a252dd73490f9","js/logger.js":"7ea55b0a13dd201a400224dec05299a8c6f52bc24bd45dcf89bf9af5184b305e","js/offline.js":"e38cba9d70c25ffed5850f5f28722a58cfdba852bddbd524be17e7ede046d1c7","js/relay.js":"2b3ee569a7120ba3360ce0da15632f8ac6c62dfbc79ead32e49ad711b54791a9","js/rooms.js":"0699c59b2947225b5f8cbda620711f87ef6496a387d6f22de2a8767eadd2736d","js/secret.js":"3bff09ad448f5fdd7011e9f875b908ef5f505d681fb83860b36c756b2a4159c1","js/servers.js":"366bd2eec2c4f3bae7e3a0a3904249442b48bd9ee58641df6ca904465f5a1cf8","js/signaling.js":"3f9a8102c8783d9e733f9cfe14ea93bf78ba17808977a4cf1cca6ede53fe06be","js/site.js":"e48ee7dabed235d1bb000db351b047d90a9da7ea2372da32330fc3d7f9128922","js/ui.js":"0c367024c0fec4a4b881cc8a51d16f3f3c3833448e7224f8486fac7e297e67d7","js/vendor/secp256k1.js":"c4eea2dff275b7c37b4a80c420babb88ee83b6c9d51c39f9c8aff2e5d1ebfc10","js/version.js":"0b4bb7fc63c9c1de79dfd349d675cd63cc5f3a34bf38117ae9a37899c94878b6","js/words.js":"536e183eb3b2d183f4ab7ea559f2cba1b0ef15288ed05d2dbf188bfb75ac1a88","manifest.json":"74ddbd681cebc779d769f49b1f0491afdf63da4114659b65c7a09323d52a30b6","404.html":"fe99a72c9bc496a50eef2e7f8fcb5cb0e5e71f1571b043da2fdf44ef9f9173ec"}};

// Other sites can share this origin (github.io), so the folder is in the name.
const PREFIX = `webvideochat ${PAGE.base} `;
const CACHE = PREFIX + PAGE.version;
// A page from the phone has to be as strict as one from the network. The rest
// is about the way here: the body is unpacked already.
const SAVED_HEADERS = ["content-type", "content-security-policy", "x-content-type-options", "x-frame-options", "referrer-policy"];

async function sha256(bytes) {
  const sum = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return [...sum].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// All or nothing: with one file missing, cut or replaced by a provider's page
// nothing is written, the previous version stays, and the browser tries later.
async function download() {
  const files = await Promise.all(Object.entries(PAGE.files).map(async ([file, sum]) => {
    const res = await fetch(PAGE.base + file, { cache: "reload" });
    const body = await res.arrayBuffer();
    if (await sha256(body) !== sum) throw new Error(`${file} came damaged`);
    return [PAGE.base + file, new Response(body, { headers: SAVED_HEADERS.flatMap((h) => (res.headers.has(h) ? [[h, res.headers.get(h)]] : [])) })];
  }));
  const cache = await caches.open(CACHE);
  for (const [address, response] of files) await cache.put(address, response);
}

let saving = null;
const savePage = () => saving ??= download().finally(() => { saving = null; });

self.addEventListener("install", (e) => e.waitUntil(savePage().then(() => self.skipWaiting())));

// A page that is open now has already loaded what it needs, so removing the old
// version does not touch a call.
self.addEventListener("activate", (e) => e.waitUntil((async () => {
  for (const name of await caches.keys()) {
    if (name.startsWith(PREFIX) && name !== CACHE) await caches.delete(name);
  }
})()));

self.addEventListener("fetch", (e) => {
  const { pathname, origin } = new URL(e.request.url);
  if (e.request.method !== "GET" || origin !== location.origin || !pathname.startsWith(PAGE.base)) return;
  let file = pathname.slice(PAGE.base.length);
  if (file === "") file = "index.html";
  else if (file.startsWith("r/")) file = PAGE.room;
  if (!(file in PAGE.files)) return; // config, health, log
  const saved = caches.open(CACHE).then((cache) => cache.match(PAGE.base + file)).catch(() => null);
  e.respondWith(saved.then((response) => response ?? fetch(e.request)));
  // The phone has cleared its storage: save the page again.
  e.waitUntil(saved.then((response) => response || savePage()).catch(() => {}));
});
