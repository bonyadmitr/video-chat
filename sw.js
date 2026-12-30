// Keeps the whole page in the phone: it opens at once, and also when the
// address of the site is blocked. The calls themselves then go over the public
// servers or by link.
//
// The line below is filled in by server/page.js. A change of any file changes
// it, and that is how the browser learns about a new version.
const PAGE = {"base":"/video-chat/","room":"404.html","version":"a3706fff0bb9b620","files":{"css/styles.css":"e8abf9acbf7e601ea879d171277d5310d3ebbb8811b8d71647533aa5b953a93b","icons/icon-180.png":"701aff3dd552312477f819c4c5e73c4c75c36b1582497ee720870743aac14a76","icons/icon-192.png":"45131e2c8a7eee88837e90aa4eb89cb43577767910ca0a3a443974f6a928144f","icons/icon-512.png":"259b3bda6979f5451747096d1bd18cd202a21acfae72d82c25e8cf6c69c8b1d1","index.html":"1b25df8e782c220518dc6fc56d6773e27d1d3f56d6104dc222f15bf16ae21513","js/boot.js":"2e52aaed9099dd95f49aea37c243cc1c471a003735f2e6b8bdf526179260cdf8","js/bytes.js":"d67b30ec066a564f17c7c7ce05422311fa95eea9bcc39d3036a3693902f20c07","js/call.js":"5d930dcd0a37bcbe4a53bc17e26eb54859865dfc23189c7249046f25a72148f4","js/channels.js":"b5a6866a974e0858e35e96f465811a327fcf85516fec4588b0ff5359545066f7","js/chat.js":"bfff0e08504746a790cf40ade978d566f63b5c07011c9cd11c91994b5f3011c2","js/check.js":"a1b39d046859bea907dbd6655420cf5dcea161eedf955d483246d3eb23b7e8b3","js/device.js":"5b6d8ab464fc447de7fe02af7984986e3025f2dbb327411b5787d0d998574825","js/i18n.js":"cd9eba5f2e243907864839f09ca31d7be549f22d0ddbcb9a954a15c96ce576c9","js/icons.js":"6c170d7afd9196a13797a653e6aca0b9d41c0b4af54a96a9d924e44021d4ca38","js/invite.js":"11768a12434da01a4826c9189f3d063dafbcd71457a8f6076e8a252dd73490f9","js/logger.js":"7ea55b0a13dd201a400224dec05299a8c6f52bc24bd45dcf89bf9af5184b305e","js/offline.js":"62910922b036cef8f1dc54c1abd5a1b3d58a92584514515f268ce674beaa9d67","js/relay.js":"921371ab2c1d991072d116da3361d3d31f1f6161535aaded5ed46234a03edd62","js/rooms.js":"9baa48a32f7d076757fa3eb66cd380917554a915f347dfaee2d41161b4468bf5","js/route.js":"264b9f781f901f7960e543048c52a3ecc34e07626f150eabba3da576668f1b03","js/secret.js":"3bff09ad448f5fdd7011e9f875b908ef5f505d681fb83860b36c756b2a4159c1","js/servers.js":"366bd2eec2c4f3bae7e3a0a3904249442b48bd9ee58641df6ca904465f5a1cf8","js/signaling.js":"11ef481f654ddad3b619c0ace829833454aaa88ec377052789613a5a4976d033","js/site.js":"e48ee7dabed235d1bb000db351b047d90a9da7ea2372da32330fc3d7f9128922","js/ui.js":"ea999874e51b8c49fb701ae52066508a199462c756e7f71d58c598406448c82a","js/vendor/secp256k1.js":"c4eea2dff275b7c37b4a80c420babb88ee83b6c9d51c39f9c8aff2e5d1ebfc10","js/version.js":"4de9164bc95cfeea5b551a3478868f3e630d3ed21cf2e5ff55924a17d54984a1","js/words.js":"536e183eb3b2d183f4ab7ea559f2cba1b0ef15288ed05d2dbf188bfb75ac1a88","manifest.json":"74ddbd681cebc779d769f49b1f0491afdf63da4114659b65c7a09323d52a30b6","404.html":"b94274f7dca4c2d3c7e0cc02e2c5357d4fec95261fd67e023b0dd09d1c42f08c"}};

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
