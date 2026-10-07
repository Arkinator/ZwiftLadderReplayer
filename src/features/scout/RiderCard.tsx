import * as fmt from '../../ui/kit/format';
import { useRef, useState } from 'preact/hooks';
import { toBlob } from 'html-to-image';
import { type RiderProfile } from '../../kernel/model/types';
import { stripTags } from '../../kernel/ladder/fixture';
import { type LineupRider } from '../../kernel/model/lineup';
import { valueAt } from '../../kernel/ladder/profile';
import { isSmall, SMALL_SAMPLE, type RiderScout, type Stat } from '../../kernel/scout/aggregate';
import { type RaceDigest } from '../../kernel/scout/digest';
import { ALL_ROUNDER_MARGIN, phenotype, type Gender, type Unit } from '../../kernel/scout/phenotype';
import type { Turnout } from '../../kernel/scout/turnout';
import { Info, Warn } from '../../ui/kit/Info';
import { PowerRadar, type RadarScale } from './Radar';
import { RIDING_COLOR, RIDING_INFO, TEAM_COLOR } from '../../ui/kit/theme';
import { TurnoutLine } from './Roster';
import { DAY, cardId, genderOf } from './common';
import { OPENER_TAB, riderLink } from '../../shell/start';

/** The timeline's colours, so a mark means the same in both views. */
export const MARK = { attack: '#FF4D6D', follow: '#C4B5FD', sprint: '#B8F23A', dropped: '#8EA0BA' } as const;

export function RiderCard({ fr, profile: p, s, turnout: to, radarMax, unit, onUnit, loading, onWatch, pairing, toolsSide = 'right', vs }: {
  fr: LineupRider;
  profile: RiderProfile | null;
  s: RiderScout;
  turnout: Turnout | null;
  radarMax: RadarScale;
  unit: Unit;
  onUnit(u: Unit): void;
  loading: boolean;
  onWatch(eventId: number, t: number): void;
  /** In the head to head: this rider and the one paired with them, as Markdown for an AI chat. */
  pairing?: () => string;
  /** The card's outer edge, where its copy tab slides out. */
  toolsSide?: 'left' | 'right';
  /** The opponent paired with this rider, compared with on the rider page. */
  vs?: number | null;
}) {
  const card = useRef<HTMLElement>(null);
  const now = new Date().toISOString();
  const ago90 = new Date(Date.now() - 90 * DAY).toISOString();
  const ftp = p ? valueAt(p.ftp, now) ?? valueAt(p.zftp, now) : null;
  const kg = p ? valueAt(p.weightKg, now) : null;
  const velo = p ? valueAt(p.velo1, now) : null;
  const velo90 = p ? valueAt(p.velo1, ago90) : null;
  const n = s.races.length;
  const a = s.attacks, f = s.follows, sp = s.sprint;
  const name = stripTags(p?.name || fr.name);
  const { gender, known: genderKnown } = genderOf(fr, s);

  return (
    <article ref={card} class="panel scout-card" id={cardId(fr.id)} tabIndex={-1} style={{ '--team': TEAM_COLOR[fr.side] }} aria-label={name}>
      <CardTools card={card} name={name} pairing={pairing} side={toolsSide} />
      <header class="sc-head">
        <div class="cname withlinks"><span class="cname-t">{name}</span><ProfileLinks id={fr.id} name={name} vs={vs} />{fr.guess && <span class="tag" style={{ marginLeft: "8px", verticalAlign: "middle" }} title="Not signed up for this fixture: added from the team's roster as a guess">not signed up</span>}</div>
        <div class="mono dim">{[p?.category && `Cat ${p.category}`, p?.country?.toUpperCase()].filter(Boolean).join(' · ')}</div>
      </header>

      <div class="sc-nums">
        <Num label="FTP" value={ftp ? `${Math.round(ftp)}` : '—'} unit="W" sub={ftp && kg ? `${(ftp / kg).toFixed(2)} W/kg` : undefined} />
        <Num label="Weight" value={kg ? kg.toFixed(1) : '—'} unit="kg" />
        <Num label="vELO" value={velo ? `${Math.round(velo)}` : '—'} sub={velo && velo90 ? `${velo - velo90 >= 0 ? '+' : '−'}${Math.abs(Math.round(velo - velo90))} in 90 d` : undefined} />
        <Num label="Scouted" value={`${n}`} unit={n === 1 ? 'race' : 'races'} sub={n ? `W${s.record.w} L${s.record.l}${s.record.d ? ` D${s.record.d}` : ''}` : undefined}
          warn={n > 0 && n < SMALL_SAMPLE ? `Only ${n} ${n === 1 ? 'race' : 'races'} scouted: read everything on this card as a hint, not a pattern.` : undefined} />
      </div>

      {to && <TurnoutLine t={to} />}

      <PowerProfile fr={fr} gender={gender} genderKnown={genderKnown} scale={radarMax} unit={unit} onUnit={onUnit} />

      {n === 0 ? (
        <p class="hint">{loading ? 'Loading races…' : 'No races with replay data in the chosen window.'}</p>
      ) : (
        <>
          <Sec title="Attacks" info="A surge that answers no group-mate's attack and gets them clear of the group or to its front, or a counter: answering an attack and getting clear of everyone, the attacker included. A hard effort just to keep up doesn't count (see Counters). Sticks: still clear of the group they left 60 s later. Power as % of FTP (or the race estimate).">
            <Line>
              <V s={a.perRace} f={(v) => v.toFixed(1)} /> / race
              <Dot /> sticks <V s={a.stuckPct} f={pct} />
              <Dot /> <V s={a.durS} f={(v) => `${Math.round(v)} s`} />
              <Dot /> <V s={a.wkg} f={(v) => `${v.toFixed(1)} W/kg`} />
              <Dot /> <V s={a.pctRef} f={(v) => `${Math.round(v)} % FTP`} />
              <Dot /> <V s={a.climbPct} f={pct} /> on climbs
            </Line>
            {a.total > 0 && <Where where={a.where} />}
          </Sec>

          <Sec title="Counters" info="Follows: surges within 15 s of an attack from their group that don't get them clear. Goes with: the share of the opponents' attacks out of their group that they followed. Closes: gaps bridged to the group ahead. Hangs on: hard surges inside the group that answer no attack and don't get them clear or to the front, i.e. keeping up with the pace. Chases: surges while alone behind the group they were dropped from.">
            <Line>
              <V s={f.perRace} f={(v) => v.toFixed(1)} /> follows / race
              <Dot /> reacts in <V s={f.latencyS} f={(v) => `${Math.round(v)} s`} />
              <Dot /> goes with <V s={f.responsePct} f={pct} /> of opponents' attacks
              <Dot /> <V s={s.closes.perRace} f={(v) => v.toFixed(1)} /> gap closes / race
            </Line>
            <Line>
              hangs on <V s={s.holds.perRace} f={(v) => v.toFixed(1)} /> / race
              <Dot /> chases <V s={s.chases.perRace} f={(v) => v.toFixed(1)} /> / race
            </Line>
          </Sec>

          <Sec title="Sprint" info="Group sprints at the line with this rider in the group. Jumps: distance to the line where their sprint started. In the wind: distance to the line ridden with no wheel ahead.">
            {sp.n === 0 ? <Line><span class="dim">No group sprints in the scouted races.</span></Line> : (
              <Line>
                won <b class="mono">{sp.won}</b> of <b class="mono">{sp.n}</b> {sp.n < SMALL_SAMPLE && <Warn title="Few sprints" text={`Based on ${sp.n} ${sp.n === 1 ? 'sprint' : 'sprints'}.`} />}
                {sp.forWin ? <> ({sp.forWin} for the win)</> : null}
                <Dot /> jumps <V s={sp.toLineM} f={(v) => `${Math.round(v)} m`} /> out
                <Dot /> peak <V s={sp.peakWkg} f={(v) => `${v.toFixed(1)} W/kg`} />
                <Dot /> <V s={sp.windM} f={(v) => `${Math.round(v)} m`} /> in the wind
              </Line>
            )}
          </Sec>

          <Sec title="Riding" info={`${RIDING_INFO} Dropped: lost the front group for good before the first rider finished.`}>
            <Shares lead={s.style.leadingPct.value ?? 0} shel={s.style.shelteredPct.value ?? 0} solo={s.style.soloPct.value ?? 0} behind={s.style.behindPct.value} />
            <Line>
              dropped in <b class="mono">{s.races.filter((r) => r.dropped).length}</b> of <b class="mono">{n}</b>
              {s.dropped.frac.value !== null && <> <Dot /> typically at <V s={s.dropped.frac} f={(v) => `${Math.round(v * 100)} %`} /> of the race</>}
              <Dot /> avg place <V s={s.avgPos} f={(v) => v.toFixed(1)} />
            </Line>
          </Sec>

          <Sec title="Energy" info="Aerobic / anaerobic: the share of the race's work done at or below threshold (CP, else FTP) and above it, median over races. Smoothness: average power ÷ NP, 100 % is perfectly even. Under pressure: smoothness inside each stretch where the 30 s average was at sweet spot (88 % of FTP) or above for 30 s or more; every stretch counts the same, however long, so one long solo doesn't dominate.">
            <AerobicSplit s={s.energy.anaerobicPct} />
            <Line>
              smoothness <V s={s.energy.smoothPct} f={pct} />
              <Dot /> under pressure <V s={s.energy.pressureSmoothPct} f={pct} />
              {' '}<span class="dim">({s.energy.pressurePerRace.value !== null ? s.energy.pressurePerRace.value.toFixed(1) : '—'} spells / race)</span>
              <Dot /> HR drift <V s={s.energy.driftPct} f={pct} />
              <Dot /> best 5 s <V s={s.power.best5sWkg} f={(v) => `${v.toFixed(1)} W/kg`} />
            </Line>
          </Sec>

          <Pattern races={s.races} onWatch={onWatch} />
        </>
      )}
    </article>
  );
}

/** Card background for the image: the panel's colour without the page behind it. */
const IMAGE_BG = '#070B14';
/** Controls left out of the picture: the copy tab and the unit switch. */
const NOT_IN_IMAGE = ['sc-tools', 'radar-unit'];

/** What came of a copy: which button, whether it worked, and what to say. */
interface Done { key: 'img' | 'md'; ok: boolean; msg: string }

const ICON = { fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': true } as const;
const TICK = <svg width="16" height="16" viewBox="0 0 24 24" {...ICON}><path d="m5 12 5 5 9-10" /></svg>;
const CROSS = <svg width="16" height="16" viewBox="0 0 24 24" {...ICON}><path d="M6 6l12 12M18 6 6 18" /></svg>;

/**
 * Copy buttons on a tab behind the card's outer edge (`side`): a sliver shows, and the tab slides
 * outwards when the card is hovered or a button has focus. A tick or cross on the button says how
 * the copy went.
 */
export function CardTools({ card, name, pairing, side, md: mdWhat = { noun: 'pairing', hint: 'both riders in full, to work out how to win it' } }: {
  card: { current: HTMLElement | null };
  name: string;
  pairing?: () => string;
  /** Behind the card's left or right edge. */
  side: 'left' | 'right';
  /** What the Markdown copy holds, for its labels. */
  md?: { noun: string; hint: string };
}) {
  const [done, setDone] = useState<Done | null>(null);
  const flash = (d: Done) => { setDone(d); setTimeout(() => setDone(null), 2000); };
  const image = () => {
    const el = card.current;
    if (!el) return;
    const png = toBlob(el, { backgroundColor: IMAGE_BG, pixelRatio: 2, filter: (n) => !(n instanceof HTMLElement && NOT_IN_IMAGE.some((c) => n.classList.contains(c))) })
      .then((b) => { if (!b) throw new Error('no image'); return b; });
    // The clipboard takes the promise at once, so Safari still counts it as part of the click.
    navigator.clipboard.write([new ClipboardItem({ 'image/png': png })])
      .then(() => flash({ key: 'img', ok: true, msg: 'Image copied' }))
      .catch(async () => {
        // No image clipboard here: save the picture instead.
        const a = document.createElement('a');
        a.href = URL.createObjectURL(await png);
        a.download = `${name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'rider'}.png`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
        flash({ key: 'img', ok: true, msg: 'Image saved' });
      })
      .catch(() => flash({ key: 'img', ok: false, msg: 'Could not make the image' }));
  };
  const md = () => {
    navigator.clipboard.writeText(pairing!()).then(
      () => flash({ key: 'md', ok: true, msg: `${mdWhat.noun[0].toUpperCase()}${mdWhat.noun.slice(1)} copied` }),
      () => flash({ key: 'md', ok: false, msg: `Could not copy the ${mdWhat.noun}` }),
    );
  };
  const mark = (key: Done['key']) => (done?.key === key ? (done.ok ? TICK : CROSS) : null);
  return (
    <div class={`sc-tools ${side}` + (done ? ' open' : '')}>
      <button class="btn sq" onClick={image} title={done?.key === 'img' ? done.msg : 'Copy this card as an image, to paste into a chat'} aria-label={`Copy ${name}'s card as an image`}>
        {mark('img') ?? <svg width="16" height="16" viewBox="0 0 24 24" {...ICON}><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="10" r="2" /><path d="m21 17-5-5-9 8" /></svg>}
      </button>
      {pairing && (
        <button class="btn sq" onClick={md} title={done?.key === 'md' ? done.msg : `Copy this ${mdWhat.noun} as Markdown for an AI chat: ${mdWhat.hint}`} aria-label={`Copy the ${mdWhat.noun} ${name} as Markdown for an AI chat`}>
          {mark('md') ?? <span class="mono" style={{ fontSize: '10px', fontWeight: 700 }}>MD</span>}
        </button>
      )}
      <span class="sr-only" role="status">{done?.msg ?? ''}</span>
    </div>
  );
}

export function Num({ label, value, unit, sub, warn }: { label: string; value: string; unit?: string; sub?: string; warn?: string }) {
  return (
    <div>
      <div class="sval">{value}{unit && <span class="sunit">{unit}</span>}{warn && <Warn title="Small sample" text={warn} />}</div>
      <div class="slbl">{label}</div>
      {sub && <div class="mono dim" style={{ fontSize: '11px' }}>{sub}</div>}
    </div>
  );
}

export const PHENOTYPE_INFO =
  'The radar shows the bests from the fixture or team page (last 90 days filled, last 30 days dashed) in W/kg or watts. ' +
  'Each spoke runs from zero to the best of any rider on this page at that duration (the number under the spoke), so its length is the power itself: 15 % less power, a 15 % shorter spoke. ' +
  "The type reads the shape, not the level: each best as a percentile of cyclists of the same gender (Cycling Analytics' tables of power meter users at 5 s, 1 min, 5 min and 20 min, the ones ZwiftPower uses, interpolated for 15 s, 30 s and 2 min; in each spoke's hover text), against the population median, compared with the rider's own average. " +
  'As on zwiftracing.app, no duration more than 5 % above the average is an all-rounder; otherwise the strongest names it: ' +
  'sprinter 5–30 s, puncheur 1–2 min, pursuiter 5 min, and at 20 min a climber if light for their power, else a time trialist. ' +
  'Bests from races only show what the rider needed in them, so read it as a guess.';

/** Why a rider's bests aren't the fixture page's own. */
export const BESTS_FROM = {
  races: 'No recent bests on the fixture page: these are the best of their own ladder races in the last 90 (and 30) days.',
  all: 'No recent bests on the fixture page, and no power data from a ladder race in the last 90 days: these are their all-time bests.',
} as const;

/** Rider type and power radar from the fixture or team page's 90 and 30 day bests. */
export function PowerProfile({ fr, gender, genderKnown, scale, unit, onUnit }: {
  fr: LineupRider;
  gender: Gender;
  genderKnown: boolean;
  scale: RadarScale;
  unit: Unit;
  onUnit(u: Unit): void;
}) {
  if (!Object.keys(fr.bests.d90.wkg).length) return null;
  const t = phenotype(fr.bests.d90, gender);
  return (
    <section class="sec">
      <div class="lbl">Power profile<Info title="Power profile" text={PHENOTYPE_INFO} />
        {!genderKnown && <Warn title="Compared with men" text="The rider's gender comes from their replays; until one has loaded, the radar compares with men." />}
      </div>
      {fr.bestsFrom && <div class="mono dim sc-bests-from">{BESTS_FROM[fr.bestsFrom]}</div>}
      {t && (
        <div class="sc-line">
          <span class="ptype">{t.type}</span>{' '}
          {t.type === 'All-rounder' ? (
            <>no duration stands out (best: {t.best.label}, +{Math.round(t.best.abovePct)} %)</>
          ) : (
            <>strongest at <b class="mono">{t.best.label}</b>, {Math.round(t.best.abovePct)} % above their average</>
          )}
          {t.runnerUp && t.runnerUp.behind < ALL_ROUNDER_MARGIN && <span class="dim"> · close to {t.runnerUp.type.toLowerCase()}</span>}
        </div>
      )}
      <PowerRadar d90={fr.bests.d90} d30={fr.bests.d30} gender={gender} color={TEAM_COLOR[fr.side]} scale={scale} unit={unit} onUnit={onUnit} />
      <Form fr={fr} />
    </section>
  );
}

/** Power bests in W/kg from the fixture or team page: last 30 days, 90 days and all time. */
export function Form({ fr }: { fr: LineupRider }) {
  const secs: [number, string][] = [[5, '5 s'], [60, '1 m'], [300, '5 m'], [1200, '20 m']];
  const rows: [string, Record<number, number>][] = [['30 d', fr.bests.d30.wkg], ['90 d', fr.bests.d90.wkg], ['All', fr.bests.all.wkg]];
  if (!Object.keys(fr.bests.all.wkg).length) return null;
  return (
    <table class="sc-form" aria-label="Power bests, W/kg">
      <thead><tr><th class="lbl">W/kg</th>{secs.map(([, l]) => <th key={l} class="lbl">{l}</th>)}</tr></thead>
      <tbody>
        {rows.map(([l, b]) => (
          <tr key={l}>
            <th class="lbl">{l}</th>
            {secs.map(([s]) => <td key={s} class="mono" style={l === '30 d' && b[s] && fr.bests.d90.wkg[s] && b[s] >= fr.bests.d90.wkg[s] ? { color: '#fff' } : undefined}>{b[s]?.toFixed(2) ?? '—'}</td>)}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function Sec({ title, info, children }: { title: string; info: string; children: preact.ComponentChildren }) {
  return (
    <section class="sec">
      <div class="lbl">{title}<Info title={title} text={info} /></div>
      {children}
    </section>
  );
}

export function Line({ children }: { children: preact.ComponentChildren }) {
  return <div class="sc-line">{children}</div>;
}

export function Dot() {
  return <span class="dim"> · </span>;
}

export const pct = (v: number) => `${Math.round(v)} %`;

export const SAMPLE_WORD: Record<Stat['of'], [string, string]> = {
  races: ['race', 'races'], attacks: ['attack', 'attacks'], follows: ['follow', 'follows'], sprints: ['sprint', 'sprints'], chances: ['attack seen', 'attacks seen'], drops: ['race dropped', 'races dropped'], spells: ['pressure spell', 'pressure spells'],
};

/**
 * A value, with a (!) when it rests on few attacks, sprints and the like. Too few races is flagged
 * once, on the card, rather than on every number.
 */
export function V({ s, f }: { s: Stat; f(v: number): string }) {
  if (s.value === null) return <b class="mono dim">—</b>;
  const [one, many] = SAMPLE_WORD[s.of];
  return (
    <>
      <b class="mono">{f(s.value)}</b>
      {isSmall(s) && s.of !== 'races' && <Warn title="Small sample" text={`Based on ${s.n} ${s.n === 1 ? one : many}: read it as a hint, not a pattern.`} />}
    </>
  );
}

/** Attacks by where in the race: thirds, plus the last 10 %. */
export function Where({ where }: { where: [number, number, number, number] }) {
  const labels = ['Early', 'Middle', 'Late', 'Final 10 %'];
  const max = Math.max(1, ...where);
  return (
    <div class="sc-where" aria-label={labels.map((l, k) => `${l}: ${where[k]}`).join(', ')}>
      {where.map((v, k) => (
        <div key={k}>
          <div class="sc-bar"><i style={{ height: `${(v / max) * 100}%` }} /></div>
          <div class="lbl" style={{ fontSize: '9px' }}>{labels[k]} <span class="mono">{v}</span></div>
        </div>
      ))}
    </div>
  );
}

/** Work below and above threshold as one bar. */
export function AerobicSplit({ s }: { s: Stat }) {
  if (s.value === null) return <Line>aerobic / anaerobic <b class="mono dim">—</b></Line>;
  const ana = s.value, aer = 100 - ana;
  return (
    <div class="sc-shares" aria-label={`Aerobic ${Math.round(aer)} %, anaerobic ${Math.round(ana)} %`}>
      <div class="sc-bar">
        <i style={{ width: `${aer}%`, background: '#7FE3FF' }} />
        <i style={{ width: `${ana}%`, background: '#FF8DA1' }} />
      </div>
      <div class="mono dim" style={{ fontSize: '11px' }}>
        <span style={{ color: '#7FE3FF' }}>■</span> aerobic {Math.round(aer)} % <span style={{ color: '#FF8DA1' }}>■</span> anaerobic {Math.round(ana)} %
      </div>
    </div>
  );
}

export function Shares({ lead, shel, solo, behind }: { lead: number; shel: number; solo: number; behind: number | null }) {
  const wind = Math.max(0, 100 - lead - shel - solo);
  const parts: [string, number, string][] = [['leading', lead, RIDING_COLOR.leading], ['on a wheel', shel, RIDING_COLOR.sheltered], ['solo', solo, RIDING_COLOR.solo], ['in the wind', wind, RIDING_COLOR.wind]];
  return (
    <div class="sc-shares" aria-label={parts.map(([l, v]) => `${l} ${Math.round(v)} %`).join(', ')}>
      <div class="sc-bar">{parts.map(([l, v, c]) => <i key={l} style={{ width: `${v}%`, background: c }} />)}</div>
      <div class="mono dim" style={{ fontSize: '11px' }}>
        {parts.map(([l, v, c]) => <span key={l} style={{ whiteSpace: 'nowrap' }}><span style={{ color: c }}>■</span> {l} {Math.round(v)} % </span>)}
      </div>
      {behind !== null && <Behind pct={behind} />}
    </div>
  );
}

/** Where they were: the share of the race distance behind the front group, as a thin bar from the finish backwards. */
export function Behind({ pct }: { pct: number }) {
  return (
    <div class="sc-behind" aria-label={`Behind the front group ${Math.round(pct)} % of the race distance`}>
      <div class="sc-behind-bar"><i style={{ width: `${pct}%` }} /></div>
      <span class="mono dim">behind the front group <b>{Math.round(pct)} %</b> of the race</span>
    </div>
  );
}

const PATTERN_INFO = 'One line per scouted race. ▲ attack, ● follow, ◆ sprint, ✕ dropped from the front group. Click a mark to watch that moment in the replay.';

/** The races, folded away until opened: one line per race, start to finish, with a mark per attack, follow, sprint and drop. Marks open the replay there. */
export function Pattern({ races, onWatch }: { races: RaceDigest[]; onWatch(eventId: number, t: number): void }) {
  return (
    <RacesFold n={races.length}>
      <RaceLines races={races} onWatch={onWatch} />
    </RacesFold>
  );
}

/** The races section as a fold, closed at first; `n` races in its title. */
export function RacesFold({ n, children }: { n: number; children: preact.ComponentChildren }) {
  return (
    <details class="sec sc-fold">
      <summary class="lbl">
        <svg class="sc-fold-chev" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
        Races · start → finish <span class="mono dim">{n}</span><Info title="Race pattern" text={PATTERN_INFO} />
      </summary>
      <div class="sc-legend mono dim">
        <span style={{ color: MARK.attack }}>▲</span> attack <span style={{ color: MARK.follow }}>●</span> follow <span style={{ color: MARK.sprint }}>◆</span> sprint <span style={{ color: MARK.dropped }}>✕</span> dropped
      </div>
      {children}
    </details>
  );
}

/** One line per race, start to finish. */
export function RaceLines({ races, onWatch }: { races: RaceDigest[]; onWatch(eventId: number, t: number): void }) {
  return (
    <>
        {races.map((r) => {
          const marks: { frac: number; t: number; kind: keyof typeof MARK; label: string }[] = [
            ...r.attacks.map((x) => ({ frac: x.frac, t: x.t, kind: 'attack' as const, label: `Attack at ${fmt.clock(x.t)}, ${x.durS} s` })),
            ...r.follows.map((x) => ({ frac: x.frac, t: x.t, kind: 'follow' as const, label: `Follow at ${fmt.clock(x.t)}` })),
            ...(r.sprint && r.sprint.t !== null ? [{ frac: Math.max(0, 1 - (r.sprint.toLineM ?? 0) / r.distanceM), t: r.sprint.t, kind: 'sprint' as const, label: `Sprint from ${r.sprint.toLineM} m, ${r.sprint.place} of ${r.sprint.groupSize}` }] : []),
            ...(r.dropped ? [{ frac: r.dropped.frac, t: r.dropped.t, kind: 'dropped' as const, label: `Dropped at ${fmt.clock(r.dropped.t)}` }] : []),
          ];
          const pos = r.dq ? 'DQ' : r.finishPos ? `${r.finishPos}/${r.finishers}` : 'DNF';
          return (
            <div key={r.eventId} class="sc-race">
              <div class="sc-race-l mono" title={`${r.team} vs ${r.opponent} · ${fmt.date(r.date)}`}>
                <span class="dim">{r.date.slice(5, 10).replace('-', '/')}</span>{' '}
                <span style={{ color: r.result === 'W' ? '#5BD08A' : r.result === 'L' ? '#FF6B81' : undefined }}>{r.result}</span>{' '}
                {pos}
              </div>
              <div class="sc-lane">
                {marks.map((m, k) => (
                  <button key={k} class={'sc-mark ' + m.kind} style={{ left: `${m.frac * 100}%`, color: MARK[m.kind] }} onClick={() => onWatch(r.eventId, m.t)} aria-label={`${m.label} vs ${r.opponent}: watch`} title={`${m.label} vs ${r.opponent}: watch`}>
                    {m.kind === 'attack' ? '▲' : m.kind === 'follow' ? '●' : m.kind === 'sprint' ? '◆' : '✕'}
                  </button>
                ))}
              </div>
              <button class="linkbtn" onClick={() => onWatch(r.eventId, 0)} aria-label={`Watch the race vs ${r.opponent}`}>Watch</button>
            </div>
          );
        })}
    </>
  );
}

/** The rider's own page in a new tab, compared with `vs` if given. */
export function RiderPageLink({ id, name, vs, extra }: { id: number; name: string; vs?: number | null; extra?: Record<string, string> }) {
  return (
    <a class="extlink rider" href={riderLink(id, vs, extra)} {...OPENER_TAB} title={`${name}'s rider profile: form, power and how they race`} aria-label={`${name}'s rider profile`}>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <circle cx="12" cy="8" r="4" />
        <path d="M4.5 21c1-4 4-6 7.5-6s6.5 2 7.5 6" />
      </svg>
    </a>
  );
}

/** The rider's own page and the rider on Zwift Racing and ZwiftPower, all by Zwift id: small buttons with the sites' marks redrawn in this page's style. */
export function ProfileLinks({ id, name, vs, riderPage = true }: { id: number; name: string; vs?: number | null; riderPage?: boolean }) {
  return (
    <span class="sc-links">
      {riderPage && <RiderPageLink id={id} name={name} vs={vs} />}
      <a class="extlink zr" href={`https://www.zwiftracing.app/riders/${id}`} target="_blank" rel="noopener" title={`${name} on Zwift Racing`} aria-label={`${name} on Zwift Racing`}>
        <svg width="18" height="14" viewBox="0 0 18 14" aria-hidden="true">
          <rect x="0.75" y="0.75" width="16.5" height="12.5" rx="2" fill="none" stroke="currentColor" stroke-width="1.5" />
          <text x="9" y="10.2" text-anchor="middle" font-family="'Chakra Petch', sans-serif" font-weight="700" font-size="8.5" letter-spacing=".5" fill="currentColor">ZR</text>
        </svg>
      </a>
      <a class="extlink zp" href={`https://zwiftpower.com/profile.php?z=${id}`} target="_blank" rel="noopener" title={`${name} on ZwiftPower`} aria-label={`${name} on ZwiftPower`}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true">
          <path d="M4.2 17.5a9 9 0 1 1 15.6 0" />
          <path d="M12 13.5l4.5-5" />
          <circle cx="12" cy="13.5" r="1.6" fill="currentColor" stroke="none" />
        </svg>
      </a>
    </span>
  );
}
