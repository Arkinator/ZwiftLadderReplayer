const pad = (x: number) => (x < 10 ? '0' : '') + x;

/** 754 → "12:34", 3725 → "1:02:05". */
export function clock(s: number): string {
  s = Math.max(0, Math.floor(s));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return (h ? h + ':' + pad(m) : m) + ':' + pad(sec);
}

/** 74.4 → "+1:14". */
export function gap(s: number): string {
  if (!Number.isFinite(s)) return '—';
  s = Math.max(0, Math.round(s));
  return '+' + Math.floor(s / 60) + ':' + pad(s % 60);
}

export function km(m: number, digits = 1): string {
  return (m / 1000).toFixed(digits) + ' km';
}

export function date(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

/** Approximate width in px of an 11px JetBrains Mono map label, plus padding. */
export function labelWidth(text: string): number {
  return text.length * 6.8 + 14;
}
