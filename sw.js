// Keeps the whole page in the phone: it opens at once, and also when the
// address of the site is blocked. The calls themselves then go over the public
// servers or by link.
//
// The line below is filled in by server/page.js. A change of any file changes
// it, and that is how the browser learns about a new version.
const PAGE = {"base":"/video-chat/","room":"404.html","version":"97ecf97f128a9b28","files":{"css/styles.css":"bf2d113121e31661758eae3acc7583d87a34997eab45428f3b8c821c5e92a38a","icons/icon-180.png":"701aff3dd552312477f819c4c5e73c4c75c36b1582497ee720870743aac14a76","icons/icon-192.png":"45131e2c8a7eee88837e90aa4eb89cb43577767910ca0a3a443974f6a928144f","icons/icon-512.png":"259b3bda6979f5451747096d1bd18cd202a21acfae72d82c25e8cf6c69c8b1d1","index.html":"9305ba006a8e6d78091a0da148609f6d0dc3388bb5f7e4928b0bb6337edcc556","js/boot.js":"db702587d56723303fb8a6fc4984cc06be3c5619ddb4bafa086efc0ce4f8655d","js/call.js":"4ef8e7b2dd0d772b0c3a707e0739ea1448ec55184172e819cef5869a10adba0f","js/channels.js":"39c92fedf26ae25671786799fe434ed8bd6b1b6dda9db55b8a3003095744b0b5","js/chat.js":"bfff0e08504746a790cf40ade978d566f63b5c07011c9cd11c91994b5f3011c2","js/i18n.js":"0647f61d970cf7d16c44ce45c95cd5c8b052429922179cc5802a4e253241b178","js/icons.js":"6c170d7afd9196a13797a653e6aca0b9d41c0b4af54a96a9d924e44021d4ca38","js/invite.js":"f4815dee0b6138a380594cf0b142ec4c652aabe4c7c2a0f56d5afd97563a99f7","js/logger.js":"d80ca000e025fad565f892472b1b6edfd65303f412126f0b8ffbedd2807e3c0c","js/offline.js":"e38cba9d70c25ffed5850f5f28722a58cfdba852bddbd524be17e7ede046d1c7","js/relay.js":"d5e5a788071496cd3b10620e6c600d29ced579517d798d387d93e40357373075","js/signaling.js":"5a943e2d3d58f7f0753125746d568078efda861e534e2cb181f3fa676cabc86c","js/site.js":"379637849373a8893ed62d2a3998a8bc5343648e621ffcdaef6ad2c07263417c","js/ui.js":"b2e5ccb3fec50bf5210350656401e15a53b469f5458004a0894d2d28628994ce","js/vendor/secp256k1.js":"c4eea2dff275b7c37b4a80c420babb88ee83b6c9d51c39f9c8aff2e5d1ebfc10","js/version.js":"2105445ab34b974276d54f628d0ba9ec242a762b0322c74321ad8ca2abfb687e","manifest.json":"74ddbd681cebc779d769f49b1f0491afdf63da4114659b65c7a09323d52a30b6","404.html":"5d84bf579a9c31572883f7bd5464d96bbde3f4ab2fad5e583babd07d87b0dfe7"}};

// Other sites can share this origin (github.io), so the folder is in the name.
const PREFIX = `webvideochat ${PAGE.base} `;
const CACHE = PREFIX + PAGE.version;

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
    return [PAGE.base + file, new Response(body, { headers: { "content-type": res.headers.get("content-type") ?? "" } })];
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
