// The riders this browser has met: names by Zwift id, from every profile read, and when each was
// last looked at on the rider page. The rider page offers them for comparison and finds them by
// name. Kept in localStorage beside the page cache; like it, it never leaves this browser.

const KEY = 'zra-riders';
/** Most riders kept; the ones met longest ago go first. */
const MAX = 2000;

export interface KnownRider {
  id: number;
  name: string;
  /** Last met (a profile read), ms. */
  seen: number;
  /** Last opened on the rider page, ms. */
  viewed?: number;
}

function load(): Record<string, KnownRider> {
  try {
    const v = JSON.parse(globalThis.localStorage?.getItem(KEY) ?? '{}');
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}

function save(all: Record<string, KnownRider>) {
  try {
    const list = Object.values(all).sort((a, b) => b.seen - a.seen).slice(0, MAX);
    globalThis.localStorage?.setItem(KEY, JSON.stringify(Object.fromEntries(list.map((r) => [r.id, r]))));
  } catch {
    // Storage full or blocked: the rider page just knows fewer names.
  }
}

/** Notes riders whose profiles were read. */
export function rememberRiders(rs: { id: number; name: string }[], viewed = false) {
  if (!rs.length || !globalThis.localStorage) return;
  const all = load(), now = Date.now();
  for (const r of rs) {
    if (!r.id || !r.name) continue;
    all[r.id] = { ...all[r.id], id: r.id, name: r.name, seen: now, ...(viewed ? { viewed: now } : {}) };
  }
  save(all);
}

/** Every rider known, last met first. */
export function knownRiders(): KnownRider[] {
  return Object.values(load()).filter((r) => typeof r.id === 'number' && typeof r.name === 'string').sort((a, b) => b.seen - a.seen);
}

const ME_KEY = 'zra-me';

/** Notes who uses this browser: the rider a ladder replay marks as the logged-in viewer. */
export function rememberMe(r: { id: number; name: string }) {
  try {
    globalThis.localStorage?.setItem(ME_KEY, JSON.stringify({ id: r.id, name: r.name }));
  } catch {
    // Only costs the rider page its "Me" button.
  }
}

/** The rider using this browser, if a replay has said so. */
export function myself(): { id: number; name: string } | null {
  try {
    const v = JSON.parse(globalThis.localStorage?.getItem(ME_KEY) ?? 'null');
    return v && typeof v.id === 'number' && typeof v.name === 'string' ? v : null;
  } catch {
    return null;
  }
}
