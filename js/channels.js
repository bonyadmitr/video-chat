import { log } from "/video-chat/js/logger.js";
import { getDeviceId, Signaling } from "/video-chat/js/signaling.js";
import { RelaySignaling } from "/video-chat/js/relay.js";

// Our server is new to a page that has just started, or gone for a moment:
// not a reason yet to leave it. Coming back to it takes as long, so that a
// server that flickers does not throw the call from path to path.
const SERVER_GRACE_MS = 10_000;
const SIGNALS = ["offer", "answer", "ice", "renegotiate"];

/**
 * Every way to reach the other person at once, behind the interface of
 * Signaling. Trying them one after another would let one person end up on the
 * server and the other on the public ones.
 *
 * The call goes through the server when BOTH are there, through the public
 * servers otherwise. Each side tells the other whether it has the server, so
 * both come to the same answer.
 */
export class Channels extends EventTarget {
  constructor(url, { getIce, relayOnly = false, relayServers, graceMs = SERVER_GRACE_MS }) {
    super();
    Object.assign(this, { relayOnly, graceMs });
    this.active = "server";
    this.joinedServer = null; // detail of the last "joined", while connected
    this.deviceId = getDeviceId();
    this.server = new Signaling(url, { autoConnect: false });
    this.relay = new RelaySignaling({
      deviceId: this.deviceId, servers: relayServers,
      // Two people talking over our server do not take a third one from here.
      accepts: (deviceId) => this.active !== "server" || !this.serverPeer || this._hasServer() === false
        || !this.serverPeerId || deviceId === this.serverPeerId,
      getState: () => ({ server: this._hasServer(), ...getIce() }),
    });
    this._listenToServer();
    this._listenToRelay();
  }

  _listenToServer() {
    const on = (type, fn) => this.server.addEventListener(type, (e) => fn(e.detail));
    on("open", (detail) => this._emit("open", detail));
    on("reconnecting", (detail) => {
      if (this.joinedServer) { this.serverLostAt = Date.now(); this.relay.wake(); }
      this.joinedServer = null;
      if (this.active === "server" && !this.relay.ready) this._emit("reconnecting", detail);
    });
    on("joined", (detail) => {
      this.joinedServer = detail;
      this.joinedAt = Date.now();
      this.wasJoined = true;
      this._peerOnServer(detail.hasPeer);
      if (!this.relay.peer) this.active = "server";
      if (this.active === "server") this._emit("joined", detail);
    });
    on("peer-joined", (detail) => {
      this._peerOnServer(true);
      if (this.active === "server") this._emit("peer-joined", detail);
    });
    // While the call is on the public servers, whoever comes to our server or
    // leaves it can be a third person.
    on("peer-left", (detail) => {
      this._peerOnServer(false);
      if (this.active === "server") this._emit("peer-left", detail);
    });
    for (const type of SIGNALS) {
      on(type, (detail) => {
        if (this.active === "relay" && detail.deviceId !== this.relay.peer?.deviceId) return;
        if (this.active === "server") this.serverPeerId = detail.deviceId;
        this.replyVia = "server";
        this._emit(type, detail);
      });
    }
    on("replaced", (detail) => this._finish("replaced", detail));
    on("room-full", (detail) => {
      if (this.active === "server") this._finish("room-full", detail);
    });
  }

  _listenToRelay() {
    const on = (type, fn) => this.relay.addEventListener(type, (e) => fn(e.detail));
    on("peer", (peer) => this._choose(peer));
    on("peer-lost", () => {
      this.relayPeer = this.relayPeerAt = this.replyVia = null;
      if (this.active !== "relay") return;
      this.active = "server";
      if (this.joinedServer) this._emit("joined", { ...this.joinedServer, hasPeer: this.serverPeer });
      else this._emit("peer-left", { bye: false });
    });
    const trusted = () => this.relay.peer && this.relay.accepts(this.relay.peer.deviceId);
    on("peer-bye", () => { if (trusted()) this._emit("peer-left", { bye: true }); });
    on("signal", (msg) => {
      if (!trusted() || !SIGNALS.includes(msg?.type)) return;
      this.replyVia = "relay";
      this._emit(msg.type, msg);
    });
    on("replaced", () => this._finish("replaced"));
  }

  _emit(type, detail) { this.dispatchEvent(new CustomEvent(type, { detail })); }

  /** The network or the page has come back. */
  wake() { this.relay.wake(); }

  describe() {
    return `path=${this.active} server=${this._hasServer()} peerOnServer=${!!this.serverPeer}`
      + ` publicServers=${this.relay.readyCount}/${this.relay.servers.length} peerOnPublic=${!!this.relay.peer}`;
  }

  _finish(type, detail) {
    clearInterval(this.aloneTimer);
    this.relay.stop();
    this.server.close();
    this._emit(type, detail);
  }

  _peerOnServer(here) {
    this.replyVia = null; // whoever it was, they may be on another page now
    this.serverPeer = !!here;
    if (!here) this.serverPeerId = null;
    this.serverPeerAt = Date.now();
  }

  /** null: too early to say. */
  _hasServer() {
    const longSince = (time) => Date.now() - time >= this.graceMs;
    if (this.relayOnly) return false;
    if (!this.joinedServer) {
      if (this.serverLostAt) return !longSince(this.serverLostAt);
      return longSince(this.startedAt) ? false : null;
    }
    if (this.active === "relay" && !longSince(this.joinedAt)) return false;
    // The peer is alive on the public servers, but for our server it is absent:
    // its connection there is frozen, and only our server has noticed.
    if (!this.serverPeer && this.relayPeerAt && longSince(this.relayPeerAt) && longSince(this.serverPeerAt)) return false;
    return true;
  }

  _choose(peer) {
    // Found before the first message over our server told who is there.
    if (!this.relay.accepts(peer.deviceId)) { this.relay.forgetPeer(); return; }
    this.relayPeerAt = this.relay.peer ? this.relayPeerAt ?? Date.now() : null;
    const mine = this._hasServer();
    if (mine === null || peer.server === null) return;
    this._takeNewerPasswords(peer);
    const path = mine && peer.server ? "server" : "relay";
    if (path === this.active && (path === "server" || peer.pageId === this.relayPeer)) return;
    if (path === "server" && !(this.joinedServer && this.serverPeer)) return;
    if (path === "relay") {
      // Without a password for TURN the first offer would go out useless.
      if (this.relay.getState().iceAge === null && peer.iceAge !== null) return;
      this.relayPeer = peer.pageId;
    }
    this.active = path;
    this.replyVia = null;
    this.relay._hello(); // before the offer: they switch by it too
    log(`[path] ${path}: server here=${mine} there=${peer.server}`);
    const role = path === "server" ? this.joinedServer.role
      : this.deviceId < peer.deviceId ? "host" : "guest";
    this._emit("joined", { role, hasPeer: true });
  }

  _takeNewerPasswords({ iceServers, iceAt }) {
    if (!iceServers) return;
    const { iceAge } = this.relay.getState();
    const mineAt = iceAge === null ? 0 : Date.now() - iceAge * 1000;
    if (iceAt > mineAt + 60_000) this._emit("ice-servers", { iceServers, at: iceAt });
  }

  join(room) { this.room = room; }

  connect() {
    this.startedAt = Date.now();
    this.relay.join(this.room).catch((err) => log("[relay] not started:", err));
    if (!this.relayOnly) {
      this.server.join(this.room);
      this.server.connect();
    }
    // Alone and without the server nobody else would say "waiting".
    this.aloneTimer = setInterval(() => {
      if (this.wasJoined || this.relay.peer) { clearInterval(this.aloneTimer); return; }
      if (this._hasServer() === false && this.relay.ready) {
        clearInterval(this.aloneTimer);
        this._emit("joined", { role: "host", hasPeer: false });
      }
    }, 500);
  }

  /** The call is set up by links: the only path left is the call itself. */
  useLink(send) {
    this.active = "link";
    this.linkSend = send;
  }

  get canSend() { return !!(this.joinedServer || this.relay.peer); }

  /** Returns the way the message went, false if there was none. */
  send(msg) {
    if (this.active === "link") return this.linkSend(msg) && "the call itself";
    // deviceId: the other side has to tell its peer from a third person.
    const overServer = () => this.server.send({ ...msg, deviceId: this.deviceId }) && "server";
    const overRelay = () => this.relay.signal(msg) && "public servers";
    // Back the way the last message came: after a reload the other side can be
    // on our server again while we still see its old page on the public ones.
    return (this.replyVia ?? this.active) === "relay" ? overRelay() || overServer() : overServer() || overRelay();
  }

  bye() {
    clearInterval(this.aloneTimer);
    this.relay.stop({ bye: true });
    this.server.bye();
  }
}
