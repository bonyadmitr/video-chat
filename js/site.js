// The page also lives on GitHub Pages, in case the address of our server is
// blocked. There it sits in a folder and has no server of its own:
// scripts/build-mirror.mjs replaces these two lines in the copy.
export const BASE = "/video-chat/";
const SERVER = "https://webvideochat-lfyx.onrender.com";

export const serverUrl = (path) => SERVER + path;
export const roomUrl = (room) => `${BASE}r/${room}`;
export const roomFromAddress = () => location.pathname.split("/r/")[1]?.trim() ?? "";

/**
 * Where a pasted link leads, on THIS copy of the page. On an iPhone a link from
 * a messenger opens Safari and never the installed page, so it is pasted here.
 */
export function roomFromText(text) {
  const [, room, invitation = ""] = text.match(/\/r\/([\w%\u0400-\u04FF-]+)[^\s#]*(#i=[\w-]+)?/) ?? [];
  return room ? roomUrl(room) + invitation : null;
}
