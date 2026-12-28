import { log, warn } from "/video-chat/js/logger.js";

// Signaling without our server: two pages meet at public servers of two
// unrelated networks, Nostr and MQTT. All are used at once, a message is taken
// from whichever brings it first, so any one that both people can reach is
// enough. All answered from home providers in Russia in December 2026. Most stand
// at small hosting companies on purpose: from there connections to Cloudflare,
// Amazon and OVH (the last four) freeze within a minute.
const SERVERS = [
  { type: "nostr", url: "wss://nostrelay.circum.space" },
  { type: "nostr", url: "wss://relay.mostro.network" },
  { type: "nostr", url: "wss://relay.guggero.org" },
  { type: "nostr", url: "wss://relay.snort.social" },
  { type: "nostr", url: "wss://relay.nostr.com" },
  { type: "nostr", url: "wss://nostr.bitcoiner.social" },
  { type: "nostr", url: "wss://relay.primal.net" },
  { type: "mqtt", url: "wss://broker.emqx.io:8084/mqtt" },
  { type: "mqtt", url: "wss://broker.hivemq.com:8884/mqtt" },
  { type: "mqtt", url: "wss://test.mosquitto.org:8081/mqtt" },
];
const KEEPALIVE_S = 60;
const CONNECT_TIMEOUT_MS = 15_000;
const TICK_MS = 2000;
const CALM_HELLO_MS = 10_000;
const EAGER_FOR_MS = 120_000;
const ECHO_TIMEOUT_MS = 20_000;
// From Russia connections to big foreign clouds freeze every 40-55 s: one call
// took 430 reconnects. A connection that lived this long is not one of those.
const LASTING_MS = 120_000;
const LONGEST_PAUSE_MS = 5 * 60_000;
const FROZEN_PAGE_MS = 15_000;
const LOGGED_DROPS = 2; // of each server, the rest are counted
const DROPS_LOG_MS = 5 * 60_000;
const MAX_PAYLOAD_BYTES = 64 * 1024;
const PEER_TIMEOUT_MS = 35_000;
const BATCH_MS = 80;
const ASK_AGAIN_MS = 500;
const utf8 = new TextEncoder();
// The other person has the room key too, and that can be anyone who guessed the name.
const isCount = (n) => Number.isSafeInteger(n) && n >= 0;
const hex = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");

function concat(...parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

// --- The five MQTT 3.1.1 packets needed here ---

function mqttString(text) {
  const bytes = utf8.encode(text);
  return concat([bytes.length >> 8, bytes.length & 255], bytes);
}

function mqttPacket(head, ...parts) {
  const body = concat(...parts);
  const length = [];
  let n = body.length;
  do { length.push((n % 128) | (n > 127 ? 128 : 0)); n = Math.floor(n / 128); } while (n);
  return concat([head], length, body);
}

/** Splits received bytes into packets; a packet may span WebSocket messages. */
export function takePackets(buffer, maxBytes = MAX_PAYLOAD_BYTES * 2) {
  const packets = [];
  let at = 0;
  for (;;) {
    let size = 0, shift = 1, i = at + 1, byte;
    do {
      if (i >= buffer.length) return { packets, rest: buffer.slice(at) };
      byte = buffer[i++];
      size += (byte & 127) * shift;
      shift *= 128;
    } while (byte & 128);
    if (size > maxBytes) throw new Error("packet too large");
    if (i + size > buffer.length) return { packets, rest: buffer.slice(at) };
    packets.push({ type: buffer[at] >> 4, body: buffer.slice(i, i + size) });
    at = i + size;
  }
}

/** One public server: keeps the connection, hands over payloads of the topic. */
class PublicServer {
  constructor(options, topic, { onPayload, onReady, canSpare }) {
    Object.assign(this, options, { topic, onReady, canSpare, ready: false, stopped: false, failures: 0, drops: 0, unlogged: 0 });
    this.host = new URL(this.url).host;
    this.notes = new Set();
    this.onPayload = (payload) => { this.unansweredSince = null; onPayload(payload); };
    this._connect();
  }

  _connect() {
    this.retryTimer = null;
    this.unansweredSince = null;
    this.ws = this._open();
    this.ws.onclose = (e) => this._lost(`closed, code ${e?.code}`);
    // An overloaded server accepts the connection and never answers.
    this.patience = setTimeout(() => this._lost("no answer"), CONNECT_TIMEOUT_MS);
  }

  _lost(why) {
    this.ws.onclose = this.ws.onmessage = null;
    this.ws.close();
    clearTimeout(this.patience);
    clearInterval(this.pingTimer);
    if (this.stopped) return;
    const wasReady = this.ready;
    this.ready = false;
    const livedMs = wasReady ? Date.now() - this.readyAt : 0;
    const spare = this.canSpare(this);
    if (livedMs > LASTING_MS || (wasReady && !spare)) this.failures = 0;
    this._logLoss(why, wasReady, livedMs);
    const growing = 1000 * 2 ** this.failures++;
    if (spare) this.pauseMs = Math.min(growing, LONGEST_PAUSE_MS);
    else this.pauseMs = Math.min(growing, 30_000);
    this.retryTimer = setTimeout(() => this._connect(), this.pauseMs);
  }

  _logLoss(why, wasReady, livedMs) {
    if (!wasReady) {
      if (!this.unreachable) log(`[relay] ${this.host} cannot connect: ${why}`);
      this.unreachable = true;
    } else if (++this.drops <= LOGGED_DROPS) log(`[relay] ${this.host} lost after ${Math.round(livedMs / 1000)}s: ${why}`);
    else this.unlogged++;
  }

  /** What the server itself has to say, each thing once. */
  _note(text) {
    if (typeof text !== "string" || this.notes.size >= 5 || this.notes.has(text)) return;
    this.notes.add(text);
    log(`[relay] ${this.host} says: ${text.slice(0, 150)}`);
  }

  /** The spare way may be needed now: no more long pauses. */
  wake() {
    this.failures = 0;
    if (this.stopped || !this.retryTimer) return;
    clearTimeout(this.retryTimer);
    this._connect();
  }

  // Subscribed: from now on we hear the others.
  _subscribed() {
    if (this.ready) return;
    clearTimeout(this.patience);
    this.ready = true;
    this.readyAt = Date.now();
    if (this.unreachable || this.drops <= LOGGED_DROPS) log(`[relay] ${this.host} ready`);
    this.unreachable = false;
    this.onReady();
  }

  /** Resolves when the message has been handed to the socket. */
  async publish(payload) {
    if (!this.ready) return;
    // Our own messages come back to us. When they do not, the connection is
    // dead, though after a change of network it can look open for minutes.
    if (this.unansweredSince && Date.now() - this.unansweredSince > ECHO_TIMEOUT_MS) { this._lost("no echo"); return; }
    this.unansweredSince ??= Date.now();
    await this._publish(payload);
  }

  stop() {
    this.stopped = true;
    clearTimeout(this.retryTimer);
    this._lost();
    this.ready = false;
  }
}

class MqttServer extends PublicServer {
  _open() {
    let rest = new Uint8Array();
    const ws = new WebSocket(this.url, "mqtt");
    ws.binaryType = "arraybuffer";
    ws.onopen = () => {
      const auth = this.user ? 0xc0 : 0;
      ws.send(mqttPacket(0x10, mqttString("MQTT"), [4, 2 | auth, 0, KEEPALIVE_S],
        mqttString("wvc" + hex(crypto.getRandomValues(new Uint8Array(8)))),
        ...(this.user ? [mqttString(this.user), mqttString(this.password)] : [])));
    };
    ws.onmessage = ({ data }) => {
      let taken;
      try { taken = takePackets(concat(rest, new Uint8Array(data))); }
      catch { this._lost("broken packet"); return; }
      rest = taken.rest;
      for (const { type, body } of taken.packets) {
        if (type === 2 && body[1] !== 0) { // CONNACK, refused
          this._lost(`refused, code ${body[1]}`);
          return;
        } else if (type === 2) {
          ws.send(mqttPacket(0x82, [0, 1], mqttString(this.topic), [0]));
          this.pingTimer = setInterval(() => ws.send(mqttPacket(0xc0)), KEEPALIVE_S * 500);
        } else if (type === 9) { // SUBACK
          this._subscribed();
        } else if (type === 3) { // PUBLISH, QoS 0
          this.onPayload(body.slice(2 + (body[0] << 8 | body[1])));
        }
      }
    };
    return ws;
  }

  _publish(payload) { this.ws.send(mqttPacket(0x30, mqttString(this.topic), payload)); }
}

// Every Nostr message has to be signed. The key means nothing here (the real
// protection is the room key), so it is new on every page.
let nostrKey = null, keyFailed = false;
function getNostrKey() {
  nostrKey ??= import("/video-chat/js/vendor/secp256k1.js").then(({ schnorr, utils }) => {
    const secret = utils.randomSecretKey();
    return { pubkey: hex(schnorr.getPublicKey(secret)), sign: async (id) => hex(await schnorr.signAsync(id, secret)) };
  });
  nostrKey.catch((err) => { // the next message tries again
    nostrKey = null;
    if (!keyFailed) warn("[relay] the key for Nostr is not loaded, all Nostr servers are useless:", err);
    keyFailed = true;
  });
  return nostrKey;
}
const NOSTR_KIND = 24133; // 20000-29999: passed on, not stored

let lastEvent = {}; // the same one goes to every Nostr server, sign it once
function nostrEvent(topic, payload) {
  if (lastEvent.payload !== payload) lastEvent = { payload, text: signEvent(topic, payload) };
  return lastEvent.text;
}
async function signEvent(topic, payload) {
  const { pubkey, sign } = await getNostrKey();
  let binary = "";
  for (const b of payload) binary += String.fromCharCode(b);
  const event = { pubkey, created_at: Math.floor(Date.now() / 1000), kind: NOSTR_KIND, tags: [["t", topic]], content: btoa(binary) };
  const id = new Uint8Array(await crypto.subtle.digest("SHA-256",
    utf8.encode(JSON.stringify([0, event.pubkey, event.created_at, event.kind, event.tags, event.content]))));
  return JSON.stringify(["EVENT", { ...event, id: hex(id), sig: await sign(id) }]);
}

class NostrServer extends PublicServer {
  _open() {
    const ws = new WebSocket(this.url);
    // No "since": with a wrong clock on the phone it would hide everything.
    ws.onopen = () => ws.send(JSON.stringify(["REQ", "room", { kinds: [NOSTR_KIND], "#t": [this.topic] }]));
    ws.onmessage = ({ data }) => {
      let msg;
      try { msg = JSON.parse(data); } catch { return; }
      if (!Array.isArray(msg)) return;
      if (msg[0] === "EOSE") this._subscribed();
      else if (msg[0] === "CLOSED") { this._note(msg[2]); ws.close(); }
      else if (msg[0] === "NOTICE") this._note(msg[1]);
      else if (msg[0] === "OK" && !msg[2]) this._note(msg[3]);
      else if (msg[0] === "EVENT" && typeof msg[2]?.content === "string") {
        try { this.onPayload(Uint8Array.from(atob(msg[2].content), (c) => c.charCodeAt(0))); } catch { /* not ours */ }
      }
    };
    return ws;
  }

  async _publish(payload) {
    const text = await nostrEvent(this.topic, payload);
    if (this.ws.readyState === WebSocket.OPEN) this.ws.send(text);
  }
}

// The servers are open to anyone, so they see neither the room name nor a
// readable message. Slow on purpose: a short room name could be guessed.
async function deriveRoomSecrets(room) {
  const base = await crypto.subtle.importKey("raw", utf8.encode(room), "PBKDF2", false, ["deriveBits"]);
  const bits = new Uint8Array(await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: utf8.encode("webvideochat-relay-1"), iterations: 600_000 }, base, 384));
  return {
    key: await crypto.subtle.importKey("raw", bits.slice(0, 32), "AES-GCM", false, ["encrypt", "decrypt"]),
    topic: `wvc/${hex(bits.slice(32))}`,
  };
}

/**
 * Events: "peer" (someone is here, or their state changed), "peer-lost",
 * "peer-bye", "signal" (offer / answer / ice / renegotiate from the peer),
 * "replaced" (the same device has opened the room in a newer page).
 *
 * accepts(deviceId): may this device become our peer.
 * getState() returns what the other side has to know about us:
 * { server: true | false | null, iceServers, iceAge } (null: not known yet).
 *
 * How two pages meet: everyone says hello with the page it is talking to in
 * "with". A page becomes our peer only when its hello names OUR page id, which
 * is new on every load: anyone can record old messages and play them again.
 */
export class RelaySignaling extends EventTarget {
  constructor({ deviceId, getState, accepts = () => true, servers = SERVERS }) {
    super();
    Object.assign(this, { deviceId, getState, accepts, serverList: servers });
    // Now, while our own server still gives out files.
    if (servers.some((s) => s.type === "nostr")) getNostrKey().catch(() => {});
    this.pageId = hex(crypto.getRandomValues(new Uint8Array(8)));
    this.peer = null; // { pageId, deviceId, openedAt, server, iceAge, iceServers, iceAt, got, seenAt }
    this.greeted = null; // page id of somebody we answer, not our peer yet
    this.exchanges = new Map(); // by page id: numbering must survive losing and finding the same page
    this.servers = [];
    this.seen = new Set();
    this.heard = new Set(); // pages already mentioned in the log
    this.stopped = false;
  }

  get ready() { return this.servers.some((s) => s.ready); }
  get readyCount() { return this.servers.filter((s) => s.ready).length; }

  // A server that keeps freezing may rest only while nobody needs it: both
  // people are on our own server, and here they hear each other through others.
  _canSpare(server) {
    return this.getState().server === true && this.peer?.server === true
      && this.servers.filter((s) => s !== server && s.ready).length >= 2;
  }

  wake() { for (const s of this.servers) s.wake(); }

  async join(room) {
    this.openedAt = Date.now();
    const { key, topic } = await deriveRoomSecrets(room);
    if (this.stopped) return;
    this.key = key;
    const handlers = { onPayload: (payload) => this._receive(payload), onReady: () => this._hello(), canSpare: (s) => this._canSpare(s) };
    this.servers = this.serverList.map((s) => new (s.type === "nostr" ? NostrServer : MqttServer)(s, topic, handlers));
    this.tickedAt = this.dropsLoggedAt = Date.now();
    this.timer = setInterval(() => this._tick(), TICK_MS);
  }

  _tick() {
    const now = Date.now();
    // After a sleep every connection looks dead at once, which says nothing
    // about the servers.
    if (now - this.tickedAt > FROZEN_PAGE_MS) this.wake();
    this.tickedAt = now;
    if (now - this.dropsLoggedAt > DROPS_LOG_MS) this._logDrops(now);
    if (this.peer && now - this.peer.seenAt > PEER_TIMEOUT_MS) {
      this.peer = null;
      this.wake();
      this._emit("peer-lost");
    }
    const { server } = this.getState();
    const eager = this.peer ? this.peer.got < this.exchange.sent.length : now - this.openedAt < EAGER_FOR_MS;
    if (eager || server !== this.lastServer || now - this.helloAt > CALM_HELLO_MS) this._hello();
    if (this.peer) this._emit("peer", this.peer);
  }

  _logDrops(now) {
    const often = this.servers.filter((s) => s.unlogged);
    if (often.length) {
      log(`[relay] ${this.readyCount}/${this.servers.length} ready, more drops in ${Math.round((now - this.dropsLoggedAt) / 60_000)} min: `
        + often.map((s) => `${s.host} x${s.unlogged}`).join(", "));
    }
    for (const s of often) s.unlogged = 0;
    this.dropsLoggedAt = now;
  }

  _hello() {
    const { server, iceServers, iceAge } = this.getState();
    const partner = this.greeted ?? this.peer?.pageId ?? null;
    const exchange = this.exchanges.get(partner);
    if (server !== true && this.lastServer === true) this.wake();
    this.lastServer = server;
    this.helloAt = Date.now();
    // Passwords of TURN go only to a peer who has none or older ones: our
    // server, which gives them out, may be closed for that side.
    const peerNeedsIce = this.peer && iceAge !== null && (this.peer.iceAge === null || iceAge < this.peer.iceAge - 60);
    return this._send({
      type: "hello", with: partner, openedAt: this.openedAt, server, iceAge,
      sent: exchange?.sent.length ?? 0, got: exchange?.nextSeq ?? 0,
      ...(peerNeedsIce ? { iceServers } : {}),
    });
  }

  async _send(msg) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const plain = utf8.encode(JSON.stringify({ ...msg, from: this.pageId, deviceId: this.deviceId, id: hex(iv) }));
    const payload = concat(iv, new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, this.key, plain)));
    await Promise.all(this.servers.map((s) => s.publish(payload).catch(() => {})));
  }

  async _receive(payload) {
    if (payload.length > MAX_PAYLOAD_BYTES) return;
    let msg;
    try {
      const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: payload.slice(0, 12) }, this.key, payload.slice(12));
      msg = JSON.parse(new TextDecoder().decode(plain));
    } catch { return; } // not ours: anyone can publish there
    if (this.stopped || msg.from === this.pageId || this.seen.has(msg.id)) return;
    this.seen.add(msg.id);
    if (this.seen.size > 2000) this.seen.delete(this.seen.values().next().value);

    if (msg.type === "hello") this._onHello(msg);
    else if (msg.to !== this.pageId || msg.from !== this.peer?.pageId) return;
    else if (msg.type === "bye") this._emit("peer-bye");
    else if (msg.type === "signal") this._inOrder(msg);
    else if (msg.type === "again" && isCount(msg.seq)) for (let i = msg.seq; i < this.exchange.sent.length; i++) this._sendBatch(i);
  }

  _onHello(hello) {
    const { from, deviceId, openedAt, with: partner } = hello;
    if (![openedAt, hello.sent, hello.got].every(isCount)) return;
    if (deviceId === this.deviceId) { // another page of this device: the newer one stays
      if (openedAt > this.openedAt) { this.stop(); this._emit("replaced"); }
      return;
    }
    const isPeer = from === this.peer?.pageId;
    if (!isPeer) {
      // Two people in a call hear nobody else, except a reload of the peer.
      if (this.peer && (this.peer.deviceId !== deviceId || openedAt <= this.peer.openedAt)) {
        if (this.peer.deviceId !== deviceId) this._logOnce(deviceId, "a third device is here, not let in");
        return;
      }
      if (!this.accepts(deviceId)) { this._logOnce(deviceId, "a third device is here, not let in"); return; }
      if (partner !== this.pageId) {
        this._logOnce(from, "somebody is heard, no sign yet that they hear us");
        if (partner === null) { this.greeted = from; this._hello(); }
        return;
      }
      this.peer = { pageId: from, deviceId, openedAt };
      this.greeted = null;
      if (!this.exchanges.has(from)) {
        this.exchanges.set(from, { outbox: [], sent: [], nextSeq: 0, expected: 0, waiting: new Map() });
      }
      this.exchange = this.exchanges.get(from);
      log("[relay] peer found");
    } else if (partner !== null && partner !== this.pageId) return;

    if (this.peer.server === true && hello.server !== true) this.wake();
    const knewPasswords = this.peer.iceAge ?? null;
    Object.assign(this.peer, { server: hello.server, iceAge: hello.iceAge, got: hello.got, seenAt: Date.now() });
    if (Array.isArray(hello.iceServers) && isCount(hello.iceAge)) {
      this.peer.iceServers = hello.iceServers;
      this.peer.iceAt = Date.now() - hello.iceAge * 1000;
    }
    // They have to know us too, and get the TURN passwords if they lack them.
    if (!isPeer || partner === null || (knewPasswords !== null && hello.iceAge === null)) this._hello();
    if (partner === this.pageId) this._askMissing(hello.sent);
    this._emit("peer", this.peer);
  }

  _logOnce(who, text) {
    if (this.heard.size >= 20 || this.heard.has(who)) return;
    this.heard.add(who);
    log(`[relay] ${text}`);
  }

  forgetPeer() {
    this.peer = null;
    this.greeted = null;
  }

  // MQTT brokers silently drop part of a burst (seen: 13 of 20 messages), and
  // ICE candidates come in bursts. So they travel in batches, and the receiver
  // asks again for a batch it has missed.
  signal(msg) {
    if (!this.peer) return false;
    const { exchange } = this;
    exchange.outbox.push(msg);
    this.batchTimer ??= setTimeout(() => {
      this.batchTimer = null;
      this._sendBatch(exchange.sent.push(exchange.outbox) - 1);
      exchange.outbox = [];
      // The last batch has nothing after it that would reveal its loss; hello
      // carries the number of batches.
      clearTimeout(this.confirmTimer);
      this.confirmTimer = setTimeout(() => this._hello(), 1000);
    }, BATCH_MS);
    return true;
  }

  _sendBatch(seq) {
    if (this.peer) this._send({ type: "signal", to: this.peer.pageId, seq, msgs: this.exchange.sent[seq] });
  }

  // Every server delivers in its own order, and a candidate that overtakes its
  // offer is lost for good.
  _inOrder({ seq, msgs }) {
    const { exchange } = this;
    if (!isCount(seq) || seq < exchange.nextSeq || !Array.isArray(msgs)) return;
    exchange.waiting.set(seq, msgs);
    while (exchange.waiting.has(exchange.nextSeq)) {
      const batch = exchange.waiting.get(exchange.nextSeq);
      exchange.waiting.delete(exchange.nextSeq++);
      for (const msg of batch) this._emit("signal", msg);
    }
    this._askMissing(Math.max(exchange.nextSeq, ...exchange.waiting.keys()));
  }

  // Asks until it gets them: the request can be lost too.
  _askMissing(upTo) {
    const { exchange } = this;
    exchange.expected = Math.max(exchange.expected, upTo);
    if (this.askTimer || exchange.nextSeq >= exchange.expected || !this.peer || this.stopped) return;
    this._send({ type: "again", to: this.peer.pageId, seq: exchange.nextSeq });
    this.askTimer = setTimeout(() => { this.askTimer = null; this._askMissing(0); }, ASK_AGAIN_MS);
  }

  _emit(type, detail) { this.dispatchEvent(new CustomEvent(type, { detail })); }

  async stop({ bye = false } = {}) {
    if (this.stopped) return;
    this.stopped = true;
    clearInterval(this.timer);
    for (const timer of [this.batchTimer, this.confirmTimer, this.askTimer]) clearTimeout(timer);
    if (bye && this.peer) await this._send({ type: "bye", to: this.peer.pageId });
    for (const s of this.servers) s.stop();
  }
}
