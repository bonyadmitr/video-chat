import { Channels } from "/video-chat/js/channels.js";
import { Call } from "/video-chat/js/call.js";
import { Chat } from "/video-chat/js/chat.js";
import { canUnpack, findCode, pack, turnForLink, unpack } from "/video-chat/js/invite.js";
import { applyDom, getLang, setLang, t } from "/video-chat/js/i18n.js";
import { applyIcons, setIcon } from "/video-chat/js/icons.js";
import { log, warn, error, downloadLogs, clearLogs, flushLogs, beforeLeaving, setLogRoom } from "/video-chat/js/logger.js";
import { VERSION } from "/video-chat/js/version.js";
import { keepInPhone } from "/video-chat/js/offline.js";
import { BASE, roomFromAddress, roomUrl, serverUrl } from "/video-chat/js/site.js";
import { knownSecret, rememberRoom } from "/video-chat/js/rooms.js";
import { newSecret, openRoom, secretFrom } from "/video-chat/js/secret.js";
import { loadDevice, meetDevice } from "/video-chat/js/device.js";
import { codeInWords } from "/video-chat/js/check.js";
import { answeredBy, connectionLines, isNews, isRelay, routeOf, selectedPair } from "/video-chat/js/route.js";

applyDom();
applyIcons();
keepInPhone();
for (const el of document.querySelectorAll(".app-version")) el.textContent = `v${VERSION}`;

const localVideo  = document.getElementById("local");
const remoteVideo = document.getElementById("remote");
const remoteAudio = document.getElementById("remote-audio");
const banner     = document.getElementById("banner");
const bannerText = document.getElementById("banner-text");
const bannerAction = document.getElementById("banner-action");
const stage      = document.getElementById("stage");
const callRoot   = document.getElementById("call-root");
const chatPanel  = document.getElementById("chat");
const chatBadge  = document.getElementById("chat-badge");
const btnMute    = document.getElementById("btn-mute");
const btnCam     = document.getElementById("btn-cam");
const btnFlipCam = document.getElementById("btn-flip-cam");
const btnChat    = document.getElementById("btn-chat");
const btnShare   = document.getElementById("btn-share");
const btnFit     = document.getElementById("btn-fit");
const btnFullscreen = document.getElementById("btn-fullscreen");
const btnHangup  = document.getElementById("btn-hangup");

const roomName = roomFromAddress();
let secret = null;
let room = null; // promise of openRoom()

function useSecret(value, { remember = true } = {}) {
  secret = value;
  history.replaceState(null, "", `${location.pathname}${location.search}#k=${secret}`);
  if (remember) rememberRoom(roomName, secret);
  room = openRoom(roomName, secret);
  room.then(({ serverId }) => setLogRoom(serverId), (err) => error("[ui] no key of the room:", err));
}
const roomLink = () => location.origin + roomUrl(roomName, secret);

// Banner with optional auto-hide and optional action button.
// `action` is { label, iconName, onClick } or undefined.
let bannerTimer = null;
let bannerActionHandler = null;
function showBanner(text, autoHideMs = 0, action = null) {
  bannerText.textContent = text;
  if (bannerActionHandler) {
    bannerAction.removeEventListener("click", bannerActionHandler);
    bannerActionHandler = null;
  }
  if (action) {
    const labelText = typeof action.label === "string" ? action.label : "";
    bannerAction.innerHTML = "";
    if (action.iconName) {
      const span = document.createElement("span");
      span.className = "ico";
      span.setAttribute("data-icon", action.iconName);
      bannerAction.appendChild(span);
      applyIcons(bannerAction);
    }
    const lbl = document.createElement("span");
    lbl.textContent = labelText;
    bannerAction.appendChild(lbl);
    bannerAction.hidden = false;
    bannerActionHandler = action.onClick;
    bannerAction.addEventListener("click", bannerActionHandler);
  } else {
    bannerAction.hidden = true;
  }
  banner.classList.remove("hidden");
  if (bannerTimer) { clearTimeout(bannerTimer); bannerTimer = null; }
  if (autoHideMs > 0) {
    bannerTimer = setTimeout(() => hideBanner(), autoHideMs);
  }
}
function hideBanner() {
  banner.classList.add("hidden");
  bannerAction.hidden = true;
  if (bannerActionHandler) {
    bannerAction.removeEventListener("click", bannerActionHandler);
    bannerActionHandler = null;
  }
  if (bannerTimer) { clearTimeout(bannerTimer); bannerTimer = null; }
}

// Native share with clipboard fallback. Used by the "Waiting…" banner.
async function shareLink(url) {
  // navigator.share is the right tool but Safari requires a user gesture
  // AND a https origin (we have both here). Fall back to clipboard.
  if (navigator.share) {
    try {
      await navigator.share({ url, title: t("landing.title"), text: t("join.body") });
      return;
    } catch (err) {
      if (err?.name === "AbortError") return; // user cancelled
      warn("navigator.share failed, falling back to clipboard", err);
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    showBanner(t("status.linkCopied"), 3000);
    return "copied";
  } catch (err) {
    warn("clipboard write failed", err);
    // Last-ditch: select-and-copy via execCommand on a hidden textarea.
    const ta = document.createElement("textarea");
    ta.value = url;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand("copy"); showBanner(t("status.linkCopied"), 3000); }
    catch {}
    ta.remove();
  }
}

// Update both icon and i18n label of a control button. Also mirrors the
// .active class into aria-pressed so screen readers expose the toggle state.
function setBtnState(btn, iconName, labelKey) {
  setIcon(btn.querySelector(".ico"), iconName);
  const lbl = btn.querySelector(".lbl");
  if (lbl) {
    lbl.setAttribute("data-i18n", labelKey);
    lbl.textContent = t(labelKey);
  }
  if (btn.hasAttribute("aria-pressed")) {
    btn.setAttribute("aria-pressed", String(btn.classList.contains("active")));
  }
}

// Sync the <video.local> aspect-ratio with the real video dimensions.
// Uses element.videoWidth/videoHeight which is reliable once the video has
// loaded a frame. Re-runs on "resize" too — fires whenever the source
// dimensions change (e.g. user switched camera or quality preset).
function syncLocalAspect() {
  const w = localVideo.videoWidth;
  const h = localVideo.videoHeight;
  if (w > 0 && h > 0) {
    localVideo.style.aspectRatio = `${w} / ${h}`;
  }
}
localVideo.addEventListener("loadedmetadata", syncLocalAspect);
localVideo.addEventListener("resize", syncLocalAspect);

// iOS Safari quirks — see commit history for context.
function attachLocalStream(stream) {
  localVideo.muted = true;
  localVideo.defaultMuted = true;
  localVideo.playsInline = true;
  localVideo.autoplay = true;
  const previewStream = new MediaStream(stream.getVideoTracks());
  localVideo.srcObject = previewStream;
  // Mirror the self-view only for the front/selfie camera. The rear ("main")
  // camera and unknown desktop webcams default to mirrored too only if not
  // explicitly environment-facing: front/unknown → mirror, environment → no.
  const facing = stream.getVideoTracks()[0]?.getSettings?.().facingMode;
  localVideo.classList.toggle("mirror", facing !== "environment");
  // syncLocalAspect runs automatically via the loadedmetadata/resize listeners
  // registered at module scope.

  const tryPlay = () => {
    const p = localVideo.play();
    if (!p || typeof p.then !== "function") return;
    p.catch(() => {
      const onGesture = () => {
        localVideo.play().catch(() => {});
        document.removeEventListener("touchend", onGesture, true);
        document.removeEventListener("click", onGesture, true);
      };
      document.addEventListener("touchend", onGesture, { capture: true, once: true });
      document.addEventListener("click", onGesture, { capture: true, once: true });
    });
  };

  if (localVideo.readyState >= 1) tryPlay();
  else localVideo.addEventListener("loadedmetadata", tryPlay, { once: true });
}

// "Phoneish" is the only UA fingerprint we can trust for "this device
// physically can't share a screen". We deliberately do NOT try to detect
// iPad — since iPadOS 13 it identifies as Macintosh in the UA, and the
// classic `Macintosh + maxTouchPoints > 1` trick also matches touch-Mac
// configurations (external touch displays, etc.), which is a false
// positive. iPadOS 16.4+ actually supports getDisplayMedia, so showing
// the button on iPads is correct most of the time. The first failed
// click flips localStorage so the button stays hidden afterwards.
const isPhoneByUA = /iPhone|iPod|Android.*Mobile|Mobi/.test(navigator.userAgent);

// iOS exposes virtual "combo" cameras — "Back Dual Wide Camera", "Back
// Triple Camera", "Back Dual Camera" — that fuse several lenses so the
// system can auto-switch between them (macro / depth / zoom). They aren't
// physical lenses you'd pick by hand; in a 1-on-1 chat they just duplicate
// "Back Camera" and clutter the picker, so we hide them from both the
// Settings list and the flip-cycle.
const VIRTUAL_CAM_RE = /\b(dual|triple)\b/i;
async function listCameras() {
  const devices = await navigator.mediaDevices.enumerateDevices();
  const cams = devices
    .filter((d) => d.kind === "videoinput")
    .filter((d) => !VIRTUAL_CAM_RE.test(d.label));
  // Dedupe by deviceId — some platforms list the same physical camera under
  // more than one entry, which made the flip button appear when there was
  // really only one camera. Keyed on deviceId (not groupId) so the iPhone's
  // distinct front/back cameras are never collapsed.
  const seen = new Set();
  return cams.filter((d) => {
    if (!d.deviceId || seen.has(d.deviceId)) return d.deviceId ? false : true;
    seen.add(d.deviceId);
    return true;
  });
}

// Front-facing camera (selfie). Identified by label on iOS/Android.
function frontCam(cams) {
  return cams.find((d) => /front/i.test(d.label));
}
// The "main" back camera — the plain wide rear lens, not the ultra-wide or
// telephoto. On iOS its label is exactly "Back Camera"; fall back to the
// first rear lens that isn't an ultra-wide/telephoto/wide variant.
function mainBackCam(cams) {
  const backs = cams.filter((d) => /back/i.test(d.label));
  return backs.find((d) => /^back camera$/i.test(d.label))
      || backs.find((d) => !/(ultra|tele|wide)/i.test(d.label))
      || backs[0];
}

// Share button: hide ASAP on signals that screen sharing definitely won't
// work, AND remember a previous failure across sessions so we don't even
// need a click to know.
const SHARE_DISABLED_KEY = "webvideochat.share-unsupported";
const shareDefinitelyBroken =
  isPhoneByUA
  || typeof navigator.mediaDevices?.getDisplayMedia !== "function"
  || localStorage.getItem(SHARE_DISABLED_KEY) === "1";
if (shareDefinitelyBroken) btnShare.hidden = true;
function markShareBroken() {
  try { localStorage.setItem(SHARE_DISABLED_KEY, "1"); } catch {}
  btnShare.hidden = true;
}

// Fullscreen support detection.
const hasFullscreenApi =
  typeof callRoot.requestFullscreen === "function"
  || typeof callRoot.webkitRequestFullscreen === "function";
const hasIosVideoFs = typeof remoteVideo.webkitEnterFullscreen === "function";
if (!hasFullscreenApi && !hasIosVideoFs) btnFullscreen.hidden = true;

// Standalone = launched from the iOS home screen (added as an app). iOS
// restricts the native fullscreen video player and Picture-in-Picture in
// this mode, which is why the fullscreen button and "minimise to keep video"
// don't behave like they do in Safari.
const isStandalone = window.navigator.standalone === true
  || (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches);
log("[ui] display:", isStandalone ? "standalone(PWA)" : "browser",
    "fsApi=", hasFullscreenApi, "iosVideoFs=", hasIosVideoFs,
    "pip=", typeof remoteVideo.requestPictureInPicture === "function");

// Generic language-switch wiring. Used for both the Join overlay and the
// Settings modal; langchange event keeps them in sync.
function setupLangSwitch(switchEl) {
  if (!switchEl) return;
  function paint() {
    const lang = getLang();
    for (const btn of switchEl.querySelectorAll("button")) {
      btn.classList.toggle("active", btn.dataset.lang === lang);
    }
  }
  paint();
  switchEl.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-lang]");
    if (!btn) return;
    setLang(btn.dataset.lang);
  });
  window.addEventListener("langchange", paint);
}
setupLangSwitch(document.getElementById("lang-switch"));
setupLangSwitch(document.getElementById("settings-lang"));

const FALLBACK_ICE = [{ urls: ["stun:stun.cloudflare.com:3478", "stun:stun.l.google.com:19302", "stun:stun.sipnet.ru:3478"] }];

// Without our server the call still works over the other paths, and the peer
// may have the TURN passwords, so do not hold the Join button for long.
async function loadConfig(btnJoin) {
  try {
    const giveUpAt = Date.now() + 5000; // refreshCredentials goes on trying
    for (let attempt = 1; Date.now() < giveUpAt; attempt++) {
      try {
        const res = await fetch(serverUrl("/config.json"), { signal: AbortSignal.timeout(giveUpAt - Date.now()) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return await res.json();
      } catch (err) {
        warn(`[cfg] attempt ${attempt} failed:`, err);
        btnJoin.textContent = t("status.reconnecting"); // the banner is under the overlay
        await new Promise((r) => setTimeout(r, 1000));
      }
    }
    return { iceServers: FALLBACK_ICE };
  } finally {
    btnJoin.textContent = t("join.button");
  }
}

(async function main() {
  // First: some screens below end with a return, and they need the way out too.
  for (const btn of document.querySelectorAll(".go-home")) btn.addEventListener("click", () => { location.href = BASE; });
  if (!window.isSecureContext) {
    document.getElementById("https-modal").hidden = false;
    return;
  }

  // Before anything that needs our server: a call by links is for the time when
  // the server is closed.
  const REPLY_KEY = "webvideochat.reply";
  const setText = (id, key) => {
    const el = document.getElementById(id);
    el.setAttribute("data-i18n", key); // survives a change of language
    el.textContent = t(key);
  };
  const joinText = (key) => setText("join-body", key);
  let invitation = null;
  const inviteCode = findCode(location.hash, "i");
  if (findCode(location.hash, "a")) {
    localStorage.setItem(REPLY_KEY, location.hash);
    unpack(findCode(location.hash, "a")).then(({ id }) => log("[link] reply opened, invitation", String(id).slice(0, 8)),
      (err) => warn("[link] broken reply:", err));
    setText("join-title", "link.replyPassedTitle");
    joinText("link.replyPassed");
    document.getElementById("join-actions").hidden = true;
    document.getElementById("btn-by-link").hidden = true;
    history.replaceState(null, "", BASE); // the reply has addresses of the other person in it
    return;
  }
  // A link without the key: of a version before 0.10.0, or only a part of it.
  const secretInLink = secretFrom(location.hash);
  const isCutLink = !secretInLink && /[#&]k=/.test(location.hash);
  const kept = knownSecret(roomName);
  const found = secretInLink ?? (isCutLink ? null : kept);
  // Also takes the invitation out of the address: a reload must not answer it
  // twice. A cut link stays there, after a reload it is still a cut one.
  const isOtherRoom = !!secretInLink && !!kept && kept !== secretInLink;
  if (found) useSecret(found, { remember: !isOtherRoom });
  else if (inviteCode) history.replaceState(null, "", location.pathname + location.search);
  if (inviteCode) {
    document.getElementById("btn-by-link").hidden = true;
    try {
      invitation = await unpack(inviteCode);
      log("[link] invitation opened", String(invitation.id).slice(0, 8));
    }
    catch (err) {
      warn("[link] broken invitation:", err);
      joinText(canUnpack(inviteCode) ? "link.badInvite" : "link.oldBrowser");
    }
  }

  const btnJoin = document.getElementById("btn-join");
  const btnNewLink = document.getElementById("btn-new-link");
  const btnSendLink = document.getElementById("btn-send-link");
  // With a cut link the room is there: a new one would only part the two.
  btnNewLink.hidden = !!inviteCode || isCutLink;
  if (secret) btnNewLink.classList.add("link-button");
  if (!secret && !invitation) btnJoin.hidden = true;
  // Anybody can send a link with a name that is on the list. It takes the place
  // of the one kept only when the person joins.
  if (isOtherRoom) joinText("room.otherLink");
  if (!secret && !inviteCode) {
    log("[ui] link without the key:", isCutLink ? "cut" : "old");
    setText("join-title", isCutLink ? "room.cutTitle" : "room.oldTitle");
    joinText(isCutLink ? "room.cutLink" : "room.oldLink");
  }
  btnNewLink.addEventListener("click", () => {
    log("[ui] tap: new link");
    useSecret(newSecret());
    setText("join-title", "room.newTitle");
    joinText("room.newLink");
    btnNewLink.hidden = true;
    btnSendLink.hidden = btnJoin.hidden = false;
  });
  btnSendLink.addEventListener("click", async () => {
    if (await shareLink(roomLink()) === "copied") btnSendLink.textContent = t("status.linkCopied");
  });

  const [device, cfg] = await Promise.all([loadDevice(), loadConfig(btnJoin)]);
  const wsUrl = cfg.signalingUrl || new URL(serverUrl("/ws"), location.href).href.replace(/^http/, "ws");
  // Log the ICE config so cross-network failures ("couldn't connect without
  // VPN") are diagnosable: if there's no turn:/turns: entry here, NAT
  // traversal relies on STUN only and will fail between symmetric NATs.
  {
    const hosts = (kind) => [...new Set((cfg.iceServers || []).flatMap((s) => s.urls)
      .filter((u) => kind.test(u)).map((u) => u.split(":")[1]))].join(" ") || "NONE";
    log(`[cfg] stun: ${hosts(/^stun:/)}; turn: ${hosts(/^turns?:/)}`);
  }

  const hasTurnPassword = (servers) => servers.some((s) => s.credential);
  // null: no TURN password at all.
  let credentialsAt = hasTurnPassword(cfg.iceServers) ? Date.now() : null;
  const PATH_KEY = "webvideochat.path";
  const signaling = new Channels(wsUrl, {
    device,
    relayOnly: localStorage.getItem(PATH_KEY) === "relay",
    getIce: () => ({
      iceServers: call.iceServers,
      iceAge: credentialsAt === null ? null : Math.round((Date.now() - credentialsAt) / 1000),
    }),
  });
  const call = new Call({
    iceServers: cfg.iceServers,
    sendSignal: (msg) => signaling.send(msg),
    device,
  });

  call.addEventListener("remote-track", (e) => {
    const stream = e.detail;
    // Full A/V stream on the video element, UN-muted. This is the only config
    // iOS lets enter fullscreen/PiP via webkitEnterFullscreen(): a muted OR
    // video-only inline MediaStream is blocked (both were confirmed to leave
    // mode=inline in the logs). Audio therefore plays through the video
    // element again. Trade-off: audio no longer survives *closing* PiP while
    // backgrounded (it does survive with PiP open) — that needed the muted
    // separate-audio trick which kills fullscreen. Fullscreen is the priority.
    remoteVideo.srcObject = stream;
    remoteVideo.muted = false;
    remoteVideo.play?.().catch(() => {});
  });

  // Track whether the peer ended the call so we don't show a misleading
  // "Reconnecting…" banner over the "Peer left." message when the PC
  // subsequently transitions to disconnected/failed.
  let peerEnded = false;

  // Keepalive: ping /health every ~5 min while the call is up. Render's
  // free tier sleeps a service after ~15 min of idle HTTP traffic, even
  // if WebSockets are still chatting. A periodic GET keeps the box warm.
  const keepaliveTimer = setInterval(() => {
    if (peerEnded) return;
    fetch(serverUrl("/health"), { cache: "no-store" }).catch(() => {});
  }, 5 * 60 * 1000);

  // TURN credentials live 1 to 2 hours when we get them. Checked every minute
  // and not by one 50-minute timer: iOS stops timers in a frozen tab, and a
  // failed refresh must be repeated soon.
  const credentialsOlderThan = (minutes) => credentialsAt === null || Date.now() - credentialsAt >= minutes * 60_000;
  signaling.addEventListener("ice-servers", (e) => {
    log("[turn] passwords received from the peer");
    applyCredentials(e.detail.iceServers, e.detail.at).catch((err) => warn("[turn] restart failed:", err));
  });
  async function refreshCredentials(maxAgeMinutes) {
    if (peerEnded || !credentialsOlderThan(maxAgeMinutes)) return;
    try {
      const res = await fetch(serverUrl("/config.json"), { cache: "no-store", signal: AbortSignal.timeout(10_000) });
      const fresh = await res.json();
      if (!fresh.iceServers) { warn("[turn] refresh: no iceServers in response"); return; }
      // A server without any TURN: the same answer every minute is no news.
      if (hasTurnPassword(fresh.iceServers)) await applyCredentials(fresh.iceServers, Date.now());
    } catch (err) {
      warn("[turn] refresh failed:", err);
    }
  }
  async function applyCredentials(iceServers, at) {
    const isFirst = credentialsAt === null;
    credentialsAt = at;
    call.refreshIceServers(iceServers);
    if (!call.pc?.remoteDescription) return;
    // If media is relayed, the live TURN allocation is bound to the OLD
    // credentials and dies when they expire — a config swap alone
    // won't migrate it. Re-establish with the fresh creds via ICE restart
    // so long relayed calls survive past the credential lifetime.
    const restart = (isFirst && call.pc.connectionState !== "connected") || await call.isUsingRelay();
    log(`[turn] credentials refreshed (${iceServers.length} servers), restart=${restart}`);
    if (!restart) return;
    if (call.role === "host") await call.createOffer({ iceRestart: true });
    else signaling.send({ type: "renegotiate" });
  }
  // Without any password ask more often at first: on the copy of the page the
  // server is often asleep, and it wakes up in half a minute.
  const openedAt = Date.now();
  let lastTry = Date.now();
  const turnRefreshTimer = setInterval(() => {
    const eager = credentialsAt === null && Date.now() - openedAt < 180_000;
    if (!eager && Date.now() - lastTry < 60_000) return;
    lastTry = Date.now();
    refreshCredentials(50);
  }, 10_000);

  window.addEventListener("beforeunload", stopAllTimers);

  // Auto-recover: while pc stays "failed", the host asks for a new path again
  // and again, an offer can be lost too. Never next to another offer: after a
  // return to the server "joined" sends its own, and two at once hang the call.
  const OFFERS_APART_MS = 10_000;
  let recoverTimer = null;
  function recoverIn(ms) {
    if (recoverTimer || call.role !== "host") return;
    recoverTimer = setTimeout(async () => {
      recoverTimer = null;
      if (peerEnded || call.role !== "host" || call.pc?.connectionState !== "failed") return;
      const canSend = signaling.active === "link" ? call.dataChannel?.readyState === "open" : signaling.canSend;
      if (canSend && Date.now() - (call.offeredAt ?? 0) >= OFFERS_APART_MS) {
        warn("[call] still failed, ICE restart");
        try { await call.createOffer({ iceRestart: true }); }
        catch (err) { error("[call] ICE restart failed:", err); }
      }
      recoverIn(30_000);
    }, ms);
  }

  // The one line that explains "it did not connect": without an answer to the
  // offer the connection never even becomes "failed".
  const CONNECT_PATIENCE_MS = 20_000;
  let connectTimer = null;
  let tappedAt = 0;
  let wasConnected = false;
  function explain(why) {
    warn(`[call] ${why}: ${signaling.describe()} ${call.describe()}`);
    call.dumpIceStats(why);
    logRoute();
  }
  function expectConnection() {
    if (connectTimer || call.pc?.connectionState === "connected") return;
    connectTimer = setTimeout(() => {
      connectTimer = null;
      if (!peerEnded && call.pc?.connectionState !== "connected") explain("NOT CONNECTED in 20 s");
    }, CONNECT_PATIENCE_MS);
  }
  const sinceTap = () => `${((Date.now() - tappedAt) / 1000).toFixed(1)} s after the tap`;
  remoteVideo.addEventListener("playing", () => { if (tappedAt) log("[call] video of the other person,", sinceTap()); }, { once: true });

  // Said once, whichever way the call ends.
  let summed = false;
  function sumUp(how) {
    if (summed || !tappedAt) return;
    summed = how !== "page left"; // "Back" can bring the page to life again
    if (!wasConnected) explain(`${how}, NEVER CONNECTED`);
    else {
      log(`[call] ${how}: ${Math.round((Date.now() - health.since) / 60_000)} min since connected, last path ${health.path}`
        + `, checks over TURN ${health.overTurn} of ${health.checks}, lowest fps ${health.lowestFps ?? "?"}`
        + `, lost packets ${health.lost ?? "?"}, video stalls ${health.stalls}`);
    }
    flushLogs();
  }
  beforeLeaving(() => sumUp("page left"));
  for (const type of ["online", "offline"]) {
    window.addEventListener(type, () => {
      log("[ui] network:", type);
      if (type === "online") signaling.wake();
    });
  }

  // Everything but the way of the video. Before waiting for getStats(): a call
  // that ends meanwhile has closed it all.
  const connectionsNow = () => ({
    answered: answeredBy(call.answered), meeting: signaling.meeting(), chat: call.dataChannel?.readyState,
  });
  const ROUTE_CHECK_MS = 5000;
  let routeTimer = null;
  let lastRoute = { way: "", text: "", at: 0 };
  async function logRoute() {
    if (!call.pc) return;
    const now = connectionsNow();
    try { now.route = routeOf(await call.pc.getStats()); } catch { return; }
    const { inUse, spare, answered } = connectionLines(now, (key) => t(key, "en"));
    const line = {
      way: JSON.stringify([now.route, now.chat, now.meeting.way]),
      text: `${inUse.join("; ")} | spare: ${spare.join("; ") || "-"} | answered: ${answered.join("; ")}`,
      at: Date.now(),
    };
    if (!isNews(lastRoute, line, line.at)) return;
    lastRoute = line;
    log("[route]", line.text);
  }

  let healthTimer = null;
  // Centralised teardown — clear every timer we own. Called from peer-left,
  // hangup, replaced, and beforeunload so timers don't fire on a torn-down
  // call (which would dereference call.pc=null and throw).
  function stopAllTimers() {
    if (connectTimer) { clearTimeout(connectTimer); connectTimer = null; }
    clearTimeout(codeTimer);
    stopAsking();
    if (recoverTimer) { clearTimeout(recoverTimer); recoverTimer = null; }
    if (healthTimer) { clearInterval(healthTimer); healthTimer = null; }
    clearInterval(routeTimer);
    if (peerLostTimer) { clearInterval(peerLostTimer); peerLostTimer = null; }
    if (typeof keepaliveTimer !== "undefined") clearInterval(keepaliveTimer);
    if (typeof turnRefreshTimer !== "undefined") clearInterval(turnRefreshTimer);
    if (typeof statsTimer !== "undefined" && statsTimer) {
      clearInterval(statsTimer);
      statsTimer = null;
    }
  }

  // Media-health monitor. The "video disappears after ~50 min" reports show
  // the connection staying "connected" while frames stop — a media-layer
  // freeze that connection-state logging can't see. This polls getStats every
  // 15s, logs every fourth check (all of them around a failure), and recovers a
  // stalled inbound video: host ICE-restarts; guest asks the host to via a
  // "renegotiate" signal (the host can't see the guest's inbound freeze).
  const LOG_EVERY_CHECKS = 4;
  const BAD_FPS = 10;
  const health = { since: 0, checks: 0, overTurn: 0, stalls: 0, lowestFps: null, lost: null, path: "?", unlogged: [], wasBad: false };
  /** The checks not logged yet, with their own times: what led to a failure. */
  function logHealth() {
    for (const line of health.unlogged.splice(0)) log(line);
  }
  let _prevInboundFrames = -1, _prevBytes = 0, _prevAudioBytes = 0, _stalls = 0;
  async function pollHealth() {
    if (peerEnded || !call.pc || typeof call.pc.getStats !== "function") return;
    let inV, inA, outV, chosen;
    try {
      const stats = await call.pc.getStats();
      stats.forEach((r) => {
        if (r.type === "inbound-rtp" && r.kind === "video") inV = r;
        else if (r.type === "inbound-rtp" && r.kind === "audio") inA = r;
        else if (r.type === "outbound-rtp" && r.kind === "video") outV = r;
      });
      chosen = selectedPair(stats);
    } catch (err) { warn("[health] getStats failed", err); return; }
    const { pair, local, remote } = chosen;
    const lt = local?.candidateType, rt = remote?.candidateType;
    const rtt = pair?.currentRoundTripTime != null ? Math.round(pair.currentRoundTripTime * 1000) + "ms" : "?";
    const frames = inV?.framesDecoded ?? inV?.framesReceived;
    const bytes = inV?.bytesReceived ?? 0;
    const kbps = _prevBytes ? Math.round((bytes - _prevBytes) * 8 / 15 / 1000) : 0;
    const lct = call.localStream?.getVideoTracks?.()[0];
    const rct = call.remoteStream?.getVideoTracks?.()[0];
    const fps = inV?.framesPerSecond;
    const audioBytes = inA?.bytesReceived ?? 0;
    const audioKbps = Math.round((audioBytes - _prevAudioBytes) * 8 / 15 / 1000);
    health.unlogged.push(`[health] ${new Date().toISOString().slice(11, 19)} ${call.pc?.connectionState} pair=${lt || "?"}/${rt || "?"} rtt=${rtt}`
      + ` in{fps=${fps ?? "?"} dec=${frames ?? "?"} lost=${inV?.packetsLost ?? "?"}`
      + ` ${inV?.frameWidth || "?"}x${inV?.frameHeight || "?"} ${kbps}kbps audio=${audioKbps}kbps}`
      + ` out{fps=${outV?.framesPerSecond ?? "?"} sent=${outV?.framesSent ?? "?"}}`
      + ` cam{ready=${lct?.readyState || "?"} muted=${lct?.muted}}`
      + ` rmt{muted=${rct?.muted}}`);
    health.checks++;
    if (isRelay(local) || isRelay(remote)) health.overTurn++;
    if (lt) health.path = `${lt}/${rt}`;
    health.lost = inV?.packetsLost ?? health.lost;
    // With their camera off or our page hidden few frames are no news.
    const countsFrames = typeof fps === "number" && peerCamBadge.hidden && !document.hidden;
    if (countsFrames) health.lowestFps = Math.min(health.lowestFps ?? fps, fps);
    const isBad = countsFrames && fps < BAD_FPS;
    if (isBad && !health.wasBad) logHealth();
    else if (health.checks % LOG_EVERY_CHECKS === 0) log(health.unlogged.splice(0).at(-1));
    health.wasBad = isBad;
    _prevBytes = bytes;
    _prevAudioBytes = audioBytes;
    if (!call.pc) return; // hung up while the numbers were collected

    // Stall detection: frames not advancing while "connected" and the peer
    // isn't intentionally muted/off.
    if (call.pc.connectionState === "connected" && typeof frames === "number" && rct && !rct.muted) {
      if (frames === _prevInboundFrames) {
        _stalls++;
        if (_stalls >= 2) { // ~30s without a new decoded frame
          health.stalls++;
          logHealth();
          warn("[health] inbound video STALLED ~30s — recovering (role=" + call.role + ")");
          if (call.role === "host") {
            call.createOffer({ iceRestart: true }).catch((err) => warn("[health] stall ICE restart failed", err));
          } else {
            log("[health] asking host to renegotiate");
            signaling.send({ type: "renegotiate" });
          }
          _stalls = 0; // re-try in ~30s if the recovery didn't take
        }
      } else {
        _stalls = 0;
      }
      _prevInboundFrames = frames;
    }
  }
  function startHealthMonitor() {
    if (healthTimer) return;
    _prevInboundFrames = -1; _prevBytes = 0; _stalls = 0;
    health.since ||= Date.now();
    healthTimer = setInterval(pollHealth, 15_000);
    routeTimer = setInterval(logRoute, ROUTE_CHECK_MS);
    setTimeout(logRoute, 1000); // the browser names the pair a moment after "connected"
  }
  call.addEventListener("connection-state", (e) => {
    if (peerEnded) return;
    if (e.detail === "connected") {
      if (!wasConnected) log("[call] connected,", sinceTap());
      wasConnected = true;
      clearTimeout(connectTimer);
      connectTimer = null;
      hideBanner();
      document.getElementById("full-modal").hidden = true;
      signaling.holdPeer();
      noteDevice(signaling.callDevice);
      expectCode();
      stopAsking();
      if (strangerUntold) tellOfStranger();
      if (recoverTimer) { clearTimeout(recoverTimer); recoverTimer = null; }
      startHealthMonitor();
    }
    if (e.detail === "failed") {
      showBanner(t("status.connectionFailed"), peerLostTimer ? 0 : 6000);
      logHealth();
      explain("failed");
      recoverIn(5000);
      askWhomToLetIn();
    }
    if (e.detail === "disconnected") {
      // disconnected is transient — pc may recover on its own within a few
      // seconds. Don't tear down, just show a soft indicator.
      logHealth();
      explain("disconnected");
      showBanner(t(peerLostTimer ? "status.peerGone" : "status.reconnecting"));
      askWhomToLetIn();
    }
  });

  signaling.addEventListener("open", (e) => {
    const reconnected = e.detail?.reconnected;
    log("[signaling] open", reconnected ? "(after reconnect)" : "");
    if (peerEnded) return;
    // No join here: Signaling sends it on every open. A second one from here
    // means double "joined" → double offer → SDP glare.
  });
  signaling.addEventListener("reconnecting", () => {
    if (peerEnded) return;
    showBanner(t("status.reconnecting"));
  });
  signaling.addEventListener("replaced", () => {
    // Another tab / refresh from us claimed this seat. This tab is done, so
    // the banner stays: it is the only thing that explains the dead screen.
    log("[signaling] replaced by another tab of this device");
    sumUp("replaced");
    peerEnded = true;
    stopAllTimers();
    showBanner(t("status.replaced"));
    call.hangup();
  });

  signaling.addEventListener("joined", async (e) => {
    if (peerEnded) return;
    const { role, hasPeer } = e.detail;
    log("[signaling] joined as", role, "hasPeer=", !!hasPeer);
    hideBanner();
    call.role = role;
    const hadCall = !!call.pc?.remoteDescription;
    if (hasPeer) {
      document.getElementById("full-modal").hidden = true; // found over the public servers after all
      peerIsBack();
      expectConnection();
    }
    else if (hadCall) waitForPeer();
    try {
      await call.start({ role }); // no-op if pc already exists
      if (role === "host" && hasPeer) {
        // "peer-joined" fires only for whoever was in the room first, so this
        // side sends the offer itself. After a reconnect our network has often
        // changed (Wi-Fi to mobile) before the pc notices that its path is dead.
        log("[call] host with peer present, sending offer, restart =", hadCall);
        try { await call.createOffer({ iceRestart: hadCall }); }
        catch (err) { error("[call] join offer failed:", err); }
      } else if (!hasPeer && !hadCall) {
        showBanner(t("status.waiting"), 0, {
          label: t("status.shareLink"),
          iconName: "shareLink",
          onClick: () => shareLink(roomLink()),
        });
      }
    } catch (err) {
      handleMediaError(err);
    }
  });

  // The peer lost the server, not necessarily us: video goes directly between
  // the two. Give them time to come back, and never end a call that works.
  const PEER_RETURN_MS = 45_000;
  const PEER_CHECK_MS = 5000;
  let peerLostTimer = null;
  function waitForPeer() {
    if (peerEnded || peerLostTimer) return;
    log("[call] peer lost the signaling server, pc is", call.pc?.connectionState);
    if (call.pc?.connectionState !== "connected") showBanner(t("status.peerGone"));
    // Counted in checks, not by the clock: iOS stops timers in a frozen tab, and
    // the first check after it wakes up must not end the call.
    let missed = 0;
    peerLostTimer = setInterval(() => {
      if (shownAlarm === "letIn") { missed = 0; return; } // the question is not answered yet
      missed = call.pc?.connectionState === "connected" ? 0 : missed + 1;
      if (missed * PEER_CHECK_MS >= PEER_RETURN_MS) endByPeer("no return in time");
    }, PEER_CHECK_MS);
  }
  function peerIsBack() {
    if (!peerLostTimer) return;
    clearInterval(peerLostTimer);
    peerLostTimer = null;
    log("[call] peer is back");
  }

  // The peer ended the call. Two signals can deliver this — the data-channel
  // "bye" (P2P, reliable even when the peer's signaling socket dies abruptly)
  // and the server "peer-left". Whichever arrives first ends the call; the
  // peerEnded guard makes the second a no-op. This is what stops the host from
  // trying to reconnect when the peer intentionally hung up on a flaky network.
  function endByPeer(via) {
    if (peerEnded) return;
    log("[call] peer ended the call (via " + via + ")");
    sumUp("ended by the peer");
    peerEnded = true;
    stopAllTimers();
    signaling.bye();
    call.hangup();
    showEndedModal("peerLeft");
  }
  signaling.addEventListener("peer-left", (e) => {
    // Our server can say it falsely. Whoever really hangs up says it over the call.
    const isDoubtful = e.detail.byServer && call.pc?.connectionState === "connected";
    if (e.detail.bye && !isDoubtful) endByPeer("peer-left");
    else waitForPeer();
  });
  call.addEventListener("peer-bye", () => endByPeer("data-channel bye"));
  signaling.addEventListener("room-full", () => {
    warn("[signaling] room-full received");
    document.getElementById("full-modal").hidden = false;
  });

  // Wrap async handlers — these return Promises and bare event listeners
  // don't catch rejections. A setRemoteDescription failure during an ICE
  // restart was previously silent; now it surfaces in the log buffer AND
  // shows the user something went wrong.
  signaling.addEventListener("offer", (e) => {
    call.handleOffer(e.detail.sdp).catch((err) => {
      error("[signaling] handleOffer failed:", err);
      showBanner(t("status.connectionFailed"), 6000);
    });
  });
  signaling.addEventListener("answer", (e) => {
    call.handleAnswer(e.detail.sdp).catch((err) => {
      error("[signaling] handleAnswer failed:", err);
      showBanner(t("status.connectionFailed"), 6000);
    });
  });
  signaling.addEventListener("ice", (e) => {
    call.handleIce(e.detail.candidate).catch((err) => {
      // ICE add-candidate failures are usually benign (duplicate / stale).
      // Log them but don't pester the user.
      warn("[signaling] handleIce failed:", err);
    });
  });

  // Guest asked the host to ICE-restart (its inbound video stalled, which the
  // host can't detect). Only the host sends offers, so it does the restart.
  signaling.addEventListener("renegotiate", async () => {
    if (peerEnded || call.role !== "host" || !call.pc) return;
    log("[signaling] renegotiate requested by peer — ICE restart");
    try { await call.createOffer({ iceRestart: true }); }
    catch (err) { warn("[signaling] renegotiate ICE restart failed", err); }
  });

  signaling.addEventListener("peer-joined", async () => {
    if (peerEnded) return;
    peerIsBack();
    expectConnection();
    hideBanner();
    if (call.role !== "host") return;
    try {
      // A returning peer is often on another network, the old path is dead.
      await call.createOffer({ iceRestart: !!call.pc.remoteDescription });
      // No explicit sendPeerState here — the DataChannel isn't open yet at
      // this point. The "chat-open" listener below fires it as soon as the
      // channel transitions to "open", which covers both first-join and
      // mid-call reconnect.
    } catch (err) {
      error("offer creation failed", err);
    }
  });

  // --- Is it the right person, and nobody in between (check.js) ---
  const alarmModal = document.getElementById("alarm-modal");
  const btnAdmit = document.getElementById("alarm-admit");
  const btnStay = document.getElementById("alarm-stay");
  const btnEnd = document.getElementById("alarm-end");
  const ALARMS = ["stranger", "letIn", "limit", "middle"]; // the last is the worst: nothing may cover it
  let shownAlarm = null;
  function showAlarm(kind) {
    if (ALARMS.indexOf(kind) < ALARMS.indexOf(shownAlarm)) return;
    shownAlarm = kind;
    setText("alarm-title", `alarm.${kind}Title`);
    setText("alarm-body", `alarm.${kind}`);
    setText("alarm-stay", kind === "letIn" ? "alarm.keepOut" : "alarm.stay");
    const isDanger = kind === "limit" || kind === "middle";
    alarmModal.classList.toggle("alarm", isDanger);
    btnEnd.className = isDanger ? "danger" : "secondary";
    btnStay.className = kind === "stranger" ? "" : "secondary";
    btnAdmit.hidden = kind !== "letIn";
    btnEnd.hidden = kind === "letIn";
    alarmModal.hidden = false;
  }
  function closeAlarm() { shownAlarm = null; alarmModal.hidden = true; }

  // The browser notices only seconds later that the other person is gone, and
  // the stranger can be the same person from another device.
  const STRANGER_CALM_MS = 10_000;
  let strangerUntold = false;
  let strangerTimer = null;
  function tellOfStranger() {
    clearTimeout(strangerTimer);
    strangerTimer = setTimeout(() => {
      if (!strangerUntold || peerEnded || call.pc?.connectionState !== "connected") return;
      strangerUntold = false;
      showAlarm("stranger");
    }, STRANGER_CALM_MS);
  }
  // Whoever closes the browser and opens the link in the app on the home screen
  // comes from another storage, so as another device. Not at once: a connection
  // that has only blinked is back in a few seconds.
  const LET_IN_CHECK_MS = 3000;
  let letInTimer = null;
  function askWhomToLetIn() {
    if (peerEnded || !wasConnected) return;
    letInTimer ??= setInterval(() => {
      signaling.askWhoIsThere();
      if (signaling.knocking) showAlarm("letIn");
      else if (shownAlarm === "letIn") closeAlarm(); // gone again
    }, LET_IN_CHECK_MS);
  }
  function stopAsking() {
    clearInterval(letInTimer);
    letInTimer = null;
    if (shownAlarm === "letIn") closeAlarm();
  }
  btnAdmit.addEventListener("click", () => {
    closeAlarm();
    strangerUntold = false;
    log("[ui] tap: let in");
    showBanner(t("link.connecting"));
    signaling.letIn();
  });
  btnStay.addEventListener("click", () => {
    if (shownAlarm === "letIn") { signaling.turnAway(); strangerUntold = false; log("[ui] tap: do not let in"); }
    closeAlarm();
  });
  btnEnd.addEventListener("click", () => { closeAlarm(); btnHangup.click(); });
  signaling.addEventListener("stranger", () => {
    warn("[check] another device with the link tried to get into the call, not let in");
    strangerUntold = true;
    tellOfStranger();
  });

  let code = null;
  let codeIsMissing = false;
  const btnCode = document.getElementById("btn-code");
  function paintCode() {
    btnCode.hidden = !code && !codeIsMissing;
    document.getElementById("call-code").textContent = code ? codeInWords(code, getLang()) : t("code.none");
  }
  btnCode.addEventListener("click", () => showBanner(t(code ? "code.hint" : "code.missing"), 15_000));
  // Whoever has got into the call instead of the right person can simply not
  // answer the check. Not an alarm: in a call by links an old version does not
  // answer either.
  const CODE_PATIENCE_MS = 15_000;
  let codeTimer = null;
  function expectCode() {
    codeTimer ??= setTimeout(() => {
      codeTimer = null;
      if (code || peerEnded) return;
      warn("[check] no code in 15 s");
      codeIsMissing = true;
      paintCode();
      showBanner(t("code.missing"), 15_000);
    }, CODE_PATIENCE_MS);
  }
  let notedDevice = null;
  function noteDevice(id) {
    if (!id || id === notedDevice) return;
    notedDevice = id;
    const isKnown = meetDevice(id);
    log(`[check] the device of the other person is ${isKnown ? "known" : "new"}`);
    if (!isKnown) showBanner(t("code.newDevice"), 15_000);
  }
  paintCode();
  window.addEventListener("langchange", paintCode);
  call.addEventListener("check", ({ detail }) => {
    if (detail.code || detail.restarted) {
      code = detail.code ?? null;
      codeIsMissing = false;
      paintCode();
      if (!code) expectCode();
      else { clearTimeout(codeTimer); codeTimer = null; }
    } else if (detail.deviceId) {
      if (signaling.callDevice && signaling.callDevice !== detail.deviceId) detail.broken = "not the device that set up the call";
      else noteDevice(detail.deviceId); // in a call by links it is known only now
    }
    if (detail.failed) warn("[check] not finished:", detail.failed);
    if (detail.broken) {
      warn("[check] somebody may be in the middle:", detail.broken);
      showAlarm(detail.tooMany ? "limit" : "middle");
    }
  });

  const chat = new Chat({
    log: document.getElementById("chat-log"),
    form: document.getElementById("chat-form"),
    input: document.getElementById("chat-input"),
    toggleButton: btnChat,
    closeButton: document.getElementById("btn-chat-close"),
    panel: chatPanel,
  });
  chat.onSend = (text) => call.sendChat(text);

  // Peer message + unread badge.
  call.addEventListener("peer-message", (e) => {
    chat.append({ text: e.detail.text, mine: false });
    if (!chatPanel.classList.contains("open")) {
      chatBadge.hidden = false;
    }
  });
  function clearChatBadge() { chatBadge.hidden = true; }
  // Whenever the chat opens (via either toggle or close button), drop the badge.
  btnChat.addEventListener("click", () => {
    // Chat's own listener runs first and toggles .open. We check the result.
    if (chatPanel.classList.contains("open")) clearChatBadge();
  });

  // Peer mic/cam state indicators on the remote video.
  const peerMicBadge = document.getElementById("peer-mic-off");
  const peerCamBadge = document.getElementById("peer-cam-off");
  function updatePeerStatus({ mic, cam }) {
    peerMicBadge.hidden = mic !== false;
    peerCamBadge.hidden = cam !== false;
  }
  call.addEventListener("peer-state", (e) => updatePeerStatus(e.detail));
  call.addEventListener("chat-open", () => {
    call.sendPeerState({ mic: micOn, cam: camOn });
  });

  // Controls
  let micOn = true, camOn = true;
  // Flip-camera mode: when ON (default), the flip button toggles only
  // between the front camera and the main back camera; when OFF it cycles
  // through every available camera. Persisted across sessions.
  const FLIP_MAIN_KEY = "webvideochat.flipMainOnly";
  let flipMainOnly = localStorage.getItem(FLIP_MAIN_KEY) !== "0"; // default ON
  btnMute.addEventListener("click", () => {
    micOn = !micOn;
    call.setMicEnabled(micOn);
    btnMute.classList.toggle("active", !micOn);
    setBtnState(btnMute, micOn ? "mic" : "micOff", micOn ? "ctl.mute" : "ctl.unmute");
    call.sendPeerState({ mic: micOn, cam: camOn });
  });
  btnCam.addEventListener("click", () => {
    camOn = !camOn;
    call.setCameraEnabled(camOn);
    btnCam.classList.toggle("active", !camOn);
    setBtnState(btnCam, camOn ? "video" : "videoOff", camOn ? "ctl.camera" : "ctl.cameraOff");
    call.sendPeerState({ mic: micOn, cam: camOn });
  });

  // Flip-camera button: only useful when there's more than one real camera,
  // so it stays hidden otherwise. Refreshed on join and on devicechange.
  async function refreshCameraButton() {
    let multi = false;
    try {
      const cams = await listCameras();
      // Without the names: "AirPods of Ivan" says who is calling.
      log(`[ui] cameras: ${cams.length}, front=${!!frontCam(cams)} back=${!!mainBackCam(cams)}`);
      multi = cams.length >= 2;
    } catch { multi = false; }
    btnFlipCam.hidden = !multi;
    // The "flip only main back camera" setting is only meaningful with more
    // than one camera, so show its row on the same condition.
    const row = document.getElementById("flip-main-row");
    if (row) row.hidden = !multi;
  }
  if (navigator.mediaDevices?.addEventListener) {
    navigator.mediaDevices.addEventListener("devicechange", refreshCameraButton);
    navigator.mediaDevices.addEventListener("devicechange", () => call.checkMicrophone());
  }
  call.addEventListener("mic-lost", (e) => {
    showBanner(t("status.micSwitchFailed") + (e.detail?.message || e.detail), 5000);
  });
  btnFlipCam.addEventListener("click", async () => {
    btnFlipCam.disabled = true;
    try {
      const cams = await listCameras();
      if (cams.length < 2) { btnFlipCam.hidden = true; return; }
      const settings = call.cameraTrack?.getSettings?.() || {};
      const activeId = settings.deviceId;
      const front = frontCam(cams);
      const mainBack = mainBackCam(cams);
      let next;
      if (flipMainOnly && front && mainBack && front.deviceId !== mainBack.deviceId) {
        // Toggle strictly front ↔ main-back.
        const activeLabel = cams.find((c) => c.deviceId === activeId)?.label || "";
        const isFront = settings.facingMode === "user"
          || activeId === front.deviceId
          || /front/i.test(activeLabel);
        next = isFront ? mainBack : front;
      } else {
        // Cycle through every available camera.
        const idx = cams.findIndex((c) => c.deviceId === activeId);
        next = cams[(idx + 1) % cams.length];
      }
      log("[ui] flip camera →", next === front ? "front" : next === mainBack ? "main back" : "another", flipMainOnly ? "(main-only)" : "(cycle)");
      await call.setVideoDevice(next.deviceId);
      attachLocalStream(call.localStream);
      // Flip also turns the camera on if it was off.
      camOn = true;
      call.setCameraEnabled(true);
      btnCam.classList.remove("active");
      setBtnState(btnCam, "video", "ctl.camera");
      call.sendPeerState({ mic: micOn, cam: camOn });
      if (!settingsModal.hidden) selectCamera.value = next.deviceId;
    } catch (err) {
      warn("[ui] flip camera failed", err);
      showBanner(t("status.cameraSwitchFailed") + (err.message || err), 4000);
    } finally {
      btnFlipCam.disabled = false;
    }
  });
  btnHangup.addEventListener("click", () => {
    sumUp("ended here");
    peerEnded = true;
    stopAllTimers();
    const byeSent = call.sendBye(); // P2P bye over the data channel
    signaling.bye();                // signaling bye (server relays peer-left)
    showEndedModal("hangup");       // UI feels instant
    // Defer tearing down the pc briefly so the data-channel "bye" flushes
    // before we close it (close() doesn't guarantee buffered data is sent).
    setTimeout(() => call.hangup(), byeSent ? 250 : 0);
  });

  // Fit toggle: contain (letterbox) ↔ cover (fill, crops).
  let filled = false;
  btnFit.addEventListener("click", () => {
    filled = !filled;
    stage.classList.toggle("fill", filled);
    btnFit.classList.toggle("active", filled);
    setBtnState(btnFit, filled ? "fitContain" : "fitFill", filled ? "ctl.fit" : "ctl.fill");
  });

  // Fullscreen toggle.
  function isFs() {
    if (callRoot.classList.contains("css-fullscreen")) return true;
    if (hasFullscreenApi) {
      return document.fullscreenElement === callRoot
          || document.webkitFullscreenElement === callRoot;
    }
    return false;
  }
  // One-time hint that PiP/background need Safari (not available in standalone).
  function maybeShowPwaHint() {
    const KEY = "webvideochat.pwaHintSeen";
    try {
      if (localStorage.getItem(KEY) === "1") return;
      localStorage.setItem(KEY, "1");
    } catch {}
    showBanner(t("status.pwaSafariHint"), 8000);
  }
  function syncFsButton() {
    const on = isFs();
    btnFullscreen.classList.toggle("active", on);
    setBtnState(btnFullscreen, on ? "fullscreenExit" : "fullscreen",
                on ? "ctl.fullscreenExit" : "ctl.fullscreen");
  }
  // NOTE: deliberately NOT async. iOS drops the user-activation needed for
  // webkitEnterFullscreen()/requestPictureInPicture() if it's invoked after an
  // await, even when the call itself is synchronous. Keep the whole handler
  // synchronous so the gesture survives.
  btnFullscreen.addEventListener("click", () => {
    log("[fs] click: standalone=" + isStandalone + " fsApi=" + hasFullscreenApi
      + " iosFs=" + hasIosVideoFs
      + " remote{ready=" + remoteVideo.readyState + ",paused=" + remoteVideo.paused
      + ",muted=" + remoteVideo.muted + ",mode=" + remoteVideo.webkitPresentationMode + "}");
    try {
      if (isStandalone) {
        callRoot.classList.toggle("css-fullscreen");
        syncFsButton();
        maybeShowPwaHint();
        log("[fs] → css-fullscreen=" + callRoot.classList.contains("css-fullscreen"));
        return;
      }
      if (hasFullscreenApi) {
        if (isFs()) {
          log("[fs] → exit element fullscreen");
          if (document.exitFullscreen) document.exitFullscreen();
          else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
        } else {
          log("[fs] → request element fullscreen");
          if (callRoot.requestFullscreen) callRoot.requestFullscreen();
          else if (callRoot.webkitRequestFullscreen) callRoot.webkitRequestFullscreen();
        }
        return;
      }
      // iPhone Safari: native video fullscreen (the path that also exposes
      // PiP). Called synchronously so the user-gesture isn't lost.
      if (hasIosVideoFs) {
        log("[fs] → webkitEnterFullscreen()");
        remoteVideo.webkitEnterFullscreen();
        log("[fs] webkitEnterFullscreen() returned, mode=" + remoteVideo.webkitPresentationMode);
        return;
      }
      log("[fs] no fullscreen method available");
    } catch (err) {
      warn("[fs] fullscreen toggle failed", err);
    }
  });
  document.addEventListener("fullscreenchange", syncFsButton);
  document.addEventListener("webkitfullscreenchange", syncFsButton);

  // iPhone Safari: cache+restore remote srcObject across video fullscreen.
  //
  // Verified working: Done-button exit on both iOS 16 and iOS 26.
  // Known limitation: swipe-down exit does NOT restore the video — the
  // user has to refresh or reopen the call. Attempts to fix this via
  // webkitpresentationmodechanged + a watchdog poll (v0.2.6, v0.2.7)
  // broke the working case worse than the bug they tried to fix, so we
  // reverted to this minimal restore and documented swipe-exit as a
  // hard known limitation rather than a half-broken auto-recovery.
  // Tracks whether Safari was backgrounded during the current PiP session.
  // Only then does the inline remote video actually freeze and need the
  // heavy re-attach; a pure foreground open/close of PiP leaves it fine, and
  // re-attaching there black-screens it. Set on hide, cleared on entering PiP.
  let backgroundedDuringPip = false;
  if (hasIosVideoFs) {
    remoteVideo.addEventListener("webkitbeginfullscreen", () => {
      log("[fs] webkitbeginfullscreen, mode=" + remoteVideo.webkitPresentationMode);
    });
    remoteVideo.addEventListener("webkitendfullscreen", () => {
      log("[fs] webkitendfullscreen, mode=" + remoteVideo.webkitPresentationMode);
      // Fires on fullscreen exit. When exiting INTO PiP, leave the stream
      // alone. When returning inline (Done button), iOS drops the inline
      // video and it needs the full re-attach.
      if (remoteVideo.webkitPresentationMode === "picture-in-picture") return;
      ensureRemotePlaying();
    });
    // PiP open/close fires this (not a fullscreen event). On close (→ inline):
    // heavy re-attach only if we were backgrounded during PiP (frozen frame);
    // otherwise a gentle play() — re-attaching a healthy foreground video
    // black-screens it.
    remoteVideo.addEventListener("webkitpresentationmodechanged", () => {
      const mode = remoteVideo.webkitPresentationMode;
      log("[ui] presentation mode →", mode, "bgDuringPip=", backgroundedDuringPip);
      if (mode === "picture-in-picture") {
        backgroundedDuringPip = false;
        // Route audio to the <audio> element NOW (while we still have a
        // gesture/foreground). iOS does NOT fire visibilitychange→hidden while
        // PiP is up, so we can't wait for "background" — if we did, audio on
        // the suspended video element would die when PiP is closed in the
        // background. The (muted) video keeps showing in the PiP window.
        setBackgroundAudio(true);
      } else if (mode === "inline") {
        onPipClosed();
      }
    });
  }
  // Standard PiP API (iPad / desktop / newer iOS).
  remoteVideo.addEventListener("enterpictureinpicture", () => {
    log("[pip] enterpictureinpicture (std), muted=" + remoteVideo.muted
      + " paused=" + remoteVideo.paused + " ready=" + remoteVideo.readyState);
    setBackgroundAudio(true);
  });
  remoteVideo.addEventListener("leavepictureinpicture", () => {
    log("[pip] leavepictureinpicture (std), bgDuringPip=" + backgroundedDuringPip);
    onPipClosed();
  });
  // Returning inline from PiP. If still backgrounded, just keep the audio
  // alive via the <audio> element and let the foreground-resume handler
  // restore the (currently invisible) video. If foreground, restore the
  // video now and route audio back through the video element.
  function onPipClosed() {
    if (document.hidden) {
      setBackgroundAudio(true);
    } else {
      if (backgroundedDuringPip) ensureRemotePlaying();
      else remoteVideo.play?.().catch(() => {});
      setBackgroundAudio(false);
    }
    backgroundedDuringPip = false;
  }

  // Tap on stage toggles "immersive" (hides controls + banner). Exclude
  // interactive overlays so their own clicks aren't hijacked.
  stage.addEventListener("click", (e) => {
    if (e.target.closest("#chat, .modal-backdrop, video.local, #banner, #peer-status, #stats-overlay")) return;
    callRoot.classList.toggle("immersive");
  });

  // Tap the self-preview to move it between the four corners (persisted).
  const CORNER_KEY = "webvideochat.selfieCorner";
  const CORNERS = ["corner-tr", "corner-br", "corner-bl", "corner-tl"];
  let cornerIdx = CORNERS.indexOf(localStorage.getItem(CORNER_KEY));
  if (cornerIdx < 0) cornerIdx = 0; // default top-right
  function applyCorner() {
    localVideo.classList.remove(...CORNERS);
    localVideo.classList.add(CORNERS[cornerIdx]);
  }
  applyCorner();
  localVideo.addEventListener("click", (e) => {
    e.stopPropagation(); // don't toggle immersive
    cornerIdx = (cornerIdx + 1) % CORNERS.length;
    localStorage.setItem(CORNER_KEY, CORNERS[cornerIdx]);
    applyCorner();
  });

  // Tab background: try to enter PiP on remote so the user keeps seeing the
  // call when they minimise the browser. iOS Safari may decline without a
  // recent user gesture — that's fine, the call audio continues regardless.
  function inPiP() {
    return remoteVideo.webkitPresentationMode === "picture-in-picture"
        || document.pictureInPictureElement === remoteVideo;
  }
  // Background audio routing. The remote video element holds the full A/V
  // stream UN-muted (required for fullscreen/PiP). But a backgrounded video
  // element is suspended and its audio dies — so when we go to the background
  // without PiP (PiP carries its own audio), move the sound to the dedicated
  // <audio> element, which iOS keeps playing in the background, and mute the
  // (suspended) video element to avoid double audio. Reverse on foreground so
  // the video element is the sole, un-muted source again (fullscreen-eligible).
  function setBackgroundAudio(on) {
    if (on) {
      const audioTracks = call.remoteStream?.getAudioTracks?.() || [];
      if (!audioTracks.length) return;
      const cur = remoteAudio.srcObject;
      if (!cur || cur.getAudioTracks?.()[0] !== audioTracks[0]) {
        remoteAudio.srcObject = new MediaStream(audioTracks);
      }
      remoteVideo.muted = true;
      remoteAudio.play?.().catch((err) => warn("[audio] no sound in the background:", err));
    } else {
      remoteAudio.pause?.();
      try { remoteAudio.srcObject = null; } catch {}
      remoteVideo.muted = false;
    }
  }

  document.addEventListener("visibilitychange", async () => {
    if (peerEnded) return;
    log("[ui] visibility →", document.visibilityState);
    if (document.visibilityState === "hidden") {
      // Only mark a "backgrounded during PiP" if we're actually in PiP now —
      // that's the only case where the inline video freezes and needs the
      // heavy re-attach on PiP close.
      if (remoteVideo.webkitPresentationMode === "picture-in-picture"
          || document.pictureInPictureElement === remoteVideo) {
        backgroundedDuringPip = true;
      }
      // Backgrounding suspends the video element and kills its audio — route
      // audio to the <audio> element. (Best-effort if we weren't already in
      // PiP: starting playback in the background may be blocked by iOS, but
      // when this fires from a PiP session the element is already playing.)
      setBackgroundAudio(true);
      flushLogs(); // persist the transition before the tab may freeze
      // NOTE: we deliberately do NOT auto-enter PiP here. On iOS 26 the
      // standard requestPictureInPicture finally succeeds in the background,
      // but it auto-starts a PiP the user didn't ask for, often renders black,
      // and fights the manual fullscreen→PiP button. PiP is user-initiated
      // via the fullscreen button instead.
    } else {
      signaling.wake();
      // Foreground: video element is the sole, un-muted audio source again.
      setBackgroundAudio(false);
      // The remote video is left paused after a background suspend / PiP
      // close (closing PiP fires no fullscreen event, so the usual restore
      // never runs). Nudge it back to playing on resume.
      ensureRemotePlaying();
      // iOS standalone PWA: backgrounding (or pulling the notification shade)
      // freezes the page and ENDS the camera/mic tracks. Re-acquire them on
      // resume so the call doesn't come back with a frozen black self-view
      // and dead audio.
      await recoverMediaOnResume();
    }
  });

  // Resume the remote video after returning to the foreground. Try a plain
  // play() first (no flicker); if it's still paused shortly after, force a
  // re-attach with the same null→reset→play dance used on fullscreen exit
  // (iOS sometimes leaves the element wedged after a background suspend).
  let _remoteRestoreInProgress = false;
  function ensureRemotePlaying() {
    if (_remoteRestoreInProgress) return;
    const stream = remoteVideo.srcObject || call.remoteStream;
    if (!stream || !(stream.getVideoTracks && stream.getVideoTracks().length)) {
      return;
    }
    // The element often reports paused=false yet renders a frozen frame after
    // a PiP close / background, so we can't gate on `paused` — force the
    // null→reset→play re-attach. Guarded so overlapping triggers (PiP-exit +
    // visibility) don't race on srcObject.
    _remoteRestoreInProgress = true;
    remoteVideo.srcObject = null;
    setTimeout(() => {
      remoteVideo.srcObject = stream;
      remoteVideo.muted = false;
      let attempts = 0;
      const tryPlay = () => {
        remoteVideo.play()
          .then(() => { _remoteRestoreInProgress = false; })
          .catch((err) => {
            if (attempts++ < 5) setTimeout(tryPlay, 200);
            else { warn("[ui] remote video play failed", err); _remoteRestoreInProgress = false; }
          });
      };
      tryPlay();
    }, 80);
  }

  // Re-acquire media after a background suspend, re-applying the user's
  // mute/camera state and nudging the connection back if it dropped. iOS may
  // require a fresh user gesture for getUserMedia — if so, surface a
  // tap-to-resume banner instead of silently failing.
  async function recoverMediaOnResume(viaGesture = false) {
    try {
      const recovered = await call.recoverMedia();
      if (!recovered) return;
      log("[call] media recovered after resume");
      attachLocalStream(call.localStream);
      call.setMicEnabled(micOn);
      call.setCameraEnabled(camOn);
      call.sendPeerState({ mic: micOn, cam: camOn });
      hideBanner();
      if (call.role === "host" && call.pc && call.pc.connectionState !== "connected") {
        log("[call] post-resume ICE restart");
        try { await call.createOffer({ iceRestart: true }); }
        catch (err) { warn("[call] post-resume offer failed", err); }
      }
    } catch (err) {
      warn("[call] media recovery failed", err);
      if (!viaGesture) {
        showBanner(t("status.tapToResume"), 0, {
          label: t("status.resume"),
          iconName: "video",
          onClick: () => recoverMediaOnResume(true),
        });
      }
    }
  }

  let sharing = false;
  function resetShareButton() {
    sharing = false;
    btnShare.classList.remove("active");
    setBtnState(btnShare, "monitor", "ctl.share");
  }
  // Fired when the user clicks the browser's own "Stop sharing" overlay
  // (not our button). Without this listener, our button stays "pressed"
  // until the user clicks it again.
  call.addEventListener("screen-share-ended", () => {
    log("[call] native stop sharing");
    resetShareButton();
  });
  btnShare.addEventListener("click", async () => {
    try {
      if (!sharing) {
        const started = await call.startScreenShare();
        if (started) sharing = true;
      } else {
        await call.stopScreenShare();
        sharing = false;
      }
      btnShare.classList.toggle("active", sharing);
      setBtnState(btnShare, sharing ? "monitorOff" : "monitor",
                  sharing ? "ctl.shareStop" : "ctl.share");
    } catch (err) {
      if (err?.name === "NotAllowedError") return; // user dismissed picker
      const msg = err?.message || String(err);
      // If the browser straight-up doesn't support screen share, drop the
      // button silently — no point keeping a control that always errors.
      if (err?.name === "NotSupportedError" || /not.*supported/i.test(msg)
          || /not.*function/i.test(msg)) {
        markShareBroken();
        return;
      }
      showBanner(t("status.shareFailed") + msg, 5000);
    }
  });

  const settingsModal = document.getElementById("settings-modal");
  const selectCamera  = document.getElementById("select-camera");
  const selectMic     = document.getElementById("select-mic");
  const selectQuality = document.getElementById("select-quality");
  const btnSettings   = document.getElementById("btn-settings");
  const btnSettingsClose = document.getElementById("settings-close");

  // Show the current room name in Settings.
  const roomNameEl = document.getElementById("settings-room-name");
  if (roomNameEl) roomNameEl.textContent = roomName;

  // Video quality preset, persisted across sessions. Falls back to "auto"
  // if the saved value isn't one of the current presets.
  const QUALITY_KEY = "webvideochat.quality";
  const VALID_QUALITY = new Set(["auto", "fullhd", "medium", "low"]);
  let savedQuality = localStorage.getItem(QUALITY_KEY);
  if (!VALID_QUALITY.has(savedQuality)) savedQuality = "auto";
  selectQuality.value = savedQuality;
  call._qualityPreset = savedQuality;
  selectQuality.addEventListener("change", async () => {
    const preset = selectQuality.value;
    localStorage.setItem(QUALITY_KEY, preset);
    log("[ui] quality →", preset);
    try { await call.setQuality(preset); }
    catch (err) { warn("setQuality failed", err); }
  });

  // Flip-only-main-back toggle (persisted). Row visibility is driven by
  // refreshCameraButton (only shown when >1 camera).
  const toggleFlipMain = document.getElementById("toggle-flip-main");
  toggleFlipMain.checked = flipMainOnly;
  toggleFlipMain.addEventListener("change", () => {
    flipMainOnly = toggleFlipMain.checked;
    localStorage.setItem(FLIP_MAIN_KEY, flipMainOnly ? "1" : "0");
    log("[ui] flipMainOnly →", flipMainOnly);
  });

  // Connection-stats overlay (opt-in, persisted).
  const STATS_KEY = "webvideochat.stats";
  const statsOverlay = document.getElementById("stats-overlay");
  const toggleStats = document.getElementById("toggle-stats");
  toggleStats.checked = localStorage.getItem(STATS_KEY) === "1";
  let statsTimer = null;
  async function tickStats() {
    if (!call.pc || typeof call.pc.getStats !== "function") return;
    let stats, inboundVideo;
    try { stats = await call.pc.getStats(); } catch { return; }
    if (!call.pc) return; // hung up meanwhile
    stats.forEach((r) => { if (r.type === "inbound-rtp" && r.kind === "video") inboundVideo = r; });
    const candidatePair = selectedPair(stats).pair;
    const rtt = candidatePair?.currentRoundTripTime != null
      ? Math.round(candidatePair.currentRoundTripTime * 1000) + " ms"
      : "—";
    const lost = inboundVideo?.packetsLost ?? "—";
    const recv = inboundVideo?.packetsReceived ?? "—";
    // Bitrate: derive from bytesReceived delta if possible.
    const now = performance.now();
    let kbps = "—";
    if (inboundVideo && tickStats._prev) {
      const dt = (now - tickStats._prev.t) / 1000;
      const db = (inboundVideo.bytesReceived - tickStats._prev.bytes) * 8;
      if (dt > 0) kbps = Math.round(db / dt / 1000) + " kbps";
    }
    if (inboundVideo) tickStats._prev = { t: now, bytes: inboundVideo.bytesReceived };

    const w = inboundVideo?.frameWidth ?? "—";
    const h = inboundVideo?.frameHeight ?? "—";
    const fps = inboundVideo?.framesPerSecond ?? "—";
    const lists = connectionLines({ ...connectionsNow(), route: routeOf(stats) }, t);
    statsOverlay.textContent =
      Object.entries(lists).filter(([, lines]) => lines.length)
        .map(([name, lines]) => `${t(`stats.${name}`)}\n${lines.join("\n")}\n\n`).join("") +
      `RTT: ${rtt}\n` +
      `Bitrate: ${kbps}\n` +
      `Resolution: ${w}×${h} @ ${fps}\n` +
      `Packets: ${recv} (lost ${lost})\n` +
      `State: ${call.pc.connectionState}`;
  }
  function applyStatsVisible(on) {
    statsOverlay.hidden = !on;
    if (on) {
      tickStats();
      statsTimer = setInterval(tickStats, 1000);
    } else if (statsTimer) {
      clearInterval(statsTimer);
      statsTimer = null;
      tickStats._prev = null;
    }
  }
  applyStatsVisible(toggleStats.checked);
  toggleStats.addEventListener("change", () => {
    localStorage.setItem(STATS_KEY, toggleStats.checked ? "1" : "0");
    applyStatsVisible(toggleStats.checked);
  });

  document.getElementById("btn-download-logs").addEventListener("click", () => {
    downloadLogs(`webvideochat-${new Date().toISOString().slice(0,19)}.log`);
  });
  document.getElementById("btn-clear-logs").addEventListener("click", () => {
    clearLogs();
    showBanner(t("status.logsCleared"), 2000);
  });

  async function populateDevices() {
    const devices = await navigator.mediaDevices.enumerateDevices();
    selectCamera.innerHTML = "";
    selectMic.innerHTML = "";
    const cameras = devices
      .filter((d) => d.kind === "videoinput")
      .filter((d) => !VIRTUAL_CAM_RE.test(d.label));
    cameras.forEach((d, i) => {
      const opt = document.createElement("option");
      opt.value = d.deviceId;
      opt.textContent = d.label || `${t("settings.camera")} ${i + 1}`;
      selectCamera.appendChild(opt);
    });
    for (const d of devices) {
      if (d.kind === "audioinput") {
        const opt = document.createElement("option");
        opt.value = d.deviceId;
        opt.textContent = d.label || `${t("settings.mic")} ${selectMic.length + 1}`;
        selectMic.appendChild(opt);
      }
    }
    // Reflect the *currently active* devices in the dropdowns. Without this
    // the freshly-rebuilt <select> always defaulted to its first option, so
    // reopening Settings after a camera switch showed the original camera
    // even though a different one was live.
    const activeVid = call.cameraTrack?.getSettings?.().deviceId;
    if (activeVid) selectCamera.value = activeVid;
    const activeAud = call.localStream?.getAudioTracks?.()[0]?.getSettings?.().deviceId;
    if (activeAud) selectMic.value = activeAud;
  }

  btnSettings.addEventListener("click", async () => {
    await populateDevices();
    settingsModal.hidden = false;
  });
  btnSettingsClose.addEventListener("click", () => { settingsModal.hidden = true; });
  settingsModal.addEventListener("click", (e) => { if (e.target === settingsModal) settingsModal.hidden = true; });

  selectCamera.addEventListener("change", async () => {
    try { await call.setVideoDevice(selectCamera.value); attachLocalStream(call.localStream); }
    catch (err) { showBanner(t("status.cameraSwitchFailed") + (err.message || err), 5000); }
  });
  selectMic.addEventListener("change", async () => {
    try { await call.setAudioDevice(selectMic.value); }
    catch (err) { showBanner(t("status.micSwitchFailed") + (err.message || err), 5000); }
  });

  function handleMediaError(err) {
    warn("[ui] the call did not start:", err);
    if (err?.name === "NotAllowedError") {
      document.getElementById("perm-modal").hidden = false;
    } else if (err?.name === "NotFoundError") {
      showBanner(t("status.noMedia"), 5000);
    } else {
      showBanner(t("status.mediaError") + (err?.message || err), 5000);
    }
  }

  document.getElementById("perm-retry").addEventListener("click", () => {
    document.getElementById("perm-modal").hidden = true;
    location.reload();
  });
  document.getElementById("full-retry").addEventListener("click", () => location.reload());

  // Call-ended modal. Shown both when the local user hangs up and when
  // the peer leaves — gives the user a Rejoin button so they don't have
  // to copy/paste the link if the call dropped accidentally.
  const endedModal = document.getElementById("ended-modal");
  const endedBody = document.getElementById("ended-body");
  function showEndedModal(reason) {
    hideBanner();
    endedBody.setAttribute("data-i18n",
      reason === "hangup" ? "modal.ended.bodyHangup" : "modal.ended.bodyPeerLeft");
    endedBody.textContent = t(endedBody.getAttribute("data-i18n"));
    endedModal.hidden = false;
  }
  document.getElementById("ended-rejoin").addEventListener("click", () => {
    // Reload the page — the saved clientId in sessionStorage will let the
    // server replace our previous (now-closed) slot so we re-enter as the
    // same identity. Quality preset, language, and other localStorage
    // settings survive automatically.
    location.reload();
  });

  // On language change, applyDom() handles static [data-i18n] elements.
  // We additionally re-render any toggle-button labels that depend on
  // runtime state (micOn / sharing / fit / fullscreen).
  window.addEventListener("langchange", () => {
    setBtnState(btnMute,  micOn ? "mic" : "micOff",     micOn ? "ctl.mute" : "ctl.unmute");
    setBtnState(btnCam,   camOn ? "video" : "videoOff", camOn ? "ctl.camera" : "ctl.cameraOff");
    setBtnState(btnShare, sharing ? "monitorOff" : "monitor", sharing ? "ctl.shareStop" : "ctl.share");
    setBtnState(btnFit,   filled ? "fitContain" : "fitFill",  filled ? "ctl.fit" : "ctl.fill");
    syncFsButton();
  });

  // Which way to meet: everything at once, or without our server (to check
  // that the spare way works). Applies to the next call.
  const selectPath = document.getElementById("select-path");
  selectPath.value = localStorage.getItem(PATH_KEY) === "relay" ? "relay" : "auto";
  selectPath.addEventListener("change", () => localStorage.setItem(PATH_KEY, selectPath.value));

  // --- A call by links (invite.js) ---
  const linkModal = document.getElementById("link-modal");
  const btnLinkSend = document.getElementById("link-send");
  const linkReplyRow = document.getElementById("link-reply-row");
  const linkReplyInput = document.getElementById("link-reply");
  const linkText = document.getElementById("link-text");
  // With the key of the room, so that after this call both can meet as usual.
  const linkUrl = (kind, code) => `${location.origin}${roomUrl(roomName)}#${kind}=${code}`
    + (kind === "i" && secret ? `&k=${secret}` : "");
  let inviteId = null;

  function showLinkStep(textKey, buttonKey, url, waitsForReply) {
    linkText.textContent = t(textKey);
    btnLinkSend.textContent = t(buttonKey);
    btnLinkSend.onclick = () => shareLink(url);
    linkReplyRow.hidden = !waitsForReply;
    linkModal.hidden = false;
  }
  call.addEventListener("connection-state", (e) => {
    if (e.detail === "connected") linkModal.hidden = true;
    // Its window covers the banner about the failure. For the one who replied
    // "failed" is normal: it comes in 15 s, while the reply travels for
    // minutes, and the call still connects when the reply is opened.
    if (e.detail === "failed" && inviteId && !linkModal.hidden) {
      linkText.textContent = t("link.failed");
      btnLinkSend.hidden = true;
      linkReplyRow.hidden = true;
    }
  });
  call.addEventListener("signal", (e) => {
    if (["offer", "answer", "ice", "renegotiate"].includes(e.detail?.type)) {
      signaling.dispatchEvent(new CustomEvent(e.detail.type, { detail: e.detail }));
    }
  });

  async function startInvitation() {
    signaling.useLink((msg) => call.sendSignalOverCall(msg));
    const iceServers = turnForLink(call.iceServers);
    call.refreshIceServers(iceServers);
    call.role = "host";
    await call.start({ role: "host" });
    await call.createOffer();
    inviteId = crypto.randomUUID().slice(0, 8);
    const code = await pack({ id: inviteId, sdp: await call.completeDescription(), iceServers });
    log(`[link] invitation ${inviteId} ready, characters: ${code.length}, addresses: ${call.pc.iceGatheringState}`);
    showLinkStep("link.inviteText", "link.sendInvite", linkUrl("i", code), true);
  }

  async function acceptInvitation() {
    const { id, sdp, iceServers } = invitation;
    signaling.useLink((msg) => call.sendSignalOverCall(msg));
    call.refreshIceServers(iceServers);
    call.role = "guest";
    await call.handleOffer({ type: "offer", sdp });
    const code = await pack({ id, sdp: await call.completeDescription() });
    log(`[link] reply to ${String(id).slice(0, 8)} ready, characters: ${code.length}, addresses: ${call.pc.iceGatheringState}`);
    showLinkStep("link.replyText", "link.sendReply", linkUrl("a", code), false);
  }

  async function takeReply(text, { fromTab = false } = {}) {
    const code = findCode(text, "a");
    if (!code) return;
    if (!inviteId) { log("[link] a reply came, but this page has made no invitation: was it reloaded?"); return; }
    if (call.pc?.remoteDescription) return;
    try {
      const { id, sdp } = await unpack(code);
      if (id !== inviteId) {
        if (fromTab) return; // left over from an earlier call
        throw new Error("reply to another invitation");
      }
      await call.handleAnswer({ type: "answer", sdp });
      log("[link] reply accepted, invitation", id);
      expectConnection();
      linkText.textContent = t("link.connecting");
    } catch (err) {
      warn("[link] reply not accepted:", err);
      linkText.textContent = t("link.badReply");
    }
  }
  linkReplyInput.addEventListener("input", () => {
    const text = linkReplyInput.value;
    if (text.includes("/") && !findCode(text, "a")) linkText.textContent = t("link.badReply"); // another link
    else takeReply(text);
  });
  // The reply opens in a new tab, while the call lives in this one.
  const takeStoredReply = () => {
    const reply = localStorage.getItem(REPLY_KEY);
    if (reply && inviteId) { localStorage.removeItem(REPLY_KEY); takeReply(reply, { fromTab: true }); }
  };
  window.addEventListener("storage", takeStoredReply);
  document.addEventListener("visibilitychange", takeStoredReply);
  document.getElementById("link-cancel").addEventListener("click", () => btnHangup.click());

  const btnByLink = document.getElementById("btn-by-link");
  btnByLink.addEventListener("click", async () => {
    log("[ui] tap: call by link");
    tappedAt = Date.now();
    btnByLink.disabled = true;
    try {
      attachLocalStream(await call.acquireMedia());
      refreshCameraButton();
      joinOverlay.hidden = true;
      showBanner(t("link.preparing"));
      await startInvitation();
      hideBanner();
    } catch (err) {
      btnByLink.disabled = false;
      handleMediaError(err);
    }
  });

  // A link opened in this very tab only changes the address.
  window.addEventListener("hashchange", () => {
    if (findCode(location.hash, "a")) {
      takeReply(location.hash);
      if (secret) history.replaceState(null, "", roomUrl(roomName, secret));
    } else if ((findCode(location.hash, "i") || secretFrom(location.hash)) && !joinOverlay.hidden) location.reload();
  });

  btnByLink.disabled = false;

  // Tap-to-join flow — see commit history for the iOS-Safari rationale.
  const joinOverlay = document.getElementById("join-overlay");
  btnJoin.addEventListener("click", async () => {
    log("[ui] tap: join");
    if (secret) rememberRoom(roomName, secret);
    tappedAt = Date.now();
    btnJoin.disabled = true;
    try {
      // acquireMedia bakes the current quality preset's resolution into
      // getUserMedia. Calling it from inside this click handler preserves
      // the user-activation iOS Safari requires for the permission prompt
      // AND the subsequent <video>.play() of the local preview.
      const stream = await call.acquireMedia();
      attachLocalStream(stream);
      refreshCameraButton();
      joinOverlay.hidden = true;
      if (invitation) { await acceptInvitation(); return; }
      // The page may have been open for hours before this tap, and the server
      // may be asleep by now. It wakes up in half a minute; if it does not,
      // it is closed for us and the other paths have to do.
      const patientUntil = Date.now() + (credentialsAt === null ? 0 : 40_000);
      while (!peerEnded && credentialsOlderThan(30) && Date.now() < patientUntil) {
        showBanner(t("status.reconnecting"));
        await refreshCredentials(30);
        if (credentialsOlderThan(30)) await new Promise((r) => setTimeout(r, 2000));
      }
      if (peerEnded) return; // hung up meanwhile
      signaling.join(await room);
      signaling.connect();
    } catch (err) {
      btnJoin.disabled = false;
      handleMediaError(err);
    }
  });
  btnJoin.disabled = false; // only now a tap is heard
})();
