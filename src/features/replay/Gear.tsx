import { eraNote, physicsEra } from '../../kernel/model/era';
import { useMemo, useState } from 'preact/hooks';
import { BASE_WHEEL, BASELINE, frameStages, isHalo, plus, ROAD_FRAMES, ROAD_WHEELS, wheelSetup, type Setup } from '../../kernel/gear/fit';
import { gearRide, rideOn, SPRINT_S, TERRAINS, type GearDelta, type Terrain } from '../../kernel/gear/race';
import { ZI_DATE } from '../../kernel/gear/zwiftinsider';
import type { RaceData } from '../../kernel/model/types';
import { Choice } from '../../ui/kit/Dialog';
import * as fmt from '../../ui/kit/format';

// Equipment: what the bike did in this race. The rider tells which frame (and upgrade stage) and
// wheels they rode; every road frame on every wheelset then rides the same race (the same moves,
// the same draft) and the table shows what each would have cost or saved: watts by terrain, and
// the W′ left at the hardest moment and into the sprint.

const ACCENT = '#FC6719';
const GOOD = '#4ADE80', BAD = '#FF7A2F', MUTED = '#8EA0BA';
const KEY = 'zra-gear';
/** Rows shown at first, and added by "more". */
const PAGE = 25;

/** What a rider rode: frame slug, its upgrade stage, wheels slug ('' = don't know). */
interface Rode { frame: string; stage: number; wheel: string }

function readRode(id: number): Rode | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}')[String(id)];
    return v && typeof v.frame === 'string' ? v : null;
  } catch {
    return null;
  }
}
function storeRode(id: number, r: Rode) {
  try { localStorage.setItem(KEY, JSON.stringify({ ...JSON.parse(localStorage.getItem(KEY) ?? '{}'), [String(id)]: r })); } catch { /* per-viewer convenience only */ }
}

type Others = 'full' | 'none';
const OTHERS: [Others, string][] = [['full', 'Fully upgraded'], ['none', 'Not upgraded']];
type Vary = 'both' | 'frame' | 'wheels';
const VARY: [Vary, string][] = [['both', 'Frame + wheels'], ['frame', 'Frame only'], ['wheels', 'Wheels only']];
type Sort = 'low' | 'sprint' | 'watts';
const SORTS: [Sort, string][] = [['low', 'Hardest moment'], ['sprint', 'Into the sprint'], ['watts', 'Watts']];
const TERRAIN_WORDS: Record<Terrain, string> = { wind: 'In the wind', draft: 'In the draft', climb: 'Climbing', descent: 'Descending' };
const TERRAIN_HEAD: Record<Terrain, string> = { wind: 'Wind', draft: 'Draft', climb: 'Climb', descent: 'Descent' };

/** Names as listed: a version no longer sold is marked, as some share a name with the one sold now. */
const named = (x: { name: string; sold: boolean }) => (x.sold ? x.name : `${x.name} (retired)`);
const FRAMES = ROAD_FRAMES.map((f) => ({ f, name: named(f), halo: isHalo(f), stages: frameStages(f) }));
const WHEELS = ROAD_WHEELS.map((w) => ({ w, name: named(w), s: wheelSetup(w) }));
const BUILT_IN = 'built in';

interface Row { frame: string; stage: number; wheel: string; level: number; d: GearDelta; own: boolean }

const signed = (x: number, digits: number) => (Math.abs(x) < 0.5 * 10 ** -digits ? '±0' : (x < 0 ? '−' : '+') + Math.abs(x).toFixed(digits));

export function GearWindow({ race, rider: first, onClose }: { race: RaceData; rider: number; onClose(): void }) {
  const riders = useMemo(() => race.riders.filter((r) => r.stream && r.lineTime !== null).sort((a, b) => (a.lineTime ?? 0) - (b.lineTime ?? 0)), [race]);
  const [riderId, setRiderId] = useState(riders.some((r) => r.id === first) ? first : riders[0]?.id ?? first);
  const [rode, setRode] = useState<Rode | null>(() => readRode(riderId));
  const [others, setOthers] = useState<Others>('full');
  const [vary, setVary] = useState<Vary>('both');
  const [sort, setSort] = useState<Sort>('low');
  const [shown, setShown] = useState(PAGE);
  const ride = useMemo(() => gearRide(race, riderId), [race, riderId]);
  const r = race.riders.find((x) => x.id === riderId);

  const pickRider = (id: number) => { setRiderId(id); setRode(readRode(id)); setShown(PAGE); };
  const update = (x: Rode) => { setRode(x); storeRode(riderId, x); };

  const own = rode && FRAMES.find((x) => x.f.slug === rode.frame);
  const ownWheel = (rode?.wheel && WHEELS.find((x) => x.w.slug === rode.wheel)) || WHEELS.find((x) => x.w.slug === BASE_WHEEL?.slug) || null;
  const ownSetup: Setup | null = own ? plus(own.stages[Math.min(rode!.stage, own.stages.length - 1)], own.halo ? BASELINE : ownWheel?.s ?? BASELINE) : null;
  const ownWheelName = own?.halo ? BUILT_IN : rode?.wheel ? ownWheel!.name : `${ownWheel?.name ?? '—'} (assumed)`;

  const rows = useMemo(() => {
    if (!ride || !own || !ownSetup) return [];
    const out: Row[] = [];
    const frames = vary === 'wheels' && !own.halo ? [own] : FRAMES;
    for (const fr of frames) {
      const isOwnFrame = fr === own;
      const stage = isOwnFrame && vary === 'wheels' ? rode!.stage : others === 'full' ? fr.stages.length - 1 : 0;
      // A halo bike only on its own wheels; comparing frames, the others on the wheels raced.
      const wheels = fr.halo ? [null] : vary === 'frame' ? [own.halo ? null : ownWheel] : WHEELS;
      for (const wh of wheels) {
        if (isOwnFrame && stage === rode!.stage && (own.halo || wh === ownWheel)) continue;
        const bike = plus(fr.stages[stage], wh?.s ?? BASELINE);
        out.push({ frame: fr.name, stage, wheel: fr.halo ? BUILT_IN : wh?.name ?? '—', level: Math.max(fr.f.level, wh?.w.level ?? 0), d: rideOn(ride, ownSetup, bike), own: false });
      }
    }
    const key = (x: Row) => (sort === 'low' ? -x.d.low : sort === 'sprint' ? -x.d.sprint : x.d.watts);
    out.push({ frame: own.name, stage: rode!.stage, wheel: ownWheelName, level: own.f.level, d: { watts: 0, terrain: TERRAINS.map((_, i) => (ride.seconds[i] ? 0 : NaN)), low: 0, sprint: 0 }, own: true });
    return out.sort((a, b) => key(a) - key(b) || (a.own ? -1 : b.own ? 1 : 0));
  }, [ride, rode, others, vary, sort]);

  const ownAt = rows.findIndex((x) => x.own);
  const list = rows.slice(0, shown);

  const head = (
    <div class="selwrap">
      <label class="lbl" for="gear-rider" style={{ marginRight: '8px' }}>Rider</label>
      <select id="gear-rider" class="sel" value={String(riderId)} onChange={(e) => pickRider(Number((e.currentTarget as HTMLSelectElement).value))}>
        {riders.map((x) => <option key={x.id} value={String(x.id)}>{x.name}</option>)}
      </select>
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
    </div>
  );

  const sel = (id: string, label: string, value: string, options: [string, string][], on: (v: string) => void) => (
    <div class="gfield">
      <label class="lbl" for={id}>{label}</label>
      <div class="selwrap">
        <select id={id} class="sel" value={value} onChange={(e) => on((e.currentTarget as HTMLSelectElement).value)}>
          {options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
        </select>
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
      </div>
    </div>
  );

  const color = (x: number, goodWhenUp: boolean) => (Math.abs(x) < 1e-9 || Number.isNaN(x) ? MUTED : (x > 0) === goodWhenUp ? GOOD : BAD);
  const w = (x: number) => (Number.isNaN(x) ? '—' : `${signed(x, 1)} W`);
  const kj = (j: number) => `${signed(j / 1000, 2)} kJ`;

  return (
    <div class="cbg" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <section class="panel cmodal" role="dialog" aria-modal="true" aria-label="Equipment">
        <div class="chead">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={ACCENT} stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="6" cy="16" r="4" /><circle cx="18" cy="16" r="4" /><path d="M6 16l4-8h6l2 8M10 8l2 8h-6M14 5h3" /></svg>
          <span class="ctitle">EQUIPMENT</span>
          {head}
          <button class="minbtn" onClick={onClose} aria-label="Close equipment" style={{ marginLeft: 'auto' }}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button>
        </div>
        {eraNote(physicsEra(race.date)) && <p class="era-note">{eraNote(physicsEra(race.date))}</p>}

        {!ride ? (
          <p class="gnote">No equipment check for {r?.name ?? 'this rider'}: their data is missing or they didn't reach the line.</p>
        ) : (
          <>
            <div>
              <div class="lbl" style={{ marginBottom: '6px' }}>The bike {r?.name} rode</div>
              <div class="gform">
                {sel('gear-frame', 'Frame', rode?.frame ?? '', [['', 'Choose…'], ...FRAMES.map(({ f, name }): [string, string] => [f.slug, name])], (v) => update({ frame: v, stage: FRAMES.find((x) => x.f.slug === v)!.stages.length - 1, wheel: rode?.wheel ?? '' }))}
                {own && sel('gear-stage', 'Upgrades', String(rode!.stage), own.stages.map((_, k): [string, string] => [String(k), k === 0 ? 'None' : `Stage ${k}${k === own.stages.length - 1 ? ' (full)' : ''}`]), (v) => update({ ...rode!, stage: Number(v) }))}
                {own && !own.halo && sel('gear-wheel', 'Wheels', rode!.wheel, [['', `Don't know (${BASE_WHEEL?.name ?? 'baseline'} assumed)`], ...WHEELS.map(({ w: x, name }): [string, string] => [x.slug, name])], (v) => update({ ...rode!, wheel: v }))}
              </div>
            </div>

            <div class="mono gterr">
              {TERRAINS.map((t, i) => <span key={t}>{TERRAIN_WORDS[t]} <b>{fmt.clock(ride.seconds[i])}</b></span>)}
              <span>Hardest moment <b>{fmt.clock(ride.t0 + ride.lowK)}</b>, {(Math.max(0, ride.racedLow) / 1000).toFixed(1)} kJ W′ left</span>
              <span>Into the sprint ({SPRINT_S} s out) <b>{(Math.max(0, ride.racedSprint) / 1000).toFixed(1)} kJ</b></span>
            </div>

            {!own ? (
              <p class="gnote">Choose the frame {r?.name} rode, with its upgrades and wheels: every other road bike then rides this race exactly as {r?.name} did, and the table shows what each would have cost or saved.</p>
            ) : (
              <>
                <div style={{ display: 'flex', gap: '14px', flexWrap: 'wrap' }}>
                  <Choice label="Compare" value={own.halo && vary === 'wheels' ? 'both' : vary} options={own.halo ? VARY.filter((v) => v[0] !== 'wheels') : VARY} onPick={(v) => { setVary(v); setShown(PAGE); }} />
                  {vary !== 'wheels' && <Choice label="Other frames" value={others} options={OTHERS} onPick={setOthers} />}
                  <Choice label="Sort by" value={sort} options={SORTS} onPick={setSort} />
                </div>
                <div class="gtable-wrap">
                  <table class="gtable mono">
                    <thead>
                      <tr>
                        <th>#</th><th class="l">Frame</th><th class="l">Wheels</th><th>Lvl</th><th title="Mean power it would have taken over the race, against as raced">Watts</th>
                        {TERRAINS.map((t) => <th key={t} title={`Mean power ${TERRAIN_WORDS[t].toLowerCase()}, against as raced`}>{TERRAIN_HEAD[t]}</th>)}
                        <th title="W′ left at the hardest moment of the race, against as raced">Hardest</th><th title={`W′ left ${SPRINT_S} s from the line, against as raced`}>Sprint</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...list, ...(ownAt >= shown ? [rows[ownAt]] : [])].map((x) => {
                        const rank = rows.indexOf(x) + 1;
                        return (
                          <tr key={`${x.frame}|${x.stage}|${x.wheel}|${x.own}`} class={x.own ? 'own' : undefined}>
                            <td>{rank}</td>
                            <td class="l">{x.frame}{x.stage ? <span class="gstage"> S{x.stage}</span> : null}{x.own ? <span class="gstage"> · raced</span> : null}</td>
                            <td class="l">{x.wheel}</td>
                            <td>{x.level || '—'}</td>
                            <td style={{ color: color(x.d.watts, false) }}>{w(x.d.watts)}</td>
                            {x.d.terrain.map((v, i) => <td key={i} style={{ color: color(v, false) }}>{w(v)}</td>)}
                            <td style={{ color: color(x.d.low, true) }}>{kj(x.d.low)}</td>
                            <td style={{ color: color(x.d.sprint, true) }}>{kj(x.d.sprint)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                {shown < rows.length && <button class="btn" style={{ alignSelf: 'flex-start' }} onClick={() => setShown(shown + PAGE)}>Show {Math.min(PAGE, rows.length - shown)} more of {rows.length}</button>}
              </>
            )}
            <p class="gnote">
              Every bike rides the race exactly as {r?.name} did: the same speed every second, the same draft. Watts are what each would have taken, against the bike raced (less is green);
              W′ is what that leaves {ride.energyFrom === 'race' ? '(CP and W′ fitted from this race alone) ' : ''}at the hardest moment and into the sprint. Where the rider coasted, a faster bike saves nothing.
              Weight and height don't change these numbers: a bike's drag and weight cost the same watts whoever sits on it.
              Bike data: <a href="https://zwiftinsider.com" target="_blank" rel="noopener">Zwift Insider</a> speed tests ({ZI_DATE}), turned into drag area and weight.
            </p>
          </>
        )}
      </section>
    </div>
  );
}
