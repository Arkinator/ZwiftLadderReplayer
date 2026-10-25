import { useEffect, useRef, useState } from 'preact/hooks';
import type { RaceCourse } from '../../kernel/scout/course';
import type { RouteRecord } from '../../kernel/scout/history';
import type { RouteMeta } from '../../kernel/zwift/routeData';
import * as fmt from '../../ui/kit/format';

// The fixture's route in the scouting header, with a card about it on hover (or focus, or a tap):
// the race's own profile with its laps, climbs, KOMs and sprints, its distance and climbing, the
// teams' record on it, and links to ZwiftInsider and the like.

export interface RouteTeam {
  name: string;
  color: string;
  record: RouteRecord;
}

const CLOSE_MS = 180;
const W = 360, H = 96, PAD_T = 8, PAD_B = 16;

const km = (v: number) => `${v < 10 ? v.toFixed(1) : v.toFixed(v < 100 ? 1 : 0)} km`;
const cap = (s: string) => s.charAt(0) + s.slice(1).toLowerCase();

export function RouteName({ name, world, meta, course, distanceM, laps, powerups, teams }: {
  name: string;
  world: string | null;
  meta: RouteMeta | null;
  /** null while loading, or where the ladder's route data can't be had. */
  course: RaceCourse | null;
  distanceM: number | null;
  laps: number | null;
  powerups: string[];
  teams: RouteTeam[];
}) {
  const [open, setOpen] = useState(false);
  const timer = useRef<number>(0);
  const wrap = useRef<HTMLSpanElement>(null);
  const show = () => { clearTimeout(timer.current); setOpen(true); };
  const hide = () => { clearTimeout(timer.current); timer.current = window.setTimeout(() => setOpen(false), CLOSE_MS); };
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    const onDown = (e: PointerEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onDown);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('pointerdown', onDown); };
  }, [open]);
  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <span ref={wrap} class="route-wrap" onMouseEnter={show} onMouseLeave={hide}
      onFocusIn={show} onFocusOut={(e) => { if (!wrap.current?.contains(e.relatedTarget as Node)) hide(); }}>
      <button type="button" class="route-name" aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen(!open)}>{name}</button>
      {open && <RouteCard name={name} world={world} meta={meta} course={course} distanceM={distanceM} laps={laps} powerups={powerups} teams={teams} />}
    </span>
  );
}

function RouteCard({ name, world, meta, course, distanceM, laps, powerups, teams }: Parameters<typeof RouteName>[0]) {
  // Without the ladder's route data: the race worked out from zwift-data's lap.
  const lapKm = course?.lapKm ?? meta?.distanceKm ?? null;
  const leadInKm = course?.leadInKm ?? meta?.leadInKm ?? 0;
  const totalKm = course?.distanceKm ?? (distanceM ? distanceM / 1000 : laps && lapKm ? leadInKm + laps * lapKm : null);
  const lapsDone = course ? { whole: course.laps, part: course.partialKm } : totalKm && lapKm ? { whole: Math.floor((totalKm - leadInKm) / lapKm + 0.01), part: 0 } : null;
  if (!course && lapsDone && totalKm && lapKm) lapsDone.part = Math.max(0, totalKm - leadInKm - lapsDone.whole * lapKm);
  const climb = course?.climbM ?? (meta?.elevationM != null && lapsDone && lapKm ? Math.round((meta.leadInElevationM ?? 0) + meta.elevationM * (lapsDone.whole + lapsDone.part / lapKm)) : null);
  const lapsText = lapsDone && (lapsDone.part < 0.05 ? `${lapsDone.whole}` : lapsDone.whole ? `${lapsDone.whole} + ${km(lapsDone.part)}` : km(lapsDone.part));
  const links = meta?.links ?? {};
  const segs = meta?.segments.filter((s) => s.type !== 'segment') ?? [];

  return (
    <div class="route-card" role="dialog" aria-label={`The route: ${name}`}>
      <div class="route-head">
        <div class="lbl">Route{world ? ` · ${world}` : ''}</div>
        <div class="route-title">{name}</div>
        {(meta?.eventOnly || meta?.levelLocked) && (
          <div class="route-tags">{meta.eventOnly && <span>Event only</span>}{meta.levelLocked && <span>Level locked</span>}</div>
        )}
      </div>
      <div class="route-stats">
        <Stat k="Race" v={totalKm ? km(totalKm) : '—'} />
        <Stat k="Climbing" v={climb != null ? `${climb} m` : '—'} />
        <Stat k="Laps" v={lapsText || '—'} />
        <Stat k="Lead-in" v={km(leadInKm)} />
      </div>
      {course ? <Profile c={course} meta={meta} /> : <p class="route-none">No profile: the ladder's route data loads with the bookmarklet.</p>}
      <dl class="route-rows">
        {lapKm != null && <Row k="One lap" v={`${km(lapKm)}${meta?.elevationM != null ? ` · ${meta.elevationM} m up` : ''}`} />}
        {course?.steepest && <Row k="Steepest 200 m" v={`${course.steepest.grade.toFixed(1)} % at km ${course.steepest.atKm.toFixed(1)}`} />}
        {course && course.climbs.length > 0 && (
          <Row k={course.climbs.length === 1 ? 'Climb' : 'Climbs'} v={[...course.climbs].sort((a, b) => b.gain - a.gain).slice(0, 3)
            .map((c) => `${km(c.toKm - c.fromKm)} at ${c.grade.toFixed(1)} % (km ${c.fromKm.toFixed(1)})`).join(' · ')} />
        )}
        {segs.some((s) => s.type === 'climb') && <Row k="KOMs" v={[...new Set(segs.filter((s) => s.type === 'climb').map((s) => s.name))].join(' · ')} />}
        {segs.some((s) => s.type === 'sprint') && <Row k="Sprints" v={[...new Set(segs.filter((s) => s.type === 'sprint').map((s) => s.name))].join(' · ')} />}
        {powerups.length > 0 && <Row k="Power-ups" v={powerups.map(cap).join(' · ')} />}
      </dl>
      {teams.length > 0 && (
        <div class="route-teams">
          <div class="lbl">Here before</div>
          {teams.map((t) => (
            <div key={t.name} class="route-team">
              <b style={{ color: t.color }}>{t.name}</b>
              <span class="mono">{t.record.races ? `${t.record.races} ${t.record.races === 1 ? 'race' : 'races'} · ${t.record.won} W ${t.record.lost} L${t.record.last ? ` · last ${fmt.date(t.record.last)}` : ''}` : 'no races found'}</span>
            </div>
          ))}
          <div class="route-k">from the scouted riders' ladder races</div>
        </div>
      )}
      {(links.zwiftInsider || links.whatsOnZwift || links.strava) && (
        <div class="route-links">
          {links.zwiftInsider && <a class="btn sm primary" href={links.zwiftInsider} target="_blank" rel="noopener">ZwiftInsider ↗</a>}
          {links.whatsOnZwift && <a class="btn sm" href={links.whatsOnZwift} target="_blank" rel="noopener">What's on Zwift ↗</a>}
          {links.strava && <a class="btn sm" href={links.strava} target="_blank" rel="noopener">Strava ↗</a>}
        </div>
      )}
    </div>
  );
}

const Stat = ({ k, v }: { k: string; v: string }) => <div class="route-stat"><span class="lbl">{k}</span><b class="mono">{v}</b></div>;
const Row = ({ k, v }: { k: string; v: string }) => <div><dt>{k}</dt><dd>{v}</dd></div>;

/** The race's profile: laps marked, climbs shaded, KOMs and sprints as bars below; a readout where the pointer is. */
function Profile({ c, meta }: { c: RaceCourse; meta: RouteMeta | null }) {
  const [at, setAt] = useState<number | null>(null);
  const lo = Math.min(...c.alt), hi = Math.max(...c.alt);
  // At least 40 m top to bottom, so a flat route doesn't look like a mountain.
  const span = Math.max(hi - lo, 40);
  const x = (k: number) => (k / c.distanceKm) * W;
  const y = (a: number) => PAD_T + (1 - (a - lo) / span) * (H - PAD_T - PAD_B);
  const line = c.km.map((k, i) => `${i ? 'L' : 'M'}${x(k).toFixed(1)},${y(c.alt[i]).toFixed(1)}`).join('');
  const lapLines = Array.from({ length: c.laps + (c.partialKm > 0.05 ? 1 : 0) }, (_, i) => c.leadInKm + i * c.lapKm).filter((k) => k > 0.05 && k < c.distanceKm - 0.05);
  // zwift-data's KOMs and sprints, once per lap the race rides through them.
  const marks = (meta?.segments ?? []).filter((s) => s.type !== 'segment').flatMap((s) =>
    Array.from({ length: c.laps + 1 }, (_, l) => ({ ...s, from: c.leadInKm + l * c.lapKm + s.fromKm, to: c.leadInKm + l * c.lapKm + s.toKm })).filter((m) => m.from < c.distanceKm));
  const i = at === null ? -1 : Math.min(c.km.length - 1, Math.max(0, Math.round((at / W) * (c.km.length - 1))));
  const grade = i < 0 ? 0 : ((c.alt[Math.min(i + 2, c.alt.length - 1)] - c.alt[Math.max(i - 2, 0)]) / Math.max(1e-6, (c.km[Math.min(i + 2, c.km.length - 1)] - c.km[Math.max(i - 2, 0)]) * 1000)) * 100;
  const ticks = Array.from({ length: Math.floor(c.distanceKm / (c.distanceKm > 40 ? 10 : 5)) }, (_, k) => (k + 1) * (c.distanceKm > 40 ? 10 : 5)).filter((k) => k < c.distanceKm - 1);

  return (
    <div class="route-prof">
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={`Profile: ${km(c.distanceKm)}, ${c.climbM} m of climbing, from ${Math.round(lo)} to ${Math.round(hi)} m`}
        onPointerMove={(e) => { const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect(); setAt(((e.clientX - r.left) / r.width) * W); }}
        onPointerLeave={() => setAt(null)}>
        <defs>
          <linearGradient id="route-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="#3FD7FF" stop-opacity=".45" />
            <stop offset="1" stop-color="#3FD7FF" stop-opacity=".03" />
          </linearGradient>
        </defs>
        {c.climbs.map((cl) => <rect key={cl.fromKm} x={x(cl.fromKm)} y={PAD_T} width={Math.max(1, x(cl.toKm) - x(cl.fromKm))} height={H - PAD_T - PAD_B} fill="rgba(252,103,25,.12)" />)}
        <path d={`${line}L${W},${H - PAD_B}L0,${H - PAD_B}Z`} fill="url(#route-fill)" />
        <path d={line} fill="none" stroke="#3FD7FF" stroke-width="1.6" stroke-linejoin="round" />
        {lapLines.map((k, n) => (
          <g key={k}>
            <line x1={x(k)} x2={x(k)} y1={PAD_T - 4} y2={H - PAD_B} stroke="rgba(230,238,248,.35)" stroke-dasharray="2 3" />
            <text x={x(k) + 3} y={PAD_T + 2} class="route-ax">{`L${n + (c.leadInKm > 0.05 ? 1 : 2)}`}</text>
          </g>
        ))}
        {marks.map((m) => <rect key={`${m.name}-${m.from}`} x={x(m.from)} y={H - PAD_B + 2} width={Math.max(2, x(Math.min(m.to, c.distanceKm)) - x(m.from))} height="4" rx="1" fill={m.type === 'climb' ? '#FC6719' : '#3DDC84'}><title>{`${m.type === 'climb' ? 'KOM' : 'Sprint'}: ${m.name}, km ${m.from.toFixed(1)}`}</title></rect>)}
        {ticks.map((k) => <text key={k} x={x(k)} y={H - 1} class="route-ax" text-anchor="middle">{k}</text>)}
        <text x="2" y={H - 1} class="route-ax">km</text>
        {i >= 0 && (
          <g>
            <line x1={x(c.km[i])} x2={x(c.km[i])} y1={PAD_T} y2={H - PAD_B} stroke="#fff" stroke-opacity=".6" />
            <circle cx={x(c.km[i])} cy={y(c.alt[i])} r="3" fill="#fff" />
          </g>
        )}
      </svg>
      <div class="route-read mono">
        {i >= 0
          ? <>km <b>{c.km[i].toFixed(1)}</b> · <b>{Math.round(c.alt[i])}</b> m · <b style={{ color: grade >= 4 ? '#FC6719' : undefined }}>{grade.toFixed(1)} %</b></>
          : <>{Math.round(lo)}–{Math.round(hi)} m · <i class="route-key k" /> KOM <i class="route-key s" /> sprint <i class="route-key c" /> climb</>}
      </div>
    </div>
  );
}
