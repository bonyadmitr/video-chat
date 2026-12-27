// The page also lives on GitHub Pages, in case the address of our server is
// blocked. There it sits in a folder and has no server of its own:
// scripts/build-mirror.mjs replaces these two lines in the copy.
export const BASE = "/video-chat/";
const SERVER = "https://webvideochat-lfyx.onrender.com";

export const serverUrl = (path) => SERVER + path;
export const roomUrl = (room) => `${BASE}r/${room}`;
export const roomFromAddress = () => location.pathname.split("/r/")[1]?.trim() ?? "";
