import { log, warn } from "/video-chat/js/logger.js";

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
const getClientId = () => rememberedId("webvideochat.clientId");
/**
 * The id the OTHER person sees. Not the clientId: whoever knows that one can
 * take the seat on our server.
 */
export const getDeviceId = () => rememberedId("webvideochat.deviceId");
function rememberedId(KEY) {
  let id = null;
  try { id = localStorage.getItem(KEY); } catch { /* storage blocked */ }
  if (!id) {
    id = crypto.randomUUID();
    try { localStorage.setItem(KEY, id); } catch { /* private mode */ }
  }
  return id;
}

export class Signaling extends EventTarget {
  constructor(url, { autoConnect = true } = {}) {
    super();
    this.url = url;
    this.ws = null;
    this.shouldReconnect = true;
    this.reconnectAttempt = 0;
    this.currentRoom = null;
    this.clientId = getClientId();
    this._reconnectTimer = null;
    this._keepaliveTimer = null;
    if (autoConnect) this._connect();
  }

  _startKeepalive() {
    this._stopKeepalive();
    this._keepaliveTimer = setInterval(() => this.send({ type: "ping" }), KEEPALIVE_MS);
  }

  _stopKeepalive() {
    if (this._keepaliveTimer) { clearInterval(this._keepaliveTimer); this._keepaliveTimer = null; }
  }

  connect() {
    if (!this.ws || this.ws.readyState === WebSocket.CLOSED) this._connect();
  }

  _connect() {
    this.ws = new WebSocket(this.url);
    this.ws.addEventListener("open", () => {
      const wasReconnect = this.reconnectAttempt > 0;
      this.reconnectAttempt = 0;
      this.dispatchEvent(new CustomEvent("open", { detail: { reconnected: wasReconnect } }));
      // Every open (the first one, a late first one after failed attempts, a
      // reconnect) needs a join; this is the only place that sends it. After a
      // reconnect clientId tells the server to replace the previous socket.
      if (this.currentRoom) this._sendJoin(this.currentRoom);
      this._startKeepalive();
    });
    this.ws.addEventListener("message", (e) => {
      let msg;
      try { msg = JSON.parse(e.data); } catch { return; }
      if (!msg?.type) return;
      if (FINAL_TYPES.has(msg.type)) this.shouldReconnect = false;
      // Dispatch the typed event keyed by message type. We deliberately do
      // NOT also dispatch a generic "message" event — nobody listens to it
      // and the consumer pattern is one-listener-per-type.
      this.dispatchEvent(new CustomEvent(msg.type, { detail: msg }));
    });
    this.ws.addEventListener("close", (e) => {
      this._stopKeepalive();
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

  join(roomId) {
    this.currentRoom = roomId;
    if (this.ws?.readyState === WebSocket.OPEN) {
      this._sendJoin(roomId);
    }
  }

  _sendJoin(roomId) {
    this.send({ type: "join", room: roomId, clientId: this.clientId });
  }

  send(msg) {
    if (this.ws?.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify(msg));
    return true;
  }

  bye() {
    this.send({ type: "bye" });
    this.close();
  }

  /** Leaves without telling the peer that the call is over. */
  close() {
    this.shouldReconnect = false;
    this._stopKeepalive();
    if (this._reconnectTimer) { clearTimeout(this._reconnectTimer); this._reconnectTimer = null; }
    this.ws?.close();
  }
}
