// Rooms with a name given by a person, the newest first: { name, secret }.
// Before 0.10.0 there were only names; such a room has no secret, and opening
// it leads to "make a new link".
const KEY = "webvideochat.recent";
const MAX_ROOMS = 6;
const RANDOM_NAME = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Typed by hand or changed by a messenger, it is still the same room. */
export const sameName = (name) => name.normalize("NFC").toLowerCase();

export function recentRooms() {
  try {
    const list = JSON.parse(localStorage.getItem(KEY));
    return list.map((r) => (typeof r === "string" ? { name: decodeName(r), secret: null } : r))
      // 0.9.2 kept a Cyrillic name twice: in letters and in codes.
      .filter((r, i, all) => all.findIndex((other) => other.name === r.name) === i);
  } catch { return []; }
}

export function rememberRoom(name, secret) {
  if (!name || RANDOM_NAME.test(name)) return;
  save([{ name, secret }, ...recentRooms().filter((r) => sameName(r.name) !== sameName(name))].slice(0, MAX_ROOMS));
}
export const forgetRooms = () => save([]);
export const forgetRoom = (name) => save(recentRooms().filter((r) => r.name !== name));
export const knownSecret = (name) => recentRooms().find((r) => sameName(r.name) === sameName(name))?.secret ?? null;

function save(list) {
  try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* storage blocked */ }
}

/** From the address, where Cyrillic is written in codes. */
export function decodeName(text) {
  try { return decodeURIComponent(text); } catch { return text; }
}
