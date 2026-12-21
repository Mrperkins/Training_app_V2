/**
 * The workout chat's swap marker, filtered out of a streamed reply.
 *
 * The model is told to end a swap suggestion with `[[SWAP:<Exact Exercise
 * Name>]]`. The server strips it from the text she sees and turns it into a
 * tap-to-apply chip. It streamed everything but the last 14 characters, so a
 * marker longer than that ("[[SWAP:Front Squat]]" is 20) was cut in two:
 * its start reached her screen as text, the rest no longer matched, and no
 * chip appeared. Found with the local model stand-in (2026-12-21).
 *
 * `swapMarkerFilter` holds back text only from a `[[` that could still
 * become a marker, so the rest streams as it arrives.
 */

const HEAD = "[[SWAP:";
const MARKER_RE = /\[\[SWAP:([^\]]+)\]\]/i;

/** Whether `s` (starting with "[[") can still grow into a marker. */
function viablePrefix(s: string, max: number): boolean {
  const n = Math.min(s.length, HEAD.length);
  if (s.slice(0, n).toUpperCase() !== HEAD.slice(0, n)) return false;
  if (s.length <= HEAD.length) return true;
  if (s.length > max) return false;
  // The name, then at most the first "]" of the closing "]]".
  return /^[^\]]*\]?$/.test(s.slice(HEAD.length));
}

export type SwapMarkerFilter = {
  /** Text safe to show now, for the next streamed piece. */
  push(delta: string): string;
  /** The rest of the text at the end of the stream, and the first marker's exercise name (if any). */
  end(): { text: string; marker: string | null };
};

export function swapMarkerFilter(maxMarkerLength = 120): SwapMarkerFilter {
  let buf = "";
  let marker: string | null = null;

  const drain = (final: boolean): string => {
    let out = "";
    for (;;) {
      const open = buf.indexOf("[[");
      if (open < 0) {
        // A lone trailing "[" may be the start of "[[".
        if (!final && buf.endsWith("[")) { out += buf.slice(0, -1); buf = "["; }
        else { out += buf; buf = ""; }
        return out;
      }
      out += buf.slice(0, open);
      buf = buf.slice(open);
      const m = MARKER_RE.exec(buf);
      if (m && m.index === 0) {
        if (marker == null) marker = m[1].trim();
        buf = buf.slice(m[0].length);
        continue;
      }
      if (viablePrefix(buf, maxMarkerLength)) {
        if (!final) return out;
        // The stream ended inside a marker (cut off): drop the fragment
        // rather than show "[[SWAP:Front Sq" to her.
        if (buf.toUpperCase().startsWith(HEAD)) { buf = ""; return out; }
      }
      // Not a marker: show the "[" and look further on.
      out += buf[0];
      buf = buf.slice(1);
    }
  };

  return {
    push(delta: string) {
      buf += delta;
      return drain(false);
    },
    end() {
      const text = drain(true);
      return { text, marker };
    },
  };
}
