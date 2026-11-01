import { log } from '../../kernel/debug';
import type { RaceData, RiderProfile } from '../../kernel/model/types';
import { TabLink, ZP_SITE } from '../../kernel/pages/link';
import { Pages, TTL } from '../../kernel/pages/pages';
import { zpProfile, type ZpPowerProfile } from '../../kernel/zwiftpower/profiles';
import { ZP_ORIGIN, zpPath } from '../../kernel/zwiftpower/routes';

// Power profiles for an open race's riders from ZwiftPower, which only answers its own pages: the
// replay opens the race on zwiftpower.com, the bookmarklet clicked there finds the replay as the
// tab that opened it and fetches for it, like the zwift.com tab does. Cached like ladder profiles.

/** Opens the race (else ZwiftPower's front page); resolves with a page source once the bookmarklet there says hello. */
export function connectZwiftPower(eventId: number | null): { tab: Window | null; ready: Promise<Pages> } {
  // Not noopener: the bookmarklet in that tab finds this page through window.opener.
  const tab = window.open(eventId ? zpPath.event(eventId) : `${ZP_ORIGIN}/`, '_blank');
  const ready = new Promise<Pages>((resolve, reject) => {
    if (!tab) {
      reject(new Error('the ZwiftPower tab was blocked: allow pop-ups for this page and try again'));
      return;
    }
    const closed = setInterval(() => {
      if (!tab.closed) return;
      done();
      reject(new Error('the ZwiftPower tab was closed before the bookmarklet was clicked in it'));
    }, 1000);
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== ZP_ORIGIN || e.source !== tab || (e.data as { type?: string } | null)?.type !== 'zra-hello') return;
      log('ZwiftPower tab connected');
      done();
      // This tab is in the background now, where timers crawl: the bookmarklet in the ZwiftPower
      // tab paces the requests (two at a time), so ask for a few at once here.
      resolve(new Pages(new TabLink(tab, ZP_SITE), { parallel: 4, gapMs: 0 }));
    };
    const done = () => { clearInterval(closed); window.removeEventListener('message', onMessage); };
    window.addEventListener('message', onMessage);
  });
  return { tab, ready };
}

/** Every rider's power profile; riders ZwiftPower has nothing for are skipped. */
export async function zwiftPowerProfiles(pages: Pages, race: RaceData, progress: (done: number, of: number) => void): Promise<RiderProfile[]> {
  const riders = race.riders.filter((r) => r.stream);
  let done = 0, failed = 0;
  progress(0, riders.length);
  const got = await Promise.all(riders.map(async (r) => {
    try {
      const text = (await pages.get(zpPath.powerProfile(r.id), TTL.zwiftPower)).html;
      let zp: ZpPowerProfile;
      try {
        zp = JSON.parse(text) as ZpPowerProfile;
      } catch {
        throw new Error('ZwiftPower did not answer with data: log in on zwiftpower.com, reload that tab and click the bookmarklet again');
      }
      return zpProfile(r.id, r.name, zp);
    } catch (e) {
      // Not logged in: the same for everyone, so stop.
      if (e instanceof Error && /log in on zwiftpower/.test(e.message)) throw e;
      failed++;
      log(`no ZwiftPower profile for ${r.id}: ${e instanceof Error ? e.message : String(e)}`);
      return null;
    } finally {
      progress(++done, riders.length);
    }
  }));
  log(`ZwiftPower: ${got.filter(Boolean).length} power profiles, ${failed} failed, ${pages.fetched} fetched`);
  return got.filter((p): p is RiderProfile => !!p);
}
