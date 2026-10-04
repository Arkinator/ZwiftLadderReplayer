// Zwift's power zones, as a share of FTP: upper bound, name, the colour Zwift shows them in.

export const ZONES: [number, string, string][] = [[0.6, 'Z1', '#7F7F7F'], [0.76, 'Z2', '#338CFF'], [0.9, 'Z3', '#59BF59'], [1.05, 'Z4', '#FFCC3F'], [1.19, 'Z5', '#FF663A'], [Infinity, 'Z6', '#E90000']];

/** The zone for power as a share of FTP. */
export const zoneOf = (ratio: number) => ZONES.find((z) => ratio < z[0])!;
