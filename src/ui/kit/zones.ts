// Zwift's power zones, as a share of FTP: upper bound, name, the colour Zwift shows them in.

export const ZONES: [number, string, string][] = [[0.6, 'Z1', '#7F7F7F'], [0.76, 'Z2', '#338CFF'], [0.9, 'Z3', '#59BF59'], [1.05, 'Z4', '#FFCC3F'], [1.19, 'Z5', '#FF663A'], [Infinity, 'Z6', '#E90000']];

/** The zone for power as a share of FTP. */
export const zoneOf = (ratio: number) => ZONES.find((z) => ratio < z[0])!;

/** Zwift's names for the zones, and what each is for. */
export const ZONE_INFO: Record<string, { name: string; text: string }> = {
  Z1: { name: 'Active recovery', text: 'Easy spinning: recovering, coasting in the bunch.' },
  Z2: { name: 'Endurance', text: 'All-day pace; sitting in a group on the flat.' },
  Z3: { name: 'Tempo', text: 'Steady and firm: a group riding hard, working on the front.' },
  Z4: { name: 'Threshold', text: 'About an hour’s maximum: holding a wheel at pace, a long climb.' },
  Z5: { name: 'VO₂ max', text: 'A few minutes’ maximum: bridging, short climbs, a sustained attack.' },
  Z6: { name: 'Anaerobic', text: 'Seconds to a minute: attacks, kicks and sprints. Drains W′ fast.' },
};

/** A zone's range as shares of FTP: [from, to), to Infinity for Z6. */
export function zoneRange(name: string): [number, number] {
  const k = ZONES.findIndex((z) => z[1] === name);
  return [k > 0 ? ZONES[k - 1][0] : 0, ZONES[k][0]];
}
