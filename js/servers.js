// The public servers. The server reads this file too: the page may connect only
// to the addresses named in its Content-Security-Policy.
//
// All answered from home providers in Russia in December 2026. Most stand at
// small hosting companies on purpose: from there connections to Cloudflare,
// Amazon and OVH (the last four) freeze within a minute.
export const SERVERS = [
  { type: "nostr", url: "wss://nostrelay.circum.space" },
  { type: "nostr", url: "wss://relay.mostro.network" },
  { type: "nostr", url: "wss://relay.guggero.org" },
  { type: "nostr", url: "wss://relay.snort.social" },
  { type: "nostr", url: "wss://relay.nostr.com" },
  { type: "nostr", url: "wss://nostr.bitcoiner.social" },
  { type: "nostr", url: "wss://relay.primal.net" },
  { type: "mqtt", url: "wss://broker.emqx.io:8084/mqtt" },
  { type: "mqtt", url: "wss://broker.hivemq.com:8884/mqtt" },
  { type: "mqtt", url: "wss://test.mosquitto.org:8081/mqtt" },
];
