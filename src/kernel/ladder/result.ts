// A fixture's result page (/result/<id>): the overview of a race that has been ridden, with a link
// to its replay. The viewer only needs that link; the replay itself has everything else.

/** True for a saved or fetched result page. */
export function isResultPage(html: string): boolean {
  return /ladder\.cycleracing\.club\/result\/\d+/.test(html.slice(0, 60000));
}

/** The Zwift event id of the replay the result page links to, or null if it has none (yet). */
export function replayOfResult(html: string): number | null {
  const id = /href="(?:https:\/\/ladder\.cycleracing\.club)?\/flybyfitfiles\/(\d+)"/.exec(html)?.[1];
  return id ? Number(id) : null;
}
