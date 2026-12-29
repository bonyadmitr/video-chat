import { log, warn } from "/video-chat/js/logger.js";
import { fromBase64, toBase64 } from "/video-chat/js/bytes.js";
import { Envelope, newPageId } from "/video-chat/js/secret.js";

const BACKOFF_STEPS = [1000, 2000, 4000, 8000, 16000];
// App-level keepalive. Once media is flowing the signaling socket goes
// silent, and an idle WS gets dropped by intermediaries (Render's free-tier
// proxy was killing it roughly every ~20s mid-call, which then triggered a
// reconnect storm). A small periodic message keeps the socket looking busy.
// The server ignores unknown message types, so this is a no-op server-side.
const KEEPALIVE_MS = 15000;

// The server closes the socket right after these: the seat went to another tab
// of this device, or two other people are in the room. Reconnecting would only
// take the seat back (two tabs evicting each other forever) or be refused again.
const FINAL_TYPES = new Set(["replaced", "room-full"]);

// The server says that somebody is in the room, but only a page that knows the
// secret counts. A frozen page answers late: then we wait as if alone, and
// "peer-joined" follows.
const ANSWER_PATIENCE_MS = 3000;

// Stable per-DEVICE clientId, persisted in localStorage so it survives a
// page reload, a tab close/reopen, and an iOS Safari tab eviction. This is
// what makes the server recognize "same browser reconnecting" and replace
// the stale socket instead of treating the reload as a brand-new second
// peer — the bug that produced the "room full" storm when a phone kept
// reopening the link with a fresh sessionStorage identity each time.
//
// Trade-off: two real tabs on the same device now share one identity, so
// the second tab evicts the first (server sends "replaced"). For a 1-on-1
// call app that's the intended "one seat per device" behaviour.
function getClientId() {
  const KEY = "webvideochat.clientId";
  let id = null;
  try { id = localStorage.getItem(KEY); } catch { /* storage blocked */ }
  if (!id) {
    id = crypto.randomUUID();
    try { localStorage.setItem(KEY, id); } catch { /* private mode */ }
  }
  return id;
}

/**
 * The connection to our server. The server passes messages on but is not
 * trusted with them: everything between the two pages is sealed with a key it
 * does not have, only the type is written outside.
 *
 * How two pages meet: each says hello and names in "with" the page it hears. A
 * page becomes our peer when its hello names OUR page id, which is new on every
 * load; so a recorded hello, or somebody without the secret, never does. Then
 * "joined" with hasPeer or "peer-joined" is emitted, never on the word of the
 * server alone.
 *
 * accepts(deviceId): may this device become our peer. "stranger": somebody with
 * the link has tried and may not.
 */
export class Signaling extends EventTarget {
  constructor(url, { device, accepts = () => true }) {
    super();
    this.url = url;
    this.ws = null;
    this.shouldReconnect = true;
    this.reconnectAttempt = 0;
    this.room = null; // see openRoom in secret.js
    this.clientId = getClientId();
    Object.assign(this, { device, accepts });
    this.pageId = newPageId(device);
    this.peerPage = null; // the page we talk to, while the server has it
    this.greeted = null; // the last page we have answered
    this.newest = new Map(); // by page id: the number of its newest message
    this._incoming = this._outgoing = Promise.resolve();
    this._reconnectTimer = null;
    this._keepaliveTimer = null;
  }

  _startKeepalive() {
    this._stopKeepalive();
    this._keepaliveTimer = setInterval(() => this._post({ type: "ping" }), KEEPALIVE_MS);
  }

  _stopKeepalive() {
    if (this._keepaliveTimer) { clearInterval(this._keepaliveTimer); this._keepaliveTimer = null; }
  }

  connect() {
    if (!this.ws || this.ws.readyState === WebSocket.CLOSED) this._connect();
  }

  _connect() {
    const ws = this.ws = new WebSocket(this.url);
    this.ws.addEventListener("open", () => {
      const wasReconnect = this.reconnectAttempt > 0;
      this.reconnectAttempt = 0;
      this.dispatchEvent(new CustomEvent("open", { detail: { reconnected: wasReconnect } }));
      // Every open (the first one, a late first one after failed attempts, a
      // reconnect) needs a join; this is the only place that sends it. After a
      // reconnect clientId tells the server to replace the previous socket.
      if (this.room) this._sendJoin();
      this._startKeepalive();
    });
    this.ws.addEventListener("message", (e) => {
      let msg;
      try { msg = JSON.parse(e.data); } catch { return; }
      if (!msg?.type) return;
      if (FINAL_TYPES.has(msg.type)) this.shouldReconnect = false;
      // One after another: opening a sealed message takes a moment, and the
      // server's own words must not overtake it.
      this._incoming = this._incoming.then(() => {
        const isCurrent = ws === this.ws && ws.readyState === WebSocket.OPEN;
        if (isCurrent || FINAL_TYPES.has(msg.type)) return this._receive(msg);
      }).catch((err) => warn("[ws] message not handled:", err));
    });
    this.ws.addEventListener("close", (e) => {
      this._stopKeepalive();
      clearTimeout(this._answerTimer);
      this.unanswered = this.peerPage = null;
      log(`[ws] close code=${e?.code ?? "?"} reason="${e?.reason || ""}" clean=${e?.wasClean} willReconnect=${this.shouldReconnect}`);
      if (!this.shouldReconnect) return;
      const delay = BACKOFF_STEPS[Math.min(this.reconnectAttempt, BACKOFF_STEPS.length - 1)];
      this.reconnectAttempt++;
      log(`[ws] reconnecting in ${delay}ms (attempt ${this.reconnectAttempt})`);
      this.dispatchEvent(new CustomEvent("reconnecting", { detail: { delay } }));
      // Re-check shouldReconnect when the timer fires: bye() may have been
      // called during the backoff window. Without this guard a hangup mid-
      // backoff still reconnected and re-joined the room — the call appeared
      // to "come back" right after the user ended it.
      this._reconnectTimer = setTimeout(() => {
        this._reconnectTimer = null;
        if (this.shouldReconnect) this._connect();
      }, delay);
    });
    this.ws.addEventListener("error", () => {
      // Errors will be followed by close; log for the timeline.
      warn("[ws] error (a close will follow)");
    });
  }

  join(room) {
    this.room = room;
    this.envelope = new Envelope(room.serverKey, room.serverId, this);
    if (this.ws?.readyState === WebSocket.OPEN) this._sendJoin();
  }

  _sendJoin() {
    this._post({ type: "join", room: this.room.serverId, clientId: this.clientId });
  }

  async _receive(msg) {
    if (msg.type === "joined") {
      this.peerPage = null;
      this.unanswered = msg;
      clearTimeout(this._answerTimer);
      if (!msg.hasPeer) { this._joined(false); return; }
      this._answerTimer = setTimeout(() => this._joined(false), ANSWER_PATIENCE_MS);
      this._hello();
    } else if (msg.type === "peer-joined") {
      this.peerPage = null; // it can be another page now
      this._hello();
    } else if (msg.type === "peer-left") {
      this.peerPage = null;
      if (this.unanswered) this._joined(false);
      else if (this.announced) { this.announced = false; this._emit("peer-left", { bye: msg.bye === true }); }
    } else if (typeof msg.box === "string") {
      await this._open(msg);
    } else if (msg.type === "stranger") {
      this._emit("stranger"); // who it was only a signed message can say
    } else if (FINAL_TYPES.has(msg.type)) {
      this._emit(msg.type, msg);
    }
  }

  async _open({ type, box }) {
    const msg = await this.envelope.open(fromBase64(box));
    if (msg === "forged") { this._emit("stranger"); return; }
    if (msg?.type !== type) return;
    if (!(msg.n > (this.newest.get(msg.from) ?? 0))) return; // played again
    this.newest.set(msg.from, msg.n);
    if (type === "hello") this._onHello(msg);
    else if (msg.from === this.peerPage && msg.to === this.pageId) this._emit(type, msg);
  }

  _onHello({ from, with: named, deviceId }) {
    if (!this.accepts(deviceId)) { this._emit("stranger", { deviceId }); return; }
    if (named !== this.pageId || this.greeted !== from) {
      this.greeted = from;
      this._hello();
    }
    if (named !== this.pageId || this.peerPage === from) return;
    this.peerPage = from;
    if (this.unanswered) this._joined(true, deviceId);
    else { this.announced = true; this._emit("peer-joined", { deviceId }); }
  }

  _hello() { this._sendSealed({ type: "hello", with: this.greeted }); }

  _joined(hasPeer, deviceId) {
    clearTimeout(this._answerTimer);
    const { role } = this.unanswered;
    this.unanswered = null;
    this.announced = hasPeer;
    this._emit("joined", { role, hasPeer, deviceId });
  }

  _emit(type, detail) { this.dispatchEvent(new CustomEvent(type, { detail })); }

  _post(msg) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg));
  }

  _sendSealed(msg) {
    const { ws } = this;
    this._outgoing = this._outgoing.then(async () => {
      const box = toBase64(await this.envelope.seal(msg));
      if (ws === this.ws) this._post({ type: msg.type, box });
    }).catch((err) => warn("[ws] message not sent:", err));
  }

  get hasPeer() { return this.peerPage !== null; }

  /** To the peer. False: it is not on the server. */
  send(msg) {
    if (!this.hasPeer || this.ws?.readyState !== WebSocket.OPEN) return false;
    this._sendSealed({ ...msg, to: this.peerPage });
    return true;
  }

  bye() {
    this._post({ type: "bye" });
    this.close();
  }

  /** Leaves without telling the peer that the call is over. */
  close() {
    this.shouldReconnect = false;
    this._stopKeepalive();
    clearTimeout(this._answerTimer);
    if (this._reconnectTimer) { clearTimeout(this._reconnectTimer); this._reconnectTimer = null; }
    this.ws?.close();
  }
}
