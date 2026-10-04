import type { PageKind } from './routes';
import { isFixturePage } from './fixture';
import { isTeamPage } from './team';

/**
 * What kind of ladder page a saved file is. Anything that isn't a fixture or team page is taken
 * for a replay; its parser says so if it isn't one.
 */
export function kindOfPage(html: string): PageKind {
  if (isTeamPage(html)) return 'team';
  if (isFixturePage(html)) return 'fixture';
  return 'replay';
}
