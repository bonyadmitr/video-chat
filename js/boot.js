// Inlined by the server into the <head> of every page. When a provider cuts
// the connection after the first kilobytes, this is the only script that
// arrives, so it must not depend on any other file.
(function () {
  // Missing before iOS 16.
  if (!AbortSignal.timeout) {
    AbortSignal.timeout = function (ms) {
      var controller = new AbortController();
      setTimeout(function () { controller.abort(); }, ms);
      return controller.signal;
    };
  }

  var STALL_MS = 15000;
  var failed = [];
  var reported = false;
  var ready = false;
  window.addEventListener("error", function (e) {
    var url = e.target && (e.target.src || e.target.href);
    if (url) { failed.push(url.replace(location.origin, "")); report("file failed to load"); }
  }, true);
  var timer = setTimeout(function () { report("page not ready after " + STALL_MS / 1000 + "s"); }, STALL_MS);
  window.__bootDone = function () {
    clearTimeout(timer);
    ready = true;
    var note = document.getElementById("boot-note");
    if (note) note.remove();
  };

  function report(reason) {
    if (reported || ready) return;
    reported = true;
    var loaded = performance.getEntriesByType("resource").map(function (r) {
      return r.name.replace(location.origin, "").split("?")[0] + "=" + (r.transferSize || 0) + "b/" + Math.round(r.duration) + "ms";
    });
    var line = new Date().toISOString() + " ERROR [boot] " + reason + " failed=" + JSON.stringify(failed)
      + " loaded=" + JSON.stringify(loaded) + " online=" + navigator.onLine;
    line = line.replace(/([#&][kia]=)[\w-]+/g, "$1…"); // the key to the room
    // logger.js sends this on the next page load that works: right now the
    // connection to the server is most likely the thing that is broken.
    try {
      var unsent = JSON.parse(localStorage.getItem("webvideochat.unsent") || "[]");
      unsent.push(line);
      localStorage.setItem("webvideochat.unsent", JSON.stringify(unsent.slice(-2000)));
    } catch (e) { /* storage blocked */ }
    showNote();
  }

  function showNote() {
    if (ready) return;
    if (!document.body) { document.addEventListener("DOMContentLoaded", showNote); return; }
    var ru = /^(ru|be|uk)/.test(navigator.language || "");
    var note = document.createElement("div");
    note.id = "boot-note";
    note.style.cssText = "position:fixed;z-index:9999;left:12px;right:12px;top:12px;padding:14px;border-radius:12px;"
      + "background:#7f1d1d;color:#fff;font:16px/1.4 -apple-system,system-ui,sans-serif;text-align:center";
    note.textContent = ru
      ? "Страница загрузилась не полностью. Похоже, сеть обрывает соединение. Обнови страницу или попробуй другую сеть: Wi-Fi вместо мобильной или наоборот. "
      : "The page did not load completely. Your network seems to cut the connection. Reload, or try another network: Wi-Fi instead of mobile data or the other way round. ";
    var btn = document.createElement("button");
    btn.textContent = ru ? "Обновить" : "Reload";
    btn.onclick = function () { location.reload(); };
    note.appendChild(btn);
    document.body.appendChild(note);
  }
})();
