import type { PageKind } from './routes';
import { isFixturePage } from './fixture';
import { isResultPage } from './result';
import { isTeamPage } from './team';

/**
 * What kind of ladder page a saved file is (a result page goes with its replay). Anything that isn't a fixture or team page is taken
 * for a replay; its parser says so if it isn't one.
 */
export function kindOfPage(html: string): PageKind {
  // A fixture's result opens its replay.
  if (isResultPage(html)) return 'replay';
  if (isTeamPage(html)) return 'team';
  if (isFixturePage(html)) return 'fixture';
  return 'replay';
}
