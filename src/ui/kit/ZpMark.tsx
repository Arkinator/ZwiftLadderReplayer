// ZwiftPower's mark redrawn in the page's style (a gauge), for links to it; with a magnifying glass
// over it for the scouting page's button that looks the riders up there.

/** The gauge: ZwiftPower's mark. */
export function ZpMark({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true">
      <path d="M4.2 17.5a9 9 0 1 1 15.6 0" />
      <path d="M12 13.5l4.5-5" />
      <circle cx="12" cy="13.5" r="1.6" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** The gauge with a magnifying glass over its lower right: the riders looked up on ZwiftPower. */
export function ZpSearchMark({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke-linecap="round" aria-hidden="true">
      <g stroke="var(--accent)" stroke-width="2.2">
        <path d="M2.6 15.5a8.2 8.2 0 1 1 14.2-6.8" />
        <path d="M10.8 11.8l4-4.4" />
      </g>
      <circle cx="10.8" cy="11.8" r="1.5" fill="var(--accent)" />
      {/* The glass, ringed in the button's ground so it stands off the gauge. */}
      <circle cx="16" cy="16" r="4.6" stroke="var(--zp-glass-ground, #0C1322)" stroke-width="4" />
      <g stroke="currentColor" stroke-width="2">
        <circle cx="16" cy="16" r="4.6" />
        <path d="M19.4 19.4l3.1 3.1" />
      </g>
    </svg>
  );
}
