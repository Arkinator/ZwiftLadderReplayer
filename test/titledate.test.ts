import { describe, expect, it } from 'vitest';
import { titleDate } from '../src/kernel/share/gist';

describe('titleDate', () => {
  it('reads the date at the end of a share title, in the formats fmt.date writes', () => {
    expect(titleDate('SZ Snö vs SRT Gold Diggers · 28 Oct 2026')).toBe('2026-10-28');
    expect(titleDate('Scouting A vs B · Oct 3, 2026')).toBe('2026-10-03');
    expect(titleDate('Scouting A vs B · 28. Okt. 2026')).toBe('2026-10-28');
    expect(titleDate('Race · 28. Oktober 2026')).toBe('2026-10-28');
    expect(titleDate('Race · 28.10.2026')).toBe('2026-10-28');
    expect(titleDate('Race · 2026/10/28')).toBe('2026-10-28');
    expect(titleDate('Race · 1 Mai 2026')).toBe('2026-05-01');
  });
  it('gives null without a date', () => {
    expect(titleDate('Scouting SRT Gold')).toBeNull();
    expect(titleDate('')).toBeNull();
  });
});
