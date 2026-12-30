// Rooms with a name given by a person, the newest first: { name, secret }.
const KEY = "webvideochat.recent";
const MAX_ROOMS = 6;
const RANDOM_NAME = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Typed by hand or changed by a messenger, it is still the same room. */
export const sameName = (name) => name.normalize("NFC").toLowerCase();

export function recentRooms() {
  try {
    const list = JSON.parse(localStorage.getItem(KEY)) ?? [];
    // Before 0.10.0 a room had no secret: nothing can open it now.
    const rooms = list.filter((r) => r?.secret);
    if (rooms.length < list.length) save(rooms);
    return rooms;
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
