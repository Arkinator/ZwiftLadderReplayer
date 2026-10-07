import { log } from '../../kernel/debug';
import { parseProfile } from '../../kernel/ladder/profile';
import { ladderPath } from '../../kernel/ladder/routes';
import { TTL } from '../../kernel/pages/pages';
import { rememberRiders } from '../../kernel/pages/riders';
import { mountPage } from '../../shell/Page';
import { RiderPage, type RiderData } from './RiderView';

// rider.html: one rider's profile, from a link on a replay or scouting card (rider.html?rider=<id>
// &vs=<id>, fetching through that tab), or from the bookmarklet clicked on their ladder profile.

mountPage<RiderData>({
  kind: 'profile',
  noun: 'the rider',
  async load(input, ui) {
    let id = 0, vs: number | null = null;
    if (input.from === 'ladder') id = Number(/\/profile\/(\d+)/.exec(input.path)?.[1]);
    else if (input.from === 'link') {
      id = Number(input.params.get('rider'));
      vs = Number(input.params.get('vs')) || null;
    } else throw new Error("open a rider from a replay or scouting card, or click the bookmarklet on their ladder profile");
    if (!id) throw new Error('no rider given');
    await ui.step('Fetching the rider profile', 0.3);
    const profile = parseProfile((await input.pages.get(ladderPath.profile(id), TTL.profile)).html, id);
    log(`rider ${id}: ${profile.name}, ${profile.races.length} races${vs ? `, compared with ${vs}` : ''}`);
    rememberRiders([profile], true);
    return { profile, vs: vs !== id ? vs : null, pages: input.pages };
  },
  view: (d, ui) => <RiderPage key={d.profile.id} data={d} ui={ui} />,
});
