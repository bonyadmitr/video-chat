// A call set up by two links sent through any messenger, with no server at
// all: the invitation carries one side's connection data, the reply the
// other's. The data sits after "#", which browsers never send to a server.

const MAX_BYTES = 1024 * 1024; // a real code is about 10 KB

async function pump(bytes, transform) {
  const reader = new Blob([bytes]).stream().pipeThrough(transform).getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return new Uint8Array(await new Blob(chunks).arrayBuffer());
    size += value.length;
    // Anyone can make a link, and a few bytes can unpack into gigabytes.
    if (size > MAX_BYTES) { reader.cancel(); throw new Error("code too large"); }
    chunks.push(value);
  }
}

/** First letter: "z" compressed, "j" plain (Safari before 16.4 cannot compress). */
export async function pack(data) {
  const plain = new TextEncoder().encode(JSON.stringify(data));
  const zip = typeof CompressionStream !== "undefined";
  const bytes = zip ? await pump(plain, new CompressionStream("deflate-raw")) : plain;
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return (zip ? "z" : "j") + btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

export async function unpack(code) {
  const binary = atob(code.slice(1).replaceAll("-", "+").replaceAll("_", "/"));
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  const plain = code[0] === "z" ? await pump(bytes, new DecompressionStream("deflate-raw")) : bytes;
  return JSON.parse(new TextDecoder().decode(plain));
}

/** Safari before 16.4 (iPhone 7 and older) cannot read compressed codes. */
export const canUnpack = (code) => code[0] !== "z" || typeof DecompressionStream !== "undefined";

/** Finds a code in a link, or in a whole message pasted around it. */
export function findCode(text, kind) {
  return text.match(new RegExp(`#${kind}=([\\w-]+)`))?.[1] ?? null;
}

// Every TURN server adds candidates and a password to a link that has to fit
// into one message. One over TLS on port 443 is what passes most networks.
export function turnForLink(iceServers) {
  const turns = iceServers.filter((s) => s.credential);
  const best = turns.map((s) => ({ ...s, urls: [s.urls].flat().filter((u) => /^turns:.*:443/.test(u)) }))
    .find((s) => s.urls.length) ?? turns[0];
  // The TURN above is often Cloudflare too: with only its STUN, blocking one
  // company would take away both the direct way and the relay.
  const company = (url) => url.split(":")[1].split(".").slice(-2).join(".");
  const stun = iceServers.flatMap((s) => s.urls).filter((u) => u.startsWith("stun:"))
    .filter((u, i, all) => all.findIndex((other) => company(other) === company(u)) === i)
    .slice(0, 2);
  return [...(stun.length ? [{ urls: stun }] : []), ...(best ? [best] : [])];
}
