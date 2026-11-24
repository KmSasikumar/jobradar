// Radar mark: a radar ring + sweep wedge + centre dot + blip. Used in the
// desktop + mobile headers (white on the header tile) and as the favicon.
export function JobRadarMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.8" />
      <path
        d="M12 12 L12 3.5 A8.5 8.5 0 0 1 20.5 12 Z"
        fill="currentColor"
        className="radar-sweep"
      />
      <circle cx="12" cy="12" r="1.8" fill="currentColor" />
      <circle cx="6.5" cy="8" r="1.2" fill="currentColor" />
    </svg>
  );
}
