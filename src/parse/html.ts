// Small string helpers for the ladder site's server-rendered tables. No DOM, so they run in Node too.

export function rows(table: string): string[] {
  return table.match(/<tr[\s\S]*?<\/tr>/g) ?? [];
}

export function cells(row: string): { attrs: string; inner: string }[] {
  return [...row.matchAll(/<td([^>]*)>([\s\S]*?)<\/td>/g)].map((m) => ({ attrs: m[1], inner: m[2] }));
}

/** Text before and after the first <br>. */
export function splitBr(inner: string): [string, string] {
  const [a, ...rest] = inner.split(/<br\s*\/?>/i);
  return [text(a), text(rest.join(' '))];
}

export function text(inner: string): string {
  return decode(inner.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
}

export function decode(s: string): string {
  return s
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, '&');
}
