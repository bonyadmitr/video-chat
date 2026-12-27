import { log, warn } from "/video-chat/js/logger.js";
import { BASE } from "/video-chat/js/site.js";

/**
 * onNewVersion: a newer page has been saved and is ready to open.
 * onSaved: the page will open without the network.
 */
export async function keepInPhone({ onNewVersion = () => {}, onSaved = () => {} } = {}) {
  if (!("serviceWorker" in navigator)) return;
  // On a developer's computer the saved page would hide every edit.
  const wanted = location.protocol === "https:" || localStorage.getItem("webvideochat.offline") === "1";
  if (!wanted) return;
  const { serviceWorker } = navigator;
  const wasSaved = !!serviceWorker.controller;
  log("[offline] page opened from", wasSaved ? "the phone" : "the network");
  if (wasSaved) serviceWorker.addEventListener("controllerchange", onNewVersion, { once: true });
  try {
    const registration = await serviceWorker.register(`${BASE}sw.js`, { updateViaCache: "none" });
    registration.addEventListener("updatefound", () => {
      const worker = registration.installing;
      worker.addEventListener("statechange", () => log("[offline] new version:", worker.state));
    });
    await serviceWorker.ready;
    onSaved();
    // Asks the browser not to throw the page away when space runs out.
    await navigator.storage?.persist?.();
  } catch (err) {
    warn("[offline] not saved, or no update:", err);
  }
}

export const isInstalled = () => navigator.standalone === true || matchMedia("(display-mode: standalone)").matches;
