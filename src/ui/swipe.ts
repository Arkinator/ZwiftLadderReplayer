// Horizontal swipe on touch screens: a quick, mostly sideways finger movement. Mouse and pen are
// left alone, as are vertical scrolls.

const MIN_PX = 50;
const MAX_MS = 700;
/** Sideways must beat up/down by this factor. */
const RATIO = 1.5;

export interface SwipeHandlers {
  onTouchStart(e: TouchEvent): void;
  onTouchEnd(e: TouchEvent): void;
}

/** Touch handlers to spread onto an element; `left` and `right` are the finger's direction. */
export function swipe(on: { left?(): void; right?(): void }): SwipeHandlers {
  let start: { x: number; y: number; t: number } | null = null;
  return {
    onTouchStart(e) {
      start = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY, t: e.timeStamp } : null;
    },
    onTouchEnd(e) {
      if (!start || e.changedTouches.length !== 1) return;
      const dx = e.changedTouches[0].clientX - start.x, dy = e.changedTouches[0].clientY - start.y;
      const quick = e.timeStamp - start.t <= MAX_MS;
      start = null;
      if (!quick || Math.abs(dx) < MIN_PX || Math.abs(dx) < Math.abs(dy) * RATIO) return;
      (dx < 0 ? on.left : on.right)?.();
    },
  };
}
