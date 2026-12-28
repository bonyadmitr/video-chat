// Over what the call runs now, in words: for the screen and for the log.

/** { pair, local, remote }: what the call runs over now. pair is undefined before that. */
export function selectedPair(stats) {
  const byId = new Map();
  let pair, chosenId;
  stats.forEach((r) => {
    byId.set(r.id, r);
    // After an ICE restart the old pair can still say "nominated".
    if (r.type === "transport" && r.selectedCandidatePairId) chosenId = r.selectedCandidatePairId;
    if (r.type === "candidate-pair" && r.nominated && r.state === "succeeded") pair = r;
  });
  pair = byId.get(chosenId) ?? pair;
  return { pair, local: byId.get(pair?.localCandidateId), remote: byId.get(pair?.remoteCandidateId) };
}

/**
 * An address of TURN that looks different from outside turns from "relay" into
 * "prflx"; in our own one Chrome keeps the protocol to TURN, in theirs nothing shows it.
 */
export const isRelay = (candidate) => candidate?.candidateType === "relay"
  || (candidate?.candidateType === "prflx" && !!candidate.relayProtocol);

const COMPANIES = [[/cloudflare/i, "Cloudflare"], [/google/i, "Google"], [/sipnet/i, "Sipnet"], [/metered/i, "metered"], [/expressturn/i, "ExpressTURN"]];
/** null: Safari does not name the server. */
const companyOf = (url) => (url ? COMPANIES.find(([name]) => name.test(url))?.[1] ?? url.split(":")[1] : null);

/**
 * { way, protocol, server, pair }, null while there is no connection. pair: the
 * types of the two addresses as the browser calls them.
 * way: "turn" over ours, "theirTurn" over that of the other person,
 * "stun" the outside address found by STUN is in use, "own" both addresses are
 * the devices' own (one network, a common VPN, IPv6), "unclear" most likely
 * direct, the browser does not know where an address is from.
 */
export function routeOf(stats) {
  const { pair, local, remote } = selectedPair(stats);
  if (!pair || !local || !remote) return null;
  const types = `${local.candidateType}/${remote.candidateType}`;
  const protocol = local.protocol?.toUpperCase() ?? null;
  if (isRelay(local)) {
    return { way: "turn", protocol: local.relayProtocol?.toUpperCase() ?? null, server: companyOf(local.url), pair: types };
  }
  if (isRelay(remote)) return { way: "theirTurn", protocol, server: null, pair: types };

  // "prflx" is an address the browser has noticed itself while trying. It may be
  // the very one that STUN has told: then it was STUN that helped.
  const fromStun = (candidate) => {
    if (candidate.candidateType === "srflx") return candidate;
    if (candidate.candidateType !== "prflx") return null;
    const address = (c) => c.address ?? c.ip;
    let same = null;
    stats.forEach((r) => {
      if (r.type === candidate.type && r.candidateType === "srflx" && address(r)
        && address(r) === address(candidate) && r.port === candidate.port) same = r;
    });
    return same;
  };
  const ours = fromStun(local), theirs = fromStun(remote);
  const isTheirsKnown = theirs || remote.candidateType === "host";
  if (isTheirsKnown && (ours || theirs)) return { way: "stun", protocol, server: companyOf(ours?.url), pair: types };
  const isOwn = local.candidateType === "host" && remote.candidateType === "host";
  return { way: isOwn ? "own" : "unclear", protocol, server: null, pair: types };
}

/**
 * Which servers have given an address: { stun: ["Google"], turn: ["Cloudflare (udp, tls)"] }.
 * entries: { type, url, protocol }, Chrome leaves the protocol out for UDP and
 * Safari does not name the server.
 */
export function answeredBy(entries) {
  const stun = new Set(), turn = new Map();
  for (const { type, url, protocol } of entries) {
    const name = companyOf(url) ?? "?";
    if (type === "srflx") { stun.add(name); continue; }
    const byUrl = !url ? "?" : url.startsWith("turns:") ? "tls" : /transport=tcp/.test(url) ? "tcp" : "udp";
    turn.set(name, (turn.get(name) ?? new Set()).add(protocol || byUrl));
  }
  return { stun: [...stun], turn: [...turn].map(([name, protocols]) => `${name} (${[...protocols].join(", ")})`) };
}

/**
 * Three lists of lines: what carries the call at this moment, by what it would go
 * on if that fails, and who has given addresses while connecting. t translates a
 * key: the same goes to the screen in its language and to the log in English.
 */
export function connectionLines({ route, answered, meeting, chat }, t) {
  const brackets = (...parts) => (parts.some(Boolean) ? ` (${parts.filter(Boolean).join(", ")})` : "");
  const { way, ourServer, publicServers, broughtBy } = meeting;
  const ours = [`${t("stats.ourServer")}: ${ourServer.host}, ${t(`stats.ourServer.${ourServer.state}`)}`];
  const others = publicServers.map(({ network, up, all }) => `${network} ${up.length}/${all}${up.length ? `: ${up.join(", ")}` : ""}`);
  return {
    inUse: [
      `${t("stats.video")}: ${route ? t(`stats.way.${route.way}`) + brackets(route.server, route.protocol, route.pair) : "-"}`,
      `${t("stats.chat")}: ${t(chat === "open" ? "stats.chat.open" : "stats.chat.closed")}`,
      `${t("stats.meeting")}: ${t(`stats.meeting.${way}`)}`,
      ...(way === "server" ? ours : way === "relay" ? others : []),
      ...(way === "relay" && broughtBy ? [`${t("stats.last")}: ${broughtBy.host} (${broughtBy.network})`] : []),
    ],
    spare: way === "link" ? [] : [...(way === "server" ? [] : ours), ...(way === "relay" ? [] : others)],
    answered: [
      `STUN: ${answered.stun.join(", ") || "-"}`,
      `TURN: ${answered.turn.join(", ") || "-"}`,
    ],
  };
}

const CALM_MS = 60_000;
/**
 * Is the line worth the log: a change of the way at once, of the servers alone
 * once a minute. last: { way, text, at } of the line before.
 */
export const isNews = (last, { way, text }, now) => text !== last.text && (way !== last.way || now - last.at >= CALM_MS);
