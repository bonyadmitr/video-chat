import { log, warn } from "/video-chat/js/logger.js";
import { Check, fingerprints } from "/video-chat/js/check.js";
import { isRelay, selectedPair } from "/video-chat/js/route.js";

// Video-quality presets. `constraints` are passed to track.applyConstraints,
// `maxBitrate` is set on the RTCRtpSender encoding parameters.
//
// Naming convention: "auto" is the default = HD Auto (adapts up to 720p).
// Distinct from "fullhd" which allows up to 1080p but uses more bandwidth.
// Lower presets (medium/low) are fixed-size for explicit traffic saving.
export const QUALITY_PRESETS = {
  // HD Auto: WebRTC adapts based on network, capped at 720p. A 1.5 Mbps
  // ceiling is added on top so an iPhone host doesn't flood TURN with
  // ~3 Mbps HD before bandwidth estimation has settled — that was
  // producing flaky first-30-seconds quality with iPhone-as-host.
  auto: {
    constraints: { width: { max: 1280 }, height: { max: 720 } },
    maxBitrate: 1_500_000,
    maxFramerate: 30,
  },
  // Full HD: same adaptive behaviour but ceiling raised to 1080p, with a
  // 3 Mbps bitrate cap so the encoder doesn't run away.
  fullhd: {
    constraints: { width: { ideal: 1920, max: 1920 }, height: { ideal: 1080, max: 1080 }, frameRate: { ideal: 30, max: 30 } },
    maxBitrate: 3_000_000,
    maxFramerate: 30,
  },
  // Fixed 480p — predictable ~25 MB/min over TURN.
  medium: {
    constraints: { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 24, max: 24 } },
    maxBitrate: 600_000,
    maxFramerate: 24,
  },
  // Fixed 240p — minimum for usable face video.
  low: {
    constraints: { width: { ideal: 320 }, height: { ideal: 240 }, frameRate: { ideal: 15, max: 15 } },
    maxBitrate: 200_000,
    maxFramerate: 15,
  },
};

const SUMMARY_AFTER_MS = 10_000;
const MAX_CHECKS = 10; // of one page; an honest call needs one, and one more after each reload

// On a phone the browser and the system choose the microphone themselves, and
// "iPhone Microphone" there is the right one, not a phone lying nearby.
const isPhone = () => /iPhone|iPod|Android/.test(navigator.userAgent);
/** For the log: the name can have the name of a person in it. */
const kindOfMic = (label) => (!label ? "(unnamed)" : /iphone/i.test(label) ? "iPhone"
  : /built-in|macbook|imac|встроенн/i.test(label) ? "built-in" : /virtual|blackhole/i.test(label) ? "virtual" : "another");
const sameMic = (a, b) => (a.groupId ? a.groupId === b.groupId : a.deviceId === b.deviceId);

export class Call extends EventTarget {
  constructor({ iceServers, sendSignal, device }) {
    super();
    this.device = device;
    this.checks = 0;
    this.describing = null; // promise: the last description of the other side is being applied
    this.answered = [];
    this.theirs = null; // fingerprints of the page we are connected to
    this.checkedWith = null; // those the code on the screen is about
    this.iceServers = iceServers;
    this.sendSignal = sendSignal;
    this.pc = null;
    this.localStream = null;
    this.remoteStream = new MediaStream();
    this.role = null;
    this.cameraTrack = null;
    this.screenStream = null;
    this.micEnabled = true;
    this.camEnabled = true;
    this.dataChannel = null;
    this.pendingIce = [];
    this._startPromise = null;
    this._lostMics = new Set();
    this._micCheck = null;
    this.ended = false;
  }

  // The call can end while the browser is still opening a camera or asking
  // which screen to share; the late stream would keep recording for nobody.
  _dropIfEnded(stream) {
    if (this.ended) for (const t of stream.getTracks()) t.stop();
    return this.ended;
  }

  start({ role }) {
    if (this._startPromise) return this._startPromise;
    this._startPromise = this._doStart({ role });
    return this._startPromise;
  }

  async _doStart({ role }) {
    this.role = role;
    if (!this.localStream) {
      // Go through the public acquireMedia so the current quality preset's
      // constraints (e.g., 720p ceiling for "auto") are honoured even on
      // the race path where handleOffer arrives before btn-join's
      // acquireMedia has populated localStream.
      await this.acquireMedia();
    }
    this.pc = new RTCPeerConnection({ iceServers: this.iceServers });
    this._wirePc();

    for (const track of this.localStream.getTracks()) {
      this.pc.addTrack(track, this.localStream);
      if (track.kind === "video") this.cameraTrack = track;
    }

    if (role === "host") {
      this._openChannel();
    }

    // Apply current quality preset to the freshly-created sender/track.
    // Even "auto" carries constraints now (720p ceiling) so always do it.
    this.setQuality(this._qualityPreset || "auto").catch(() => {});

    return { localStream: this.localStream };
  }

  async createOffer({ iceRestart = false } = {}) {
    // The peer's reload kills the channel, and with it chat and mute badges.
    // And a page that began as a guest has none until now.
    if (!this.dataChannel || this.dataChannel.readyState === "closed") {
      this._openChannel();
    }
    // Without a video line in the offer the guest's camera would never reach a
    // host who has none.
    if (!this.cameraTrack && !this.pc.getTransceivers().some((x) => x.receiver.track.kind === "video")) {
      this.pc.addTransceiver("video", { direction: "recvonly" });
    }
    const offer = await this.pc.createOffer(iceRestart ? { iceRestart: true } : undefined);
    await this.pc.setLocalDescription(offer);
    this.offeredAt = Date.now();
    this._sendDescription(offer, iceRestart ? " (ICE restart)" : "");
  }

  /**
   * Hot-swap iceServers without dropping the call. Useful for refreshing
   * short-lived TURN credentials before they expire.
   */
  refreshIceServers(iceServers) {
    this.iceServers = iceServers;
    if (this.pc && typeof this.pc.setConfiguration === "function") {
      try {
        this.pc.setConfiguration({ iceServers });
      } catch (err) {
        // setConfiguration not supported on this browser/build — fine,
        // new credentials will be picked up on the next renegotiation.
      }
    }
  }

  /**
   * Acquire camera + microphone with constraints matching the current
   * quality preset. Call this from inside a user-gesture handler.
   *
   * Resolution is set HERE (at acquisition) rather than via
   * applyConstraints later, because on iOS Safari changing video
   * constraints on a live track frequently interrupts the AUDIO track
   * too — video and audio share a single AVCaptureSession.
   */
  async acquireMedia() {
    if (this.localStream) return this.localStream;
    const profile = QUALITY_PRESETS[this._qualityPreset || "auto"];
    const video = profile.constraints ? { ...profile.constraints } : true;
    const audio = await this._pickMicrophone();
    try {
      this.localStream = await navigator.mediaDevices.getUserMedia({ audio, video });
    } catch (err) {
      if (err?.name === "NotFoundError") {
        this.localStream = await navigator.mediaDevices.getUserMedia({ audio, video: false });
      } else {
        throw err;
      }
    }
    this.cameraTrack = this.localStream.getVideoTracks()[0] || null;
    this._watchMicrophone();
    return this.localStream;
  }

  /**
   * macOS offers a nearby iPhone as a microphone (Continuity) and may make it
   * the default. Opening it makes the phone ring for a connection, and
   * "Disconnect" there kills the sound of the call. So the phone, and any
   * microphone already lost in this call, is taken only when there is no other.
   * Labels are empty until the site has the permission: the very first call
   * may still open the phone.
   */
  _avoidMic(device) {
    return /iphone/i.test(device.label) || this._lostMics.has(device.groupId);
  }

  async _microphones() {
    const devices = await navigator.mediaDevices.enumerateDevices?.().catch(() => []);
    return (devices || []).filter((d) => d.kind === "audioinput");
  }

  async _pickMicrophone() {
    if (isPhone()) return true;
    const mics = await this._microphones();
    if (!mics.length || !this._avoidMic(mics[0])) return true; // the default comes first
    const others = mics.filter((d) => d.deviceId !== "default" && !this._avoidMic(d));
    const best = others.find((d) => /built-in|macbook|imac/i.test(d.label))
      || others.find((d) => !/virtual|blackhole/i.test(d.label)) // a virtual one is silent
      || others[0];
    // Chrome ignores "ideal" and opens the default one.
    return best ? { deviceId: { exact: best.deviceId } } : true;
  }

  _watchMicrophone() {
    const track = this.localStream.getAudioTracks()[0];
    log("[call] microphone:", kindOfMic(track?.label));
    // On a phone a track ends when the page goes to the background, and only
    // recoverMedia, on return, may open it again.
    if (track && !isPhone()) track.onended = () => this.checkMicrophone();
  }

  /**
   * Replaces the microphone if it is gone. Call it on "devicechange" too:
   * a default device can vanish without "ended", leaving a live silent track.
   */
  checkMicrophone() {
    this._micCheck ||= this._replaceLostMic()
      .catch((err) => {
        warn("[call] no replacement for the lost microphone", err);
        this.dispatchEvent(new CustomEvent("mic-lost", { detail: err }));
      })
      .finally(() => { this._micCheck = null; });
    return this._micCheck;
  }

  async _replaceLostMic() {
    const track = this.localStream?.getAudioTracks()[0];
    if (!track || isPhone()) return;
    const active = track.getSettings?.() || {};
    const mics = await this._microphones();
    if (this.ended || !mics.length || track !== this.localStream.getAudioTracks()[0]) return;
    if (track.readyState !== "ended" && mics.some((d) => sameMic(active, d))) return;
    log("[call] microphone lost:", kindOfMic(track.label));
    if (active.groupId) this._lostMics.add(active.groupId);
    await this._openMicrophone(await this._pickMicrophone());
  }

  /**
   * Mid-call quality switch. Only adjusts the sender's encoder cap
   * (maxBitrate + maxFramerate). Does NOT touch the capture pipeline,
   * which avoids the iOS audio-interruption issue.
   *
   * Trade-off: switching to a HIGHER preset mid-call won't increase
   * resolution beyond what the camera was originally acquired with.
   * To get a fundamentally different resolution, the user can hang up
   * and rejoin with the new preset selected.
   */
  async setQuality(preset) {
    this._qualityPreset = preset;
    const profile = QUALITY_PRESETS[preset] || QUALITY_PRESETS.auto;

    const sender = this.pc?.getSenders?.().find((s) => s.track?.kind === "video");
    if (sender && typeof sender.getParameters === "function") {
      try {
        const params = sender.getParameters();
        if (!params.encodings || !params.encodings.length) params.encodings = [{}];
        if (profile.maxBitrate) params.encodings[0].maxBitrate = profile.maxBitrate;
        else delete params.encodings[0].maxBitrate;
        if (profile.maxFramerate) params.encodings[0].maxFramerate = profile.maxFramerate;
        else delete params.encodings[0].maxFramerate;
        await sender.setParameters(params);
      } catch (err) {
        warn("setParameters failed", err);
      }
    }
  }

  _wirePc() {
    this._silent = new Set();
    this._resetGathering();
    this.pc.addEventListener("icecandidate", (e) => {
      if (e.candidate) {
        const type = e.candidate.type
          || e.candidate.candidate.match(/ typ (\w+)/)?.[1]
          || "?";
        if (type in this._localCandTypes) this._localCandTypes[type]++;
        // Russian providers cut UDP: whether TURN answered over udp, tcp or
        // tls decides if a call from there can work at all. Safari names no
        // server, there the address of the relay tells which TURN it was.
        const url = e.candidate.url || e.url;
        if (type === "srflx" || type === "relay") this.answered.push({ type, url, protocol: e.candidate.relayProtocol });
        if (type === "srflx") this._answered.add(url || "STUN (not named)");
        if (type === "relay") {
          this._answered.add(url ? `${url} (${e.candidate.relayProtocol || "?"})` : `TURN at ${e.candidate.address || "?"}`);
        }
        if (!this.sendSignal({ type: "ice", candidate: e.candidate.toJSON() })) this._unsentCandidates++;
      } else {
        // Null candidate = gathering finished. Summarise what we found —
        // a "relay: 0" here means TURN never produced a relay candidate,
        // which is the smoking gun for cross-NAT calls that can't connect.
        this._logGathering("complete");
        const hasTurn = (this.iceServers || []).some((s) => {
          const u = Array.isArray(s.urls) ? s.urls : [s.urls];
          return u.some((x) => /^turns?:/.test(String(x)));
        });
        // Only a real concern if we haven't already connected via host/srflx.
        // On a shared LAN the host pair connects instantly and gathering stops
        // before relay candidates appear — that's not a TURN block.
        const st = this.pc.iceConnectionState;
        if (hasTurn && this._localCandTypes.relay === 0 && st !== "connected" && st !== "completed") {
          warn("[ice] NO relay candidates despite TURN configured — this network may be blocking"
            + " the TURN server; a cross-NAT call from here will likely fail (VPN works around it)");
        }
      }
    });
    // Safari has no such event; there a dead TURN shows only as "relay: 0".
    this.pc.addEventListener("icecandidateerror", (e) => {
      // 701: no answer. One comes from every network interface of the device.
      if (e.errorCode !== 701) { warn(`[ice] ${e.url || "?"} failed: ${e.errorCode} ${e.errorText || ""}`); return; }
      this._silent.add(e.url || "?");
      this._silentTimer ??= setTimeout(() => this._logSilent(), SUMMARY_AFTER_MS);
    });
    this.pc.addEventListener("iceconnectionstatechange", () => {
      log("[ice] connection-state →", this.pc.iceConnectionState);
    });
    this.pc.addEventListener("icegatheringstatechange", () => {
      if (this.pc.iceGatheringState !== "gathering") return;
      this._resetGathering();
      this._gatheringTimer = setTimeout(() => this._logGathering("still going"), SUMMARY_AFTER_MS);
    });
    this.pc.addEventListener("signalingstatechange", () => {
      log("[pc] signaling-state →", this.pc.signalingState);
    });
    this.pc.addEventListener("track", (e) => {
      log("[pc] remote track added:", e.track.kind);
      this.remoteStream.addTrack(e.track);
      this.dispatchEvent(new CustomEvent("remote-track", { detail: this.remoteStream }));
    });
    this.pc.addEventListener("connectionstatechange", () => {
      log("[pc] connection-state →", this.pc.connectionState);
      if (this.pc.connectionState === "connected") this._logSelectedPair();
      this.dispatchEvent(new CustomEvent("connection-state", { detail: this.pc.connectionState }));
    });
    this.pc.addEventListener("datachannel", (e) => {
      this.dataChannel = e.channel;
      this._wireDataChannel(this.dataChannel, { opener: false });
    });
  }

  _resetGathering() {
    clearTimeout(this._gatheringTimer);
    this._localCandTypes = { host: 0, srflx: 0, relay: 0, prflx: 0 };
    this._answered = new Set(); // STUN and TURN servers that gave an address
    this.answered = []; // the same as { type, url, protocol }
    this._unsentCandidates = 0;
  }

  _logGathering(state) {
    clearTimeout(this._gatheringTimer);
    log(`[ice] gathering ${state}, local candidates: ${JSON.stringify(this._localCandTypes)}`
      + (this._unsentCandidates ? `, not sent: ${this._unsentCandidates}` : "")
      + `, answered: ${[...this._answered].join(" ") || "nobody"}`);
  }

  // Not "dead": over another interface the same server may well have answered.
  _logSilent() {
    this._silentTimer = null;
    log(`[ice] no answer on some network interface: ${[...this._silent].join(" ")}`);
    this._silent.clear();
  }

  /** What stands between us and a connection, in one line. */
  describe() {
    const { pc } = this;
    if (!pc) return "no connection was started";
    // Those that came one by one are in the description too, the browser adds them.
    const theirs = {};
    for (const [, type] of (pc.remoteDescription?.sdp ?? "").matchAll(/ typ (\w+)/g)) theirs[type] = (theirs[type] ?? 0) + 1;
    return `role=${this.role} pc=${pc.connectionState} ice=${pc.iceConnectionState} signaling=${pc.signalingState}`
      + ` ours=${pc.localDescription?.type ?? "none"} theirs=${pc.remoteDescription?.type ?? "none"}`
      + ` candidates ours=${JSON.stringify(this._localCandTypes)} theirs=${JSON.stringify(theirs)}`;
  }

  // On a successful connection, log which candidate pair actually won and
  // whether it's a TURN relay. This is the single most useful line for
  // diagnosing "they couldn't connect" reports: it distinguishes
  // never-connected from connected-then-dropped, and direct from relayed.
  // Dump every ICE candidate pair (with connectivity counters) — call this on
  // connection failure to see WHAT was tried and why nothing held: pairs stuck
  // with responsesReceived=0 mean no bidirectional path (NAT/firewall), a
  // succeeded relay pair that still failed means the relay died, etc.
  async dumpIceStats(label) {
    if (!this.pc || typeof this.pc.getStats !== "function") return;
    try {
      const stats = await this.pc.getStats();
      const locals = new Map(), remotes = new Map(), pairs = [];
      stats.forEach((r) => {
        if (r.type === "local-candidate") locals.set(r.id, r);
        else if (r.type === "remote-candidate") remotes.set(r.id, r);
        else if (r.type === "candidate-pair") pairs.push(r);
      });
      if (!pairs.length) { log(`[ice-diag] ${label}: no candidate pairs`); return; }
      // Dozens of pairs do not fit into the 2000 characters the server keeps.
      const groups = new Map();
      for (const p of pairs) {
        const l = locals.get(p.localCandidateId);
        const rem = remotes.get(p.remoteCandidateId);
        const kind = `${l?.candidateType || "?"}/${l?.relayProtocol || l?.protocol || "?"}→${rem?.candidateType || "?"}`
          + ` ${p.state}${p.nominated ? " NOM" : ""}`;
        const g = groups.get(kind) ?? { count: 0, sent: 0, received: 0 };
        groups.set(kind, { count: g.count + 1, sent: g.sent + (p.requestsSent ?? 0), received: g.received + (p.responsesReceived ?? 0) });
      }
      log(`[ice-diag] ${label} (${pairs.length} pairs): `
        + [...groups].map(([kind, g]) => `${kind} x${g.count} req=${g.sent} resp=${g.received}`).join(" | "));
    } catch (err) {
      warn("[ice-diag] getStats failed", err);
    }
  }

  // True if the currently-selected candidate pair is relayed through TURN.
  // Used to decide whether a TURN credential refresh needs an ICE restart
  // (a live relay allocation is bound to the old credentials and dies when
  // they expire; a fresh allocation needs new ICE).
  async isUsingRelay() {
    if (!this.pc || typeof this.pc.getStats !== "function") return false;
    try {
      const stats = await this.pc.getStats();
      const { local, remote } = selectedPair(stats);
      return isRelay(local) || isRelay(remote);
    } catch {
      return false;
    }
  }

  async _logSelectedPair() {
    if (!this.pc || typeof this.pc.getStats !== "function") return;
    try {
      const stats = await this.pc.getStats();
      const { pair, local: l, remote: rem } = selectedPair(stats);
      if (!pair) { log("[ice] connected, nominated pair not resolved yet"); return; }
      const rtt = pair.currentRoundTripTime != null
        ? Math.round(pair.currentRoundTripTime * 1000) + "ms" : "?";
      const relayed = isRelay(l) || isRelay(rem);
      // When relayed, l.url is the TURN server the relay was allocated from
      // (cloudflare vs metered) — tells us which provider is actually carrying
      // the call.
      let provider = "";
      if (relayed) {
        const u = l?.url || rem?.url || "";
        provider = /cloudflare/i.test(u) ? " via cloudflare"
          : /metered/i.test(u) ? " via metered"
          : u ? ` via ${u}` : "";
      }
      log(`[ice] selected pair: ${l?.candidateType || "?"}/${l?.protocol || "?"}`
        + ` <-> ${rem?.candidateType || "?"}/${rem?.protocol || "?"}`
        + ` rtt=${rtt}${relayed ? " (TURN relay" + provider + ")" : " (direct)"}`);
    } catch (err) {
      warn("[ice] getStats for selected pair failed", err);
    }
  }

  // Every check is a try for somebody in the middle to get two codes that are the
  // same. So one connection is checked once, and there is a limit for all.
  _startCheck(channel, opener) {
    const theirs = fingerprints(this.pc.remoteDescription.sdp);
    if (theirs === this.checkedWith) return null;
    log("[check] started,", opener ? "we ask" : "they ask");
    const report = (detail) => {
      if (detail.code) this.checkedWith = theirs;
      this.dispatchEvent(new CustomEvent("check", { detail }));
    };
    if (++this.checks > MAX_CHECKS) { report({ broken: "too many checks", tooMany: true }); return null; }
    const check = new Check({
      device: this.device, opener, theirs, report,
      mine: fingerprints(this.pc.localDescription.sdp),
      send: (msg) => { if (channel.readyState === "open") channel.send(JSON.stringify(msg)); },
    });
    check.start();
    return check;
  }

  _openChannel() {
    this.dataChannel = this.pc.createDataChannel("chat");
    this._wireDataChannel(this.dataChannel, { opener: true });
  }

  _wireDataChannel(channel, { opener }) {
    let check = null;
    const early = [];
    channel.addEventListener("open", async () => {
      this.dispatchEvent(new CustomEvent("chat-open"));
      // It can open while the browser is still writing down who is there: then
      // there is nobody to check yet, or still the one before.
      try { await this.describing; } catch { return; }
      if (!this.pc || channel.readyState !== "open") return;
      check = this._startCheck(channel, opener);
      for (const msg of early.splice(0)) check?.receive(msg);
    });
    channel.addEventListener("message", (e) => {
      let msg;
      try { msg = JSON.parse(e.data); } catch { return; }
      if (!msg || typeof msg.kind !== "string") return;
      // Dispatch typed events: chat text and peer state share the same data
      // channel but consumers want them separately.
      if (msg.kind === "msg" && typeof msg.text === "string") {
        this.dispatchEvent(new CustomEvent("peer-message", { detail: { text: msg.text } }));
      } else if (msg.kind === "state") {
        this.dispatchEvent(new CustomEvent("peer-state", { detail: msg }));
      } else if (msg.kind === "check") {
        if (check) check.receive(msg);
        else early.push(msg);
      } else if (msg.kind === "signal") {
        this.dispatchEvent(new CustomEvent("signal", { detail: msg.msg }));
      } else if (msg.kind === "bye") {
        // Peer is ending the call — a reliable P2P signal that doesn't depend
        // on the signaling server detecting their (maybe abruptly-dropped)
        // socket. Lets the other side END instead of trying to reconnect.
        this.dispatchEvent(new CustomEvent("peer-bye"));
      }
    });
  }

  sendPeerState({ mic, cam }) {
    if (this.dataChannel?.readyState !== "open") return;
    this.dataChannel.send(JSON.stringify({ kind: "state", mic, cam, ts: Date.now() }));
  }

  // In a call set up by links there is no server to restart ICE through, only
  // the call itself.
  sendSignalOverCall(msg) {
    if (this.dataChannel?.readyState !== "open") return false;
    this.dataChannel.send(JSON.stringify({ kind: "signal", msg }));
    return true;
  }

  // The local description with every candidate in it, for a link. A TURN server
  // that does not answer would hold the end of gathering for up to 40 s.
  async completeDescription(maxMs = 5000) {
    const { pc } = this;
    if (pc.iceGatheringState !== "complete") {
      await Promise.race([
        new Promise((r) => pc.addEventListener("icegatheringstatechange", () => pc.iceGatheringState === "complete" && r())),
        new Promise((r) => setTimeout(r, maxMs)),
      ]);
    }
    return pc.localDescription.sdp;
  }

  // P2P "I'm hanging up" over the data channel. More reliable than the
  // signaling "bye" on a flaky network (the data channel is direct and still
  // up at hangup time), so the peer learns it was intentional and ends rather
  // than treating the dropped media as a network failure to recover from.
  sendBye() {
    if (this.dataChannel?.readyState !== "open") return false;
    try { this.dataChannel.send(JSON.stringify({ kind: "bye" })); return true; }
    catch { return false; }
  }

  /** True: it is another page now. */
  _describeTheirs(sdp) {
    this.describing = this.pc.setRemoteDescription(sdp).then(() => this._noticeNewPage());
    return this.describing;
  }

  /**
   * After every description of the other side. True: it is another page now (a
   * reload, a crash), and the code on the screen was about the old one.
   */
  _noticeNewPage() {
    const theirs = fingerprints(this.pc.remoteDescription.sdp);
    const isNew = !!this.theirs && this.theirs !== theirs;
    this.theirs = theirs;
    if (isNew) {
      this.checkedWith = null;
      this.dispatchEvent(new CustomEvent("check", { detail: { restarted: true } }));
    }
    return isNew;
  }

  async handleOffer(sdp) {
    log("[sig] offer received");
    if (!this.pc) await this.start({ role: this.role || "guest" });
    // Who waited alone was the host and has made a channel; over the public
    // servers the other one can become the host and brings another. With two
    // there are two checks, and each side shows the code of whichever came last.
    // And when the page of the other side has crashed, its channel still looks open
    // here and holds the number the new page takes for its own: that one would
    // never open, and there would be no code and no chat.
    const isAnotherPage = !!this.theirs && this.theirs !== fingerprints(sdp.sdp);
    if (this.dataChannel?.readyState === "connecting" || isAnotherPage) this.dataChannel?.close();
    await this._describeTheirs(sdp);
    if (this.pendingIce.length) {
      log(`[ice] flushing ${this.pendingIce.length} buffered candidate(s)`);
      for (const c of this.pendingIce) {
        try { await this.pc.addIceCandidate(c); }
        catch (err) { warn("flush ICE failed", err); }
      }
      this.pendingIce = [];
    }
    const answer = await this.pc.createAnswer();
    await this.pc.setLocalDescription(answer);
    this._sendDescription(answer);
  }

  _sendDescription(sdp, note = "") {
    const way = this.sendSignal({ type: sdp.type, sdp });
    if (way) log(`[sig] ${sdp.type}${note} sent over ${way}`);
    else log(`[sig] ${sdp.type}${note} ready, nothing to send it over`); // a call by link: it goes into the link
  }

  async handleAnswer(sdp) {
    log("[sig] answer received");
    // The page of the other side has crashed: nobody has closed the old channel,
    // it looks open, and there is no one at its end. Looked at now: a new one can
    // open before the next line is over.
    const wasOpen = this.dataChannel?.readyState === "open";
    if (await this._describeTheirs(sdp) && wasOpen) {
      this.dataChannel.close();
      this._openChannel();
    }
    if (this.pendingIce.length) {
      log(`[ice] flushing ${this.pendingIce.length} buffered candidate(s)`);
      for (const c of this.pendingIce) {
        try { await this.pc.addIceCandidate(c); }
        catch (err) { warn("flush ICE failed", err); }
      }
      this.pendingIce = [];
    }
  }

  async handleIce(candidate) {
    if (!this.pc?.remoteDescription) {
      this.pendingIce.push(candidate);
      return;
    }
    try { await this.pc.addIceCandidate(candidate); }
    catch (err) { warn("addIceCandidate failed", err); }
  }

  /**
   * Re-acquire camera + mic after iOS suspended them. A standalone PWA (added
   * to the iPhone home screen) is frozen when backgrounded / when the
   * notification shade opens, and iOS *ends* the getUserMedia tracks — they
   * don't resume on their own. Call this on resume.
   *
   * Returns true if it actually replaced dead tracks, false if the tracks
   * were still live (nothing to do). Throws if getUserMedia rejects (iOS may
   * want a fresh user gesture) so the caller can prompt with a tap.
   */
  async recoverMedia() {
    await this._micCheck;
    if (!this.localStream) return false;
    const vid = this.localStream.getVideoTracks()[0];
    const aud = this.localStream.getAudioTracks()[0];
    const dead = (t) => t?.readyState === "ended"; // no track = no such device
    if (!dead(vid) && !dead(aud)) return false;

    log("[call] re-acquiring media (tracks ended while backgrounded)");
    const profile = QUALITY_PRESETS[this._qualityPreset || "auto"];
    const video = vid ? { ...profile.constraints } : false;
    const audio = await this._pickMicrophone();
    if (this.ended) return false;
    const fresh = await navigator.mediaDevices.getUserMedia({ audio, video });
    if (this._dropIfEnded(fresh)) return false;
    this._applyEnabled(fresh);
    const newVid = fresh.getVideoTracks()[0] || null;
    const newAud = fresh.getAudioTracks()[0] || null;

    if (this.pc) {
      for (const sender of this.pc.getSenders()) {
        const kind = sender.track?.kind;
        try {
          if (kind === "video" && newVid) await sender.replaceTrack(newVid);
          else if (kind === "audio" && newAud) await sender.replaceTrack(newAud);
        } catch (err) { warn("[call] replaceTrack on recover failed", err); }
      }
    }

    for (const t of this.localStream.getTracks()) { try { t.stop(); } catch {} }
    this.localStream = fresh;
    this._applyEnabled(fresh);
    this.cameraTrack = newVid;
    this._watchMicrophone();
    this.setQuality(this._qualityPreset || "auto").catch(() => {});
    return true;
  }

  setMicEnabled(enabled) {
    this.micEnabled = enabled;
    this._applyEnabled(this.localStream);
  }

  setCameraEnabled(enabled) {
    this.camEnabled = enabled;
    this._applyEnabled(this.localStream);
  }

  /**
   * getUserMedia always returns live tracks, so every replacement track must
   * get the user's mute/camera state BEFORE replaceTrack — otherwise the peer
   * hears or sees someone who believes they are muted. Applied once more after
   * the track lands in localStream: the user may have toggled meanwhile.
   */
  _applyEnabled(stream) {
    for (const t of stream?.getAudioTracks() || []) t.enabled = this.micEnabled;
    for (const t of stream?.getVideoTracks() || []) t.enabled = this.camEnabled;
  }

  async startScreenShare() {
    if (this.screenStream) return false;
    if (typeof navigator.mediaDevices?.getDisplayMedia !== "function") {
      const err = new Error("Screen sharing isn't supported on this browser.");
      err.name = "NotSupportedError";
      throw err;
    }
    if (!this.pc) throw new Error("No active call");
    const stream = await navigator.mediaDevices.getDisplayMedia({ video: true });
    if (this._dropIfEnded(stream)) return false;
    const screenTrack = stream.getVideoTracks()[0];
    const sender = this.pc.getSenders().find((s) => s.track && s.track.kind === "video");
    if (!sender) {
      stream.getTracks().forEach((t) => t.stop());
      throw new Error("No video sender");
    }
    try {
      await sender.replaceTrack(screenTrack);
    } catch (err) {
      stream.getTracks().forEach((t) => t.stop());
      throw err;
    }
    this.screenStream = stream;
    // The browser's own "Stop sharing" button fires "ended" on the screen
    // track. We need to (a) clean up our state and (b) emit an event so the
    // UI can flip its share-button back. Without the dispatchEvent, the UI
    // toggle stayed in the "sharing" state until the user clicked it.
    screenTrack.addEventListener("ended", () => {
      this.stopScreenShare().finally(() => {
        this.dispatchEvent(new CustomEvent("screen-share-ended"));
      });
    });
    return true;
  }

  async stopScreenShare() {
    if (!this.screenStream) return;
    const sender = this.pc.getSenders().find((s) => s.track && s.track.kind === "video");
    if (sender && this.cameraTrack) {
      await sender.replaceTrack(this.cameraTrack);
    }
    for (const t of this.screenStream.getTracks()) t.stop();
    this.screenStream = null;
  }

  async setVideoDevice(deviceId) {
    const profile = QUALITY_PRESETS[this._qualityPreset || "auto"];
    const video = { deviceId: { exact: deviceId }, ...(profile.constraints || {}) };
    const newStream = await navigator.mediaDevices.getUserMedia({ video });
    if (this._dropIfEnded(newStream)) return;
    this._applyEnabled(newStream);
    const newTrack = newStream.getVideoTracks()[0];
    const sender = this.pc?.getSenders().find((s) => s.track && s.track.kind === "video");
    if (sender) await sender.replaceTrack(newTrack);
    if (this.cameraTrack) this.cameraTrack.stop();
    this.cameraTrack = newTrack;
    // Splice into local stream for the preview.
    const oldVid = this.localStream.getVideoTracks()[0];
    if (oldVid) this.localStream.removeTrack(oldVid);
    this.localStream.addTrack(newTrack);
    this._applyEnabled(this.localStream);
    this.setQuality(this._qualityPreset || "auto").catch(() => {});
  }

  setAudioDevice(deviceId) {
    return this._openMicrophone({ deviceId: { exact: deviceId } });
  }

  async _openMicrophone(audio) {
    const newStream = await navigator.mediaDevices.getUserMedia({ audio });
    if (this._dropIfEnded(newStream)) return;
    this._applyEnabled(newStream);
    const newTrack = newStream.getAudioTracks()[0];
    const sender = this.pc?.getSenders().find((s) => s.track && s.track.kind === "audio");
    if (sender) await sender.replaceTrack(newTrack);
    const oldAud = this.localStream.getAudioTracks()[0];
    if (oldAud) { oldAud.stop(); this.localStream.removeTrack(oldAud); }
    this.localStream.addTrack(newTrack);
    this._applyEnabled(this.localStream);
    this._watchMicrophone();
  }

  sendChat(text) {
    if (this.dataChannel?.readyState === "open") {
      this.dataChannel.send(JSON.stringify({ kind: "msg", text, ts: Date.now() }));
    }
  }

  hangup() {
    this.ended = true;
    clearTimeout(this._gatheringTimer);
    clearTimeout(this._silentTimer);
    try { this.dataChannel?.close(); } catch {}
    try { this.pc?.close(); } catch {}
    for (const t of this.localStream?.getTracks() || []) t.stop();
    for (const t of this.screenStream?.getTracks() || []) t.stop();
    this.pc = null;
    this.localStream = null;
    this.screenStream = null;
  }
}
