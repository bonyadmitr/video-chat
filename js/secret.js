import { concat, hex, randomBytes, utf8 } from "/video-chat/js/bytes.js";
import { signedBy } from "/video-chat/js/device.js";
import { sameName } from "/video-chat/js/rooms.js";

// The link to a room is /r/NAME#k=SECRET. A browser never sends what stands
// after "#", so neither our server nor the hosting sees it. The name is only
// for people: whoever knows it and not the secret gets nowhere.
//
// Hex and not base64: messengers cut "-" and "_" off the end of a link.
const SECRET = /[#&]k=([0-9a-f]{32})(?![0-9a-f])/i;

export const newSecret = () => hex(randomBytes(16));
export const secretFrom = (text) => text.match(SECRET)?.[1].toLowerCase() ?? null;

/**
 * What the pages of one room share. serverId and topic name the room for our
 * server and for the public ones; each of the two ways has its own key, so a
 * message recorded on one is worth nothing on the other.
 */
export async function openRoom(name, secret) {
  const bytes = Uint8Array.from(secret.match(/../g), (h) => parseInt(h, 16));
  const base = await crypto.subtle.importKey("raw", bytes, "HKDF", false, ["deriveBits"]);
  const derive = async (purpose, length) => new Uint8Array(await crypto.subtle.deriveBits(
    { name: "HKDF", hash: "SHA-256", salt: utf8.encode("webvideochat-room-2"), info: utf8.encode(`${purpose}\n${sameName(name)}`) },
    base, length * 8));
  const key = async (purpose) => crypto.subtle.importKey("raw", await derive(purpose, 32), "AES-GCM", false, ["encrypt", "decrypt"]);
  const [serverId, topic, serverKey, relayKey] = await Promise.all([
    derive("room on our server", 16), derive("topic on public servers", 16), key("key for our server"), key("key for public servers"),
  ]);
  return { serverId: hex(serverId), topic: hex(topic), serverKey, relayKey };
}

/**
 * Seals what one page says to another through somebody else's server, and signs
 * it with the key of the device. n grows with every message of the page, so a
 * message that is played again can be told by it.
 *
 * where: the room and the way. It is signed too: somebody who is in two rooms
 * with a person could otherwise carry messages from one to the other.
 */
export class Envelope {
  constructor(key, where, { pageId, device }) {
    Object.assign(this, { key, where, pageId, device, count: 0 });
  }

  async seal(msg) {
    const iv = randomBytes(12);
    const body = JSON.stringify({ ...msg, from: this.pageId, n: ++this.count });
    const { key, sign } = this.device;
    const plain = utf8.encode(JSON.stringify({ body, key, sig: await sign(`${this.where}\n${body}`) }));
    return concat(iv, new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, this.key, plain)));
  }

  /**
   * null: not from this room, or our own message come back. "forged": from
   * somebody who has the link and pretends to be another device.
   */
  async open(payload) {
    let signed;
    try {
      const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: payload.slice(0, 12) }, this.key, payload.slice(12));
      signed = new TextDecoder().decode(plain);
    } catch { return null; }
    try {
      const { body, key, sig } = JSON.parse(signed);
      const deviceId = await signedBy({ key, sig }, `${this.where}\n${body}`);
      const msg = JSON.parse(body);
      if (deviceId && msg.from === this.pageId) return null;
      return deviceId && deviceOfPage(msg.from) === deviceId ? { ...msg, deviceId } : "forged";
    } catch { return "forged"; }
  }
}

/** New on every load. The device is a part of it: knowing the page is knowing the device. */
export const newPageId = (device) => `${device.id}.${hex(randomBytes(16))}`;
const deviceOfPage = (pageId) => String(pageId).split(".")[0];
