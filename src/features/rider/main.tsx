import { log } from '../../kernel/debug';
import { parseProfile } from '../../kernel/ladder/profile';
import { ladderPath } from '../../kernel/ladder/routes';
import type { RiderProfile } from '../../kernel/model/types';
import { cacheGet } from '../../kernel/pages/cache';
import { TTL } from '../../kernel/pages/pages';
import { rememberRiders } from '../../kernel/pages/riders';
import type { Entrant } from '../../kernel/zwift/scout';
import { zpProfile, type ZpPowerProfile } from '../../kernel/zwiftpower/profiles';
import { zpPath } from '../../kernel/zwiftpower/routes';
import { mountPage } from '../../shell/Page';
import { RiderPage, type RiderData } from './RiderView';
import { ZwiftRiderPage, type ZwiftRiderData } from './ZwiftRider';

// rider.html: one rider's profile, from a link on a replay or scouting card (rider.html?rider=<id>
// &vs=<id>, fetching through that tab), or from the bookmarklet clicked on their ladder profile.
// From scouting a zwift.com event (&from=zwift&zr=<the sign-up>): the full page if this browser has
// the rider's ladder profile, else a page from zwift.com's data (ZwiftRider.tsx).

mountPage<RiderData | ZwiftRiderData>({
  kind: 'profile',
  noun: 'the rider',
  async load(input, ui) {
    let id = 0, vs: number | null = null, zwift: Entrant | null = null;
    if (input.from === 'ladder') id = Number(/\/profile\/(\d+)/.exec(input.path)?.[1]);
    else if (input.from === 'link') {
      id = Number(input.params.get('rider'));
      vs = Number(input.params.get('vs')) || null;
      if (input.params.get('from') === 'zwift') {
        try {
          zwift = JSON.parse(input.params.get('zr') ?? 'null') as Entrant | null;
        } catch {
          zwift = null;
        }
        zwift ??= { id, name: String(id), gender: 'male', country: null, weightKg: null, heightCm: null, ftp: null, racingScore: null, category: null, playerType: null };
      }
    } else throw new Error("open a rider from a replay or scouting card, or click the bookmarklet on their ladder profile");
    if (!id) throw new Error('no rider given');
    await ui.step('Fetching the rider profile', 0.3);
    let profile: RiderProfile;
    try {
      profile = parseProfile((await input.pages.get(ladderPath.profile(id), TTL.profile)).html, id);
    } catch (e) {
      // From zwift.com scouting, a rider this browser has no ladder pages for: zwift.com's data.
      if (!zwift) throw e;
      const zpHtml = await cacheGet(zpPath.powerProfile(id));
      let zp: RiderProfile | null = null;
      try {
        zp = zpHtml ? zpProfile(id, zwift.name, JSON.parse(zpHtml) as ZpPowerProfile) : null;
      } catch {
        zp = null;
      }
      log(`rider ${id}: no ladder profile here, from zwift.com${zp ? ' and ZwiftPower' : ''}`);
      rememberRiders([{ id, name: zwift.name }], true);
      return { kind: 'zwift', entrant: zwift, zp, pages: input.pages };
    }
    log(`rider ${id}: ${profile.name}, ${profile.races.length} races${vs ? `, compared with ${vs}` : ''}`);
    rememberRiders([profile], true);
    return { kind: 'ladder', profile, vs: vs !== id ? vs : null, pages: input.pages };
  },
  view: (d, ui) => (d.kind === 'zwift'
    ? <ZwiftRiderPage key={d.entrant.id} data={d} ui={ui} />
    : <RiderPage key={d.profile.id} data={d} ui={ui} />),
});
