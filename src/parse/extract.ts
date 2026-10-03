// Pulls JSON values out of inline <script> source without evaluating it.
// The saved page is someone else's HTML, so we never eval: we find `marker` and scan one
// JSON value (object, array, string, number, literal) with string-aware bracket matching.

export function findJsonAfter(src: string, marker: string | RegExp): unknown {
  let start: number;
  if (typeof marker === 'string') {
    const at = src.indexOf(marker);
    if (at < 0) return undefined;
    start = at + marker.length;
  } else {
    const m = marker.exec(src);
    if (!m) return undefined;
    start = m.index + m[0].length;
  }
  while (start < src.length && /\s/.test(src[start])) start++;
  const end = scanValueEnd(src, start);
  if (end < 0) return undefined;
  return JSON.parse(src.slice(start, end));
}

/** Index just past the JSON value starting at `i`, or -1. */
function scanValueEnd(src: string, i: number): number {
  const c = src[i];
  if (c === '{' || c === '[') {
    let depth = 0;
    for (let k = i; k < src.length; k++) {
      const ch = src[k];
      if (ch === '"') {
        k = skipString(src, k);
        if (k < 0) return -1;
      } else if (ch === '{' || ch === '[') depth++;
      else if (ch === '}' || ch === ']') {
        depth--;
        if (depth === 0) return k + 1;
      }
    }
    return -1;
  }
  if (c === '"') {
    const k = skipString(src, i);
    return k < 0 ? -1 : k + 1;
  }
  const m = /^(?:-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null)/.exec(src.slice(i, i + 64));
  return m ? i + m[0].length : -1;
}

/** Index of the closing quote of the string opening at `i`. */
function skipString(src: string, i: number): number {
  for (let k = i + 1; k < src.length; k++) {
    if (src[k] === '\\') k++;
    else if (src[k] === '"') return k;
  }
  return -1;
}

/** Value of `Ladder.<name> = ...;` from the ladder site's server-rendered script. */
export function ladderVar<T>(html: string, name: string): T | undefined {
  return findJsonAfter(html, new RegExp(`\\bLadder\\.${name}\\s*=\\s*`)) as T | undefined;
}
