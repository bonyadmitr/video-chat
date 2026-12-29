import { fromBase64, hex, sha256, toBase64, utf8 } from "/video-chat/js/bytes.js";
import { warn } from "/video-chat/js/logger.js";

// Everybody in a room has the same key of the room, so it does not tell who has
// written. Each device has a key of its own besides, and its id is the hash of
// that key: nobody can take the id of another device.
const CURVE = { name: "ECDSA", namedCurve: "P-256" };
const SIGNATURE = { name: "ECDSA", hash: "SHA-256" };
const idOf = async (publicKey) => hex(await sha256(publicKey)).slice(0, 32);

/** id, key (the public one, to be sent along) and sign(text). */
async function deviceOf({ publicKey, privateKey }) {
  const raw = new Uint8Array(await crypto.subtle.exportKey("raw", publicKey));
  return {
    id: await idOf(raw),
    key: toBase64(raw),
    sign: async (text) => toBase64(new Uint8Array(await crypto.subtle.sign(SIGNATURE, privateKey, utf8.encode(text)))),
  };
}

const newKeys = () => crypto.subtle.generateKey(CURVE, false, ["sign", "verify"]);
export const newDevice = async () => deviceOf(await newKeys());

/** The id of the device that has signed the text, null if the signature is wrong. */
export async function signedBy({ key, sig }, text) {
  try {
    const raw = fromBase64(key);
    const publicKey = await crypto.subtle.importKey("raw", raw, CURVE, false, ["verify"]);
    return await crypto.subtle.verify(SIGNATURE, publicKey, fromBase64(sig), utf8.encode(text)) ? await idOf(raw) : null;
  } catch { return null; }
}

const done = (request) => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

async function savedDevice() {
  const opening = indexedDB.open("webvideochat", 1);
  opening.onupgradeneeded = () => opening.result.createObjectStore("keys");
  const db = await done(opening);
  const keys = (mode) => db.transaction("keys", mode).objectStore("keys");
  try {
    // Only reading, whenever it is enough: writing can hang for half an hour in
    // an app on the home screen (https://bugs.webkit.org/show_bug.cgi?id=315804).
    const saved = await done(keys("readonly").get("device"));
    if (saved) return saved;
    const fresh = await newKeys();
    const store = keys("readwrite");
    // Another tab may have been quicker.
    const theirs = await done(store.get("device"));
    if (!theirs) await done(store.put(fresh, "device"));
    return theirs ?? fresh;
  } finally { db.close(); }
}

const STORAGE_PATIENCE_MS = 3000; // the Join button waits for this
/** This device. The private key cannot be read, not even by this page. */
export async function loadDevice() {
  const giveUp = new Promise((_, reject) => setTimeout(() => reject(new Error("the storage does not answer")), STORAGE_PATIENCE_MS));
  giveUp.catch(() => {});
  // iOS loses the connection to the storage now and then. For some the next try
  // works, others had to restart the phone
  // (https://bugs.webkit.org/show_bug.cgi?id=273827).
  for (let attempt = 1; attempt <= 3; attempt++) {
    try { return await deviceOf(await Promise.race([savedDevice(), giveUp])); }
    catch (err) { warn(`[device] no saved key, attempt ${attempt}:`, err); }
  }
  // For the others this device is then a new one after every load of the page.
  return newDevice();
}

const KNOWN = "webvideochat.devices";
const MAX_KNOWN = 200;
const known = () => {
  try {
    const list = JSON.parse(localStorage.getItem(KNOWN));
    return Array.isArray(list) ? list : [];
  } catch { return []; }
};
/** False: there has been no call with this device yet. It is remembered from now on. */
export function meetDevice(id) {
  const list = known();
  if (list.includes(id)) return true;
  try { localStorage.setItem(KNOWN, JSON.stringify([id, ...list].slice(0, MAX_KNOWN))); } catch { /* storage blocked */ }
  return false;
}
