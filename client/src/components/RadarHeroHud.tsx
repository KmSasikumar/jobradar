import { MapPin, Navigation } from 'lucide-react';

export interface RadarHeroHudProps {
  activeLoops: number;
  responseRate: number;
  walkinsCount: number;
  walkinsRefreshing: boolean;
  homeCity: string;
  nextUrgentLabel?: string;
  onOpenWalkins: () => void;
  onOpenNearby: () => void;
}

export function RadarHeroHud({
  activeLoops,
  responseRate,
  walkinsCount,
  walkinsRefreshing,
  homeCity,
  nextUrgentLabel,
  onOpenWalkins,
  onOpenNearby,
}: RadarHeroHudProps) {
  const cityLabel = homeCity || 'Bengaluru';

  return (
    <section
      aria-label="JobRadar Mission Control"
      className="jr-hero-hud rounded-3xl p-5 sm:p-6 mb-5 relative overflow-hidden"
    >
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-5 relative z-10">
        <div className="space-y-2.5 max-w-2xl">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/75 dark:bg-slate-950/75 border border-emerald-400/40 text-[11px] font-mono font-bold text-emerald-700 dark:text-emerald-300">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            {nextUrgentLabel
              ? `LIVE TELEMETRY · NEXT UP: ${nextUrgentLabel}`
              : `LIVE TELEMETRY · ${cityLabel.toUpperCase()} HUB ONLINE`}
          </div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-stone-900">
            Your job hunt is{' '}
            <span className="bg-gradient-to-r from-emerald-500 via-cyan-500 to-violet-500 bg-clip-text text-transparent">
              locked in.
            </span>
          </h2>
          <p className="text-xs sm:text-sm text-stone-600">
            <strong className="text-emerald-600">
              {activeLoops} active {activeLoops === 1 ? 'loop' : 'loops'}
            </strong>{' '}
            in motion,{' '}
            <strong className="text-cyan-600">
              {responseRate}% response velocity
            </strong>
            , and{' '}
            <strong className="text-rose-500">
              {walkinsRefreshing && walkinsCount === 0
                ? 'scanning'
                : `${walkinsCount} live ${walkinsCount === 1 ? 'walk-in' : 'walk-ins'}`}
            </strong>{' '}
            tracked near {cityLabel}.
          </p>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={onOpenWalkins}
              className="jr-btn jr-btn-primary text-xs"
            >
              <MapPin className="w-3.5 h-3.5" />
              Launch Live Walk-in Radar
            </button>
            <button
              type="button"
              onClick={onOpenNearby}
              className="jr-btn jr-btn-ghost text-xs"
            >
              <Navigation className="w-3.5 h-3.5" />
              Scan {cityLabel} ATS Boards
            </button>
          </div>
        </div>

        <div className="flex items-center gap-4 self-start md:self-center shrink-0">
          <div className="relative w-24 h-24 sm:w-28 sm:h-28 rounded-full bg-slate-950/95 border-2 border-emerald-400/50 shadow-2xl shadow-emerald-500/30 flex items-center justify-center overflow-hidden">
            <svg viewBox="0 0 120 120" className="w-full h-full" aria-hidden="true">
              <defs>
                <radialGradient id="jrSweepGrad" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#10b981" stopOpacity="0.58" />
                  <stop offset="100%" stopColor="#06b6d4" stopOpacity="0.06" />
                </radialGradient>
              </defs>
              <circle cx="60" cy="60" r="52" stroke="#10b981" strokeOpacity="0.24" strokeWidth="1" fill="none" />
              <circle cx="60" cy="60" r="35" stroke="#06b6d4" strokeOpacity="0.26" strokeWidth="1" fill="none" />
              <circle cx="60" cy="60" r="18" stroke="#10b981" strokeOpacity="0.3" strokeWidth="1" fill="none" />
              <line x1="60" y1="6" x2="60" y2="114" stroke="#10b981" strokeOpacity="0.16" strokeWidth="1" />
              <line x1="6" y1="60" x2="114" y2="60" stroke="#10b981" strokeOpacity="0.16" strokeWidth="1" />
              <path d="M60 60 L60 8 A52 52 0 0 1 112 60 Z" fill="url(#jrSweepGrad)" className="radar-sweep-hud" />
              <circle cx="84" cy="36" r="3.5" fill="#10b981" className="jr-blip" />
              <circle cx="38" cy="44" r="3" fill="#f59e0b" className="jr-blip" />
              <circle cx="76" cy="82" r="3.5" fill="#a855f7" className="jr-blip" />
              <circle cx="42" cy="84" r="2.8" fill="#06b6d4" className="jr-blip" />
              <circle cx="60" cy="60" r="3.2" fill="#ffffff" />
            </svg>
          </div>
          <div className="hidden sm:flex flex-col gap-1.5 text-[11px] jr-mono text-stone-500">
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-400" />
              <span>Offers</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-violet-400" />
              <span>Interviews</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-amber-400" />
              <span>OAs Due</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-cyan-400" />
              <span>Walk-ins</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
