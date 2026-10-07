import { log } from '../../kernel/debug';
import { parseProfile } from '../../kernel/ladder/profile';
import { ladderPath } from '../../kernel/ladder/routes';
import type { RiderProfile } from '../../kernel/model/types';
import { TTL } from '../../kernel/pages/pages';
import { rememberRiders } from '../../kernel/pages/riders';
import type { Entrant } from '../../kernel/zwift/scout';
import { loadZp } from '../../kernel/zwiftpower/load';
import { mountPage } from '../../shell/Page';
import { OpenRiderPage, type OpenRiderData } from './OpenRider';
import { RiderPage, type RiderData } from './RiderView';

// rider.html: one rider's profile. Opened from a link on a replay or scouting card (rider.html?rider=
// <id>&vs=<id>, fetching through that tab), or by the bookmarklet on their ladder or ZwiftPower
// profile. With their ladder profile (fetched or cached) it's the full page, with what ZwiftPower
// has added; without, a page from ZwiftPower and, from scouting a zwift.com event (&from=zwift&zr=
// <the sign-up>), zwift.com (OpenRider.tsx).

mountPage<RiderData | OpenRiderData>({
  kind: 'profile',
  noun: 'the rider',
  async load(input, ui) {
    let id = 0, vs: number | null = null, entrant: Entrant | null = null;
    if (input.from === 'ladder') id = Number(/\/profile\/(\d+)/.exec(input.path)?.[1]);
    else if (input.from === 'zwiftpower') id = Number(/[?&]z=(\d+)/.exec(input.path)?.[1]);
    else if (input.from === 'link') {
      id = Number(input.params.get('rider'));
      vs = Number(input.params.get('vs')) || null;
      if (input.params.get('from') === 'zwift') {
        try {
          entrant = JSON.parse(input.params.get('zr') ?? 'null') as Entrant | null;
        } catch {
          entrant = null;
        }
        entrant ??= { id, name: String(id), gender: 'male', country: null, weightKg: null, heightCm: null, ftp: null, racingScore: null, category: null, playerType: null };
      }
    } else throw new Error("open a rider from a replay or scouting card, or click the bookmarklet on their ladder or ZwiftPower profile");
    if (!id) throw new Error('no rider given');
    const { pages } = input;
    await ui.step('Fetching the rider profile', 0.3);
    // Ladder and ZwiftPower side by side: each from the cache, else from whichever tab can reach it.
    const [ladder, zp] = await Promise.all([
      pages.get(ladderPath.profile(id), TTL.profile).then((g) => ({ profile: parseProfile(g.html, id) as RiderProfile, error: null }), (e: unknown) => ({ profile: null, error: e })),
      loadZp(pages, id),
    ]);
    log(`rider ${id}: ${ladder.profile ? `ladder profile, ${ladder.profile.races.length} races` : 'no ladder profile'}${zp ? `, ZwiftPower ${zp.rider.races.length} races${zp.rider.info ? ', profile' : ''}` : ''}${vs ? `, compared with ${vs}` : ''}`);
    if (ladder.profile) {
      rememberRiders([ladder.profile], true);
      return { kind: 'ladder', profile: ladder.profile, vs: vs !== id ? vs : null, pages, zp: zp?.rider ?? null };
    }
    if (!zp && !entrant) throw ladder.error;
    const name = entrant?.name ?? zp?.rider.info?.name ?? String(id);
    rememberRiders([{ id, name }], true);
    return { kind: 'open', id, entrant, zp: zp?.rider ?? null, zpPower: zp?.power ?? null, pages };
  },
  view: (d, ui) => (d.kind === 'open'
    ? <OpenRiderPage key={d.id} data={d} ui={ui} />
    : <RiderPage key={d.profile.id} data={d} ui={ui} />),
});
