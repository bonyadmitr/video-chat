// Keeps the whole page in the phone: it opens at once, and also when the
// address of the site is blocked. The calls themselves then go over the public
// servers or by link.
//
// The line below is filled in by server/page.js. A change of any file changes
// it, and that is how the browser learns about a new version.
const PAGE = {"base":"/video-chat/","room":"404.html","version":"e345a6e56c60dc18","files":{"css/styles.css":"bf2d113121e31661758eae3acc7583d87a34997eab45428f3b8c821c5e92a38a","icons/icon-180.png":"701aff3dd552312477f819c4c5e73c4c75c36b1582497ee720870743aac14a76","icons/icon-192.png":"45131e2c8a7eee88837e90aa4eb89cb43577767910ca0a3a443974f6a928144f","icons/icon-512.png":"259b3bda6979f5451747096d1bd18cd202a21acfae72d82c25e8cf6c69c8b1d1","index.html":"5175650b928c777e6afb9fa7fa73963d66bc0979cbdac38a69bdd0c93b30a8f6","js/boot.js":"b1d35c294850807390fee22ed839e1110dcbb855f8c77b25606326dcf9d27df6","js/call.js":"830b9df76b8f516ad36cb0f1171b03fc4dfb4bff8d6cff7bd46810e17493433b","js/channels.js":"21638e1d82358daa759eda51374f47e67cb10ea72b3f5dd8b8631029a4da5739","js/chat.js":"bfff0e08504746a790cf40ade978d566f63b5c07011c9cd11c91994b5f3011c2","js/i18n.js":"0647f61d970cf7d16c44ce45c95cd5c8b052429922179cc5802a4e253241b178","js/icons.js":"6c170d7afd9196a13797a653e6aca0b9d41c0b4af54a96a9d924e44021d4ca38","js/invite.js":"da068b4bbd53751a709745ec805051ece2dadf5a090df1d8902fd61f54cbd00f","js/logger.js":"bb4cd5f0afa40db807fe36896dc22ebff052a8d2d6c13b2b8d23e1195a6a6262","js/offline.js":"e38cba9d70c25ffed5850f5f28722a58cfdba852bddbd524be17e7ede046d1c7","js/relay.js":"28ae7fa5f31fdb04666ac7a553ea932ca99abcb3bd4b64755e9595f8c6bd15f9","js/signaling.js":"5a943e2d3d58f7f0753125746d568078efda861e534e2cb181f3fa676cabc86c","js/site.js":"379637849373a8893ed62d2a3998a8bc5343648e621ffcdaef6ad2c07263417c","js/ui.js":"6342471d085e4d9f23037fb386e953131c16e9004e14ed1fd5a170ee5cd4cc0e","js/vendor/secp256k1.js":"c4eea2dff275b7c37b4a80c420babb88ee83b6c9d51c39f9c8aff2e5d1ebfc10","js/version.js":"94531ddcc526ec1c0ed1667d064dae46027af63b748de8adad3d98daad62161d","manifest.json":"74ddbd681cebc779d769f49b1f0491afdf63da4114659b65c7a09323d52a30b6","404.html":"166aa429ec58b0e83d21e9c24c082e1125b2afee9485ef0cd1de150a727ccd75"}};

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
