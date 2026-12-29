import { log } from "/video-chat/js/logger.js";
import { Signaling } from "/video-chat/js/signaling.js";
import { RelaySignaling } from "/video-chat/js/relay.js";

// Our server is new to a page that has just started, or gone for a moment:
// not a reason yet to leave it. Coming back to it takes as long, so that a
// server that flickers does not throw the call from path to path.
const SERVER_GRACE_MS = 10_000;
// A page that iOS has frozen holds its seat for up to a minute, and the person
// with the other one has to read the question before letting us in.
const FULL_PATIENCE_MS = 60_000;
// Whoever is still there says hello at least every 10 s.
const KNOCK_LASTS_MS = 15_000;
const MAX_TURNED_AWAY = 3;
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
  constructor(url, { device, getIce, relayOnly = false, relayServers, graceMs = SERVER_GRACE_MS, fullRetryMs = 30_000, knockMs = KNOCK_LASTS_MS }) {
    super();
    Object.assign(this, { relayOnly, graceMs, fullRetryMs, knockMs });
    this.active = "server";
    this.joinedServer = null; // detail of the last "joined", while connected
    this.device = device;
    this.callDevice = null; // see holdPeer
    this.knock = null; // { deviceId, at }: another device that wants to come in
    this.turnedAway = new Set();
    this.server = new Signaling(url, {
      device,
      accepts: (deviceId) => !this.callDevice || deviceId === this.callDevice,
    });
    this.relay = new RelaySignaling({
      device, servers: relayServers,
      // Two people talking over our server do not take a third one from here.
      accepts: (deviceId) => (this.callDevice ? deviceId === this.callDevice
        : this.active !== "server" || !this.serverPeer || this._hasServer() === false || deviceId === this.serverPeerId),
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
      this._peerOnServer(detail.hasPeer, detail.deviceId);
      if (!this.relay.peer) this.active = "server";
      if (this.active === "server") this._emit("joined", detail);
    });
    on("peer-joined", (detail) => {
      this._peerOnServer(true, detail.deviceId);
      if (this.active === "server") this._emit("peer-joined", detail);
    });
    // While the call is on the public servers, whoever comes to our server or
    // leaves it can be a third person.
    on("peer-left", (detail) => {
      this._peerOnServer(false);
      if (this.active === "server") this._emit("peer-left", { ...detail, byServer: true });
    });
    for (const type of SIGNALS) {
      on(type, (detail) => {
        if (this.active === "relay" && detail.deviceId !== this.relay.peer?.deviceId) return;
        this.replyVia = "server";
        this._signal(detail);
      });
    }
    on("replaced", (detail) => this._finish("replaced", detail));
    on("stranger", (detail) => this._stranger(detail));
    on("room-full", (detail) => {
      // Our connection blinked, and somebody else took the seat. The person we
      // talk to is still there, on the public servers.
      if (this.callDevice) {
        this._stranger();
        this.returnTimer = setTimeout(() => {
          this.server.shouldReconnect = true;
          this.server.connect();
        }, this.fullRetryMs);
        return;
      }
      if (this.active !== "server") return;
      // The server can be wrong, or lie: if the other person is on the public
      // ones, they show up there now.
      this.isFull = true;
      clearInterval(this.aloneTimer);
      this._emit("room-full", detail);
      this.returnTimer = setTimeout(() => { if (!this.relay.peer && !this.callDevice) this.relay.stop(); }, FULL_PATIENCE_MS);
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
      this._signal({ ...msg, deviceId: this.relay.peer.deviceId });
    });
    on("stranger", (detail) => this._stranger(detail));
    on("replaced", () => this._finish("replaced"));
  }

  _signal(msg) {
    // The fingerprint of the connection came with it, signed by this device.
    if (msg.type === "offer" || msg.type === "answer") this.describedBy = msg.deviceId;
    this._emit(msg.type, msg);
  }

  /**
   * The call is up: until it ends only the device it is with may come back.
   * Before that a person may still change the phone for a laptop.
   */
  holdPeer() { this.callDevice ??= this.describedBy ?? null; }

  /** Once is enough: whoever has the link could cover the screen for ever. */
  _stranger(detail) {
    if (!this.callDevice) return;
    const deviceId = detail?.deviceId;
    // The first one keeps the place while it is there: the question on the screen is about it.
    if (deviceId && this._mayKnock(deviceId) && (this.knocking ?? deviceId) === deviceId) this.knock = { deviceId, at: Date.now() };
    if (this.strangerSeen) return;
    this.strangerSeen = true;
    this._emit("stranger");
  }

  _mayKnock(deviceId) { return !this.turnedAway.has(deviceId) && this.turnedAway.size < MAX_TURNED_AWAY; }

  /** The id of another device that wants to come in and is still there. */
  get knocking() {
    return this.knock && Date.now() - this.knock.at < this.knockMs ? this.knock.deviceId : null;
  }

  /** On our server a page speaks only when spoken to. */
  askWhoIsThere() { if (this.joinedServer) this.server._hello(); }

  /** The call goes on with the device that has knocked, the one before may not come back. */
  letIn() {
    log("[check] let in instead of the one before");
    this.callDevice = this.knock.deviceId;
    this.knock = null;
    this.strangerSeen = false;
    this.server.peerPage = null;
    this.relay.forgetPeer();
    this.active = "server"; // as at the start: the way to the new one is not known yet
    this.relayPeer = this.relayPeerAt = this.replyVia = null;
    this.relay._hello();
    this.askWhoIsThere();
  }

  /** Not asked about this one again, and after a few about nobody. */
  turnAway() {
    if (this.knock) this.turnedAway.add(this.knock.deviceId);
    this.knock = null;
  }

  _emit(type, detail) { this.dispatchEvent(new CustomEvent(type, { detail })); }

  /** The network or the page has come back. */
  wake() { this.relay.wake(); }

  describe() {
    return `path=${this.active} server=${this._hasServer()} peerOnServer=${!!this.serverPeer}`
      + ` publicServers=${this.relay.readyCount}/${this.relay.servers.length} peerOnPublic=${!!this.relay.peer}`;
  }

  /** By what the two pages find each other now, and what else is connected. */
  meeting() {
    const { servers, broughtBy } = this.relay;
    const publicServers = [["Nostr", "nostr"], ["MQTT", "mqtt"]].map(([network, type]) => {
      const all = servers.filter((s) => s.type === type);
      return { network, up: all.filter((s) => s.ready).map((s) => s.host), all: all.length };
    });
    const state = this.relayOnly ? "off" : this.isFull ? "full" : !this.joinedServer ? "lost" : this.server.hasPeer ? "both" : "alone";
    // Between losing our server and leaving it send() already takes the other way.
    const way = this.active !== "server" || this.joinedServer ? this.active : this.relay.peer ? "relay" : "none";
    return { way, ourServer: { host: new URL(this.server.url).host, state }, publicServers, broughtBy };
  }

  _finish(type, detail) {
    clearInterval(this.aloneTimer);
    clearTimeout(this.returnTimer);
    this.relay.stop();
    this.server.close();
    this._emit(type, detail);
  }

  _peerOnServer(here, deviceId = null) {
    this.replyVia = null; // whoever it was, they may be on another page now
    this.serverPeer = !!here;
    this.serverPeerId = deviceId;
    this.serverPeerAt = Date.now();
  }

  /** null: too early to say. */
  _hasServer() {
    const longSince = (time) => Date.now() - time >= this.graceMs;
    if (this.relayOnly || this.isFull) return false;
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
      : this.device.id < peer.deviceId ? "host" : "guest";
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
    this.relay.join(this.room);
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

  get canSend() { return this.server.hasPeer || !!this.relay.peer; }

  /** Returns the way the message went, false if there was none. */
  send(msg) {
    if (this.active === "link") return this.linkSend(msg) && "the call itself";
    const overServer = () => this.server.send(msg) && "server";
    const overRelay = () => this.relay.signal(msg) && "public servers";
    // Back the way the last message came: after a reload the other side can be
    // on our server again while we still see its old page on the public ones.
    return (this.replyVia ?? this.active) === "relay" ? overRelay() || overServer() : overServer() || overRelay();
  }

  bye() {
    clearInterval(this.aloneTimer);
    clearTimeout(this.returnTimer);
    this.relay.stop({ bye: true });
    this.server.bye();
  }
}
