import { hex, randomBytes, sha256, utf8 } from "/video-chat/js/bytes.js";
import { signedBy } from "/video-chat/js/device.js";
import { WORDS } from "/video-chat/js/words.js";

const CODE_WORDS = 3;

/** Browsers write them alike, but nothing obliges them to. All of them: any one would be accepted. */
export const fingerprints = (sdp) => [...new Set([...sdp.matchAll(/^a=fingerprint:(\S+ \S+)/gm)]
  .map(([, f]) => f.toLowerCase()))].sort().join();

/**
 * Is there somebody between the two? Goes over the call itself, once on every
 * new channel, in any kind of call. What it stands on: whoever is in the middle
 * has two connections with fingerprints of their own, and cannot have ours.
 *
 * The code: the one who opened the channel sends the hash of a random number,
 * the other answers with a number, and only then the first one is shown. Without
 * it somebody in the middle would try numbers until both codes were the same.
 *
 * report(result): { code } numbers of words, { deviceId }, { broken: why } when the
 * other side does not keep to the rules, { failed: why } when ours could not.
 */
export class Check {
  constructor({ device, opener, mine, theirs, send, report }) {
    Object.assign(this, { device, opener, mine, theirs, report, step: 0 });
    this.send = (msg) => send({ kind: "check", ...msg });
    this.number = hex(randomBytes(16));
    this._queue = Promise.resolve();
  }

  start() {
    if (this.opener) this._then(async () => this.send({ hash: await hashOf(this.number) }));
  }

  receive(msg) { this._then(() => this._receive(msg)); }

  _then(fn) {
    this._queue = this._queue.then(() => { if (!this.over) return fn(); })
      .catch((err) => { this.over = true; this.report({ failed: err.message }); });
  }

  _break(why) { this.over = true; this.report({ broken: why }); }

  // Each step comes once and in its order; anything else is not our page.
  async _receive({ hash, number, key, sig }) {
    const step = this.step++;
    if (step === 0 && !this.opener) {
      if (!isHex(hash, 64)) return this._break("no hash");
      this.promised = hash;
      this.send({ number: this.number });
    } else if (step === (this.opener ? 0 : 1)) {
      if (!isHex(number, 32)) return this._break("no number");
      if (this.promised && await hashOf(number) !== this.promised) return this._break("another number than promised");
      if (this.opener) this.send({ number: this.number });
      await this._agree(number);
    } else {
      const deviceId = await signedBy({ key, sig }, this._statement(this.theirs, this.mine));
      this.over = true;
      if (deviceId) this.report({ deviceId });
      else this._break("the signature is about another call");
    }
  }

  async _agree(number) {
    const [a, b] = this.opener ? [this.number, number] : [number, this.number];
    const [first, second] = this.opener ? [this.mine, this.theirs] : [this.theirs, this.mine];
    this.numbers = `${a}\n${b}`;
    const sum = await sha256(utf8.encode(`webvideochat code\n${first}\n${second}\n${this.numbers}`));
    this.report({ code: [...sum.slice(0, CODE_WORDS)] });
    const { key, sign } = this.device;
    this.send({ key, sig: await sign(this._statement(this.mine, this.theirs)) });
  }

  _statement(signer, other) { return `webvideochat call\n${signer}\n${other}\n${this.numbers}`; }
}

const isHex = (text, length) => typeof text === "string" && text.length === length && /^[0-9a-f]+$/.test(text);
const hashOf = async (number) => hex(await sha256(utf8.encode(number)));

export const codeInWords = (code, lang) => code.map((n) => WORDS[n][lang]).join(" - ");
