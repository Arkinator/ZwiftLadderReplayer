import { useEffect, useState } from 'preact/hooks';

// Small (i) markers with an explanation on hover or keyboard focus. The text renders in one
// shared layer at the app root: the panels use backdrop blur, which would clip anything
// positioned inside them.

interface Tip {
  title: string;
  text: string;
  x: number;
  y: number;
  below: boolean;
  /** A colour for the title and edge, and rows of label and value under the text. */
  color?: string;
  rows?: [string, string][];
}

/** What a hint shows: the title, its text, and optionally a colour and rows of values. */
export type TipContent = Pick<Tip, 'title' | 'text' | 'color' | 'rows'>;

const EVENT = 'zra-tip';

export function Info({ title, text }: { title: string; text: string }) {
  return <TipMark title={title} text={text} cls="info" label="i" />;
}

/** A (!) marker: a number to read with care, e.g. one resting on a small sample. */
export function Warn({ title, text }: { title: string; text: string }) {
  return <TipMark title={title} text={text} cls="info warn" label="!" />;
}

/** Event handlers that show `content` as a hint at the element (hover or keyboard focus) and hide it again. */
export function tipHandlers(content: TipContent) {
  const show = (e: Event) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const below = r.top < 200;
    window.dispatchEvent(new CustomEvent<Tip>(EVENT, { detail: { ...content, x: r.left + r.width / 2, y: below ? r.bottom + 8 : r.top - 8, below } }));
  };
  const hide = () => window.dispatchEvent(new CustomEvent<Tip | null>(EVENT, { detail: null }));
  return { onMouseEnter: show, onFocus: show, onMouseLeave: hide, onBlur: hide };
}

function TipMark({ title, text, cls, label }: { title: string; text: string; cls: string; label: string }) {
  const show = (e: Event) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const below = r.top < 160;
    window.dispatchEvent(new CustomEvent<Tip>(EVENT, { detail: { title, text, x: r.left + r.width / 2, y: below ? r.bottom + 8 : r.top - 8, below } }));
  };
  const hide = () => window.dispatchEvent(new CustomEvent<Tip | null>(EVENT, { detail: null }));
  return (
    <button
      type="button"
      class={cls}
      aria-label={`${label === '!' ? 'Note' : 'About'} ${title}: ${text}`}
      onMouseEnter={show}
      onFocus={show}
      onMouseLeave={hide}
      onBlur={hide}
      onClick={(e) => { e.stopPropagation(); show(e); }}
    >
      {label}
    </button>
  );
}

const TIP_W = 280;

export function TooltipLayer() {
  const [tip, setTip] = useState<Tip | null>(null);
  useEffect(() => {
    const on = (e: Event) => setTip((e as CustomEvent<Tip | null>).detail);
    const off = (e: KeyboardEvent) => { if (e.key === 'Escape') setTip(null); };
    window.addEventListener(EVENT, on);
    window.addEventListener('keydown', off);
    return () => { window.removeEventListener(EVENT, on); window.removeEventListener('keydown', off); };
  }, []);
  if (!tip) return null;
  const left = Math.max(8, Math.min(window.innerWidth - TIP_W - 8, tip.x - TIP_W / 2));
  return (
    <div class="tip" role="tooltip" style={{ left: `${left}px`, width: `${TIP_W}px`, ...(tip.below ? { top: `${tip.y}px` } : { bottom: `${window.innerHeight - tip.y}px` }), ...(tip.color ? { borderColor: tip.color, borderTopWidth: '3px' } : {}) }}>
      <div class="tip-title" style={tip.color ? { color: tip.color } : undefined}>{tip.title}</div>
      <div class="tip-text">{tip.text}</div>
      {tip.rows && (
        <dl class="tip-rows">
          {tip.rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd class="mono">{v}</dd></div>)}
        </dl>
      )}
    </div>
  );
}

/** The explanations, in one place so the wording stays consistent. */
export const INFO = {
  smoothness: 'Average power ÷ Normalized Power (NP), as a percentage. 100 % is perfectly even power; surges pull it down. Mirrored around 1, so NP at half or at twice the average both read 50 %. It is the inverse of the Variability Index (VI = NP ÷ average): time trials and steady road races sit around 94–100 % (VI 1.00–1.06), criteriums and hilly races 67–90 % (VI 1.1–1.5).',
  smoothness30: 'Smoothness over the last 30 s: average power ÷ NP, with NP\'s rolling average (10 s) kept inside the window. 100 % is perfectly even; a kick or surge pulls it down. Over short windows NP can fall below the average right after a kick; the ratio is then mirrored (average twice NP reads 50 %), never capped at 100 %.',
  np: 'Normalized Power: the power that would have cost the same physiologically if ridden perfectly evenly. A 30 s rolling average, raised to the 4th power, averaged, then the 4th root. Surges weigh more than steady riding.',
  wprime: 'W′ (W prime): the energy a rider can spend above their Critical Power (CP) before they have to ease off. It drains above CP and refills below it. Estimated from this race and the rider\'s recent race history; CP is set so the hardest moment of the race just empties it.',
  effort: 'Effort battery: a tank on the rider\'s scouted Critical Power (CP) and W′. It drains with the work done above CP and refills fast below it: half of a drain is back in about 26 s of easier riding, so it shows the hard efforts of the last minute or two, not the whole race. It reads high (full about a third of the time) and is not a prediction of being dropped or blowing up: riders often blow up with it well above 0. The tank\'s refill and the CP and W′ scaling are the same for every rider (fitted on the Ladder races); only the scouted CP and W′ are the rider\'s. An exploratory model, shown only when switched on.',
  leading: 'Share of racing time spent first in a group of two or more: on the front, setting the pace and taking the wind for the riders behind.',
  sheltered: 'Share of racing time on a wheel: in a group with a rider ahead within 6 m, saving energy in their draft.',
  aerobic: 'Work done at or below the rider\'s threshold (W′ model CP, else FTP), per kg of body weight. The sustainable part of the effort.',
  anaerobic: 'Work done above the threshold (W′ model CP, else FTP), per kg of body weight. This is what drains W′: the attacks, kicks and hard climbs.',
  attacks: 'Attacks / follows. A surge within 15 s after a group-mate\'s attack follows it, or counters it if the rider gets clear (counters count as attacks here). Any other surge is an attack only if the rider gets clear of the group or to its front; otherwise it is hanging on to the pace. Surges while dropped are chases. Sprints to the line count separately.',
  wmin: 'The lowest point of the W′ balance in the race (model). The model sets CP so the hardest moment empties W′, so this is usually 0 %; when it happened is the telling part.',
  zone: 'Power zone from FTP, Zwift colours: Z1 < 60 %, Z2 < 76 %, Z3 < 90 %, Z4 < 105 %, Z5 < 119 %, Z6 above.',
  jumped: 'Distance to the line where the rider\'s sprint started: the effort they held to the line. An attack held to the line counts as the sprint.',
  intoWind: 'Distance to the line from where the rider had no wheel within 6 m ahead, up to the line. "On a wheel" = still sheltered when crossing it.',
} as const;
