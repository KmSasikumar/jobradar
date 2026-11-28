// Radar mark: outer + inner rings, a sweeping beam, centre dot and two blips.
// Used in the desktop + mobile headers (white on the header tile) and as the favicon.
export function JobRadarMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.8" />
      <circle cx="12" cy="12" r="5" stroke="currentColor" strokeWidth="1.1" opacity="0.45" />
      <path
        d="M12 12 L12 3.5 A8.5 8.5 0 0 1 19.36 7.75 Z"
        fill="currentColor"
        opacity="0.9"
        className="radar-sweep"
      />
      <circle cx="12" cy="12" r="2" fill="currentColor" />
      <circle cx="6.5" cy="8" r="1.3" fill="currentColor" />
      <circle cx="17.5" cy="15.5" r="1" fill="currentColor" opacity="0.65" />
    </svg>
  );
}
