import { ZI_FRAMES, ZI_WHEELS, type ZiFrame, type ZiWheel } from './zwiftinsider';

// Zwift Insider's speed tests turned into physics. Each frame (at each upgrade stage) and wheelset
// is given as seconds saved across an hour at 300 W, on the flat and up the Alpe, against the
// Zwift Carbon frame on Zwift 32mm Carbon wheels. That is the speed it reaches in both tests, and
// with the same bike physics as the power correction, two speeds give two numbers: the change in
// drag area and in weight against the baseline. An upgrade stage changes only what it upgrades:
// aero the drag area, weight the weight. A drivetrain upgrade saves about as many seconds on the
// flat as up the Alpe; more power reaching the road would save far more climbing, so in Zwift it
// acts on drag and weight both, and is fitted as both.

const G = 9.81, CRR = 0.004, RHO = 1.2, BIKE_KG = 8;
/** Zwift Insider's test rider and power. */
export const TEST_KG = 75, TEST_CM = 183, TEST_W = 300;
/** The climb test: the Alpe's average grade. */
const ALPE = 0.085;
const HOUR = 3600;

/** Body drag area, m², as the power correction sizes riders (Bassett et al.). */
export const bodyCda = (kg: number, cm: number) => 0.0293 * (cm / 100) ** 0.725 * kg ** 0.425 + 0.0604;

/** A bike against the baseline: drag area, m², and weight, kg. */
export interface Setup { cda: number; kg: number }
export const BASELINE: Setup = { cda: 0, kg: 0 };
export const plus = (a: Setup, b: Setup): Setup => ({ cda: a.cda + b.cda, kg: a.kg + b.kg });

const C0 = bodyCda(TEST_KG, TEST_CM), M0 = TEST_KG + BIKE_KG;
/** Force per kg to go up a grade (and roll), N/kg. */
const slope = (grade: number) => { const th = Math.atan(grade); return G * (Math.sin(th) + CRR * Math.cos(th)); };
/** Steady speed at power p, m/s. */
function speed(p: number, m: number, cda: number, grade: number): number {
  let v = 10;
  for (let i = 0; i < 50; i++) {
    const f = v * (m * slope(grade) + 0.5 * RHO * cda * v * v) - p, df = m * slope(grade) + 1.5 * RHO * cda * v * v;
    v -= f / df;
  }
  return v;
}
const TESTS = [0, ALPE].map((grade) => ({ grade, v0: speed(TEST_W, M0, C0, grade) }));

/** Each test at the speed it was seconds faster per hour: [d power/d cda, d power/d kg, power at setup s minus the test power]. */
function rows(saved: [number, number], s: Setup) {
  return TESTS.map(({ grade, v0 }, i) => {
    const v = (v0 * HOUR) / (HOUR - saved[i]);
    const aero = 0.5 * RHO * v ** 3, mass = v * slope(grade);
    return { aero, mass, gap: (C0 + s.cda) * aero + (M0 + s.kg) * mass - TEST_W };
  });
}

/** Drag area and weight from both tests. */
const fitBoth = (saved: [number, number]): Setup => fitStep(saved, [0, 0], BASELINE, 'both');

/**
 * From `s` (fitted to `before`), the step to `saved`: what was off before stays off. Both: drag
 * area and weight, exactly; one of them: the best fit to both tests (least squares in power).
 */
function fitStep(saved: [number, number], before: [number, number], s: Setup, what: 'cda' | 'kg' | 'both'): Setup {
  const r = rows(saved, s), b = rows(before, s);
  const gap = r.map((x, i) => x.gap - b[i].gap);
  if (what === 'both') {
    const [p, q] = r, det = p.aero * q.mass - p.mass * q.aero;
    return { cda: s.cda + (-gap[0] * q.mass + gap[1] * p.mass) / det, kg: s.kg + (-p.aero * gap[1] + q.aero * gap[0]) / det };
  }
  const d = r.map((x) => (what === 'cda' ? x.aero : x.mass));
  return { ...s, [what]: s[what] - (gap[0] * d[0] + gap[1] * d[1]) / (d[0] ** 2 + d[1] ** 2) };
}

const UPGRADE: Record<string, 'cda' | 'kg' | 'both'> = { aero: 'cda', weight: 'kg', drivetrain: 'both' };

/** A frame's setup at every upgrade stage (stage 0 first). */
export function frameStages(f: ZiFrame): Setup[] {
  const out = [fitBoth(f.stages[0])];
  for (let k = 1; k < f.stages.length; k++) {
    const what = UPGRADE[(f.upgrades[k - 1] ?? '').toLowerCase()];
    out.push(what ? fitStep(f.stages[k], f.stages[k - 1], out[k - 1], what) : out[k - 1]);
  }
  return out;
}

export const wheelSetup = (w: ZiWheel): Setup => fitBoth(w.road);

/** Halo bikes come with their own wheels: their tests are the whole bike. */
export const isHalo = (f: ZiFrame) => /^halo/i.test(f.type ?? '');
/** Frames that race on the road: road bikes and road halo bikes (Zwift's TT bikes don't draft, gravel and MTB are slower on tarmac). */
export const ROAD_FRAMES = ZI_FRAMES.filter((f) => f.type === 'Road' || f.type === 'Halo Road');
/** Road wheels: gravel and MTB wheels go on their own frames. */
export const ROAD_WHEELS = ZI_WHEELS.filter((w) => w.type === 'Road');
/** The baseline wheels, assumed when a rider doesn't know theirs. */
export const BASE_WHEEL = ZI_WHEELS.find((w) => w.slug === 'zwift-32mm-carbon') ?? null;

/** The seconds a setup saves across an hour in both tests, [flat, climb]: the fit run backwards. */
export function secondsSaved(s: Setup): [number, number] {
  return TESTS.map(({ grade, v0 }) => HOUR - (HOUR * v0) / speed(TEST_W, M0 + s.kg, C0 + s.cda, grade)) as [number, number];
}
