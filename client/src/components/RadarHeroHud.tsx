import { Activity, MapPin, Navigation, Radio, Sparkles } from 'lucide-react';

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
      className="jr-hero-hud rounded-3xl p-5 sm:p-7 mb-5 relative overflow-hidden"
    >
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 relative z-10">
        <div className="space-y-3.5 max-w-2xl">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/80 dark:bg-slate-950/75 border border-emerald-400/40 text-[11px] jr-mono font-bold text-emerald-700 dark:text-emerald-300 shadow-sm">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400" />
            </span>
            {nextUrgentLabel
              ? `LIVE TELEMETRY · NEXT UP: ${nextUrgentLabel}`
              : `LIVE TELEMETRY · ${cityLabel.toUpperCase()} HUB ONLINE`}
          </div>

          <h2 className="font-display text-2xl sm:text-[34px] font-bold tracking-tight leading-[1.12] text-stone-900">
            Your job hunt is{' '}
            <span className="bg-gradient-to-r from-emerald-400 via-cyan-400 to-violet-400 bg-clip-text text-transparent">
              locked on target.
            </span>
          </h2>

          {/* Telemetry metric pills */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              <Activity className="w-3.5 h-3.5" />
              <strong className="jr-mono">{activeLoops}</strong> active{' '}
              {activeLoops === 1 ? 'loop' : 'loops'}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-400/30 bg-cyan-500/10 px-3 py-1.5 text-xs font-semibold text-cyan-700 dark:text-cyan-300">
              <Sparkles className="w-3.5 h-3.5" />
              <strong className="jr-mono">{responseRate}%</strong> response velocity
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-violet-400/30 bg-violet-500/10 px-3 py-1.5 text-xs font-semibold text-violet-700 dark:text-violet-300">
              <Radio className="w-3.5 h-3.5" />
              <strong className="jr-mono">
                {walkinsRefreshing && walkinsCount === 0
                  ? 'Scanning'
                  : walkinsCount}
              </strong>{' '}
              {walkinsRefreshing && walkinsCount === 0
                ? `${cityLabel} feeds`
                : `live ${walkinsCount === 1 ? 'walk-in' : 'walk-ins'} near ${cityLabel}`}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={onOpenWalkins}
              className="jr-btn jr-btn-primary text-xs sm:text-[13px] px-4"
            >
              <MapPin className="w-4 h-4" />
              Launch Live Walk-in Radar
            </button>
            <button
              type="button"
              onClick={onOpenNearby}
              className="jr-btn jr-btn-ghost text-xs sm:text-[13px] px-4"
            >
              <Navigation className="w-4 h-4" />
              Scan {cityLabel} ATS Boards
            </button>
          </div>
        </div>

        {/* Precision Radar Scope */}
        <div className="flex items-center gap-5 self-start lg:self-center shrink-0">
          <div className="relative w-28 h-28 sm:w-32 sm:h-32 rounded-full bg-slate-950/95 border border-emerald-400/45 shadow-[0_0_40px_-8px_rgba(16,185,129,0.55)] flex items-center justify-center overflow-hidden">
            <svg viewBox="0 0 140 140" className="w-full h-full" aria-hidden="true">
              <defs>
                <radialGradient id="jrSweepGrad" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#10b981" stopOpacity="0.65" />
                  <stop offset="65%" stopColor="#06b6d4" stopOpacity="0.22" />
                  <stop offset="100%" stopColor="#06b6d4" stopOpacity="0.02" />
                </radialGradient>
                <radialGradient id="jrCoreGlow" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#34d399" stopOpacity="0.45" />
                  <stop offset="100%" stopColor="#34d399" stopOpacity="0" />
                </radialGradient>
              </defs>
              <circle cx="70" cy="70" r="64" fill="url(#jrCoreGlow)" opacity="0.25" />
              <circle cx="70" cy="70" r="60" stroke="#10b981" strokeOpacity="0.26" strokeWidth="1" fill="none" />
              <circle cx="70" cy="70" r="42" stroke="#06b6d4" strokeOpacity="0.28" strokeWidth="1" strokeDasharray="3 3" fill="none" />
              <circle cx="70" cy="70" r="24" stroke="#10b981" strokeOpacity="0.34" strokeWidth="1" fill="none" />
              <line x1="70" y1="8" x2="70" y2="132" stroke="#10b981" strokeOpacity="0.16" strokeWidth="1" />
              <line x1="8" y1="70" x2="132" y2="70" stroke="#10b981" strokeOpacity="0.16" strokeWidth="1" />
              <line x1="26" y1="26" x2="114" y2="114" stroke="#06b6d4" strokeOpacity="0.1" strokeWidth="1" />
              <line x1="114" y1="26" x2="26" y2="114" stroke="#06b6d4" strokeOpacity="0.1" strokeWidth="1" />
              <path d="M70 70 L70 10 A60 60 0 0 1 130 70 Z" fill="url(#jrSweepGrad)" className="radar-sweep-hud" />
              {/* Sonar ping rings */}
              <circle cx="98" cy="40" r="4" stroke="#10b981" strokeWidth="1.2" fill="none" className="jr-sonar-ring" />
              <circle cx="98" cy="40" r="3.6" fill="#34d399" className="jr-blip" />
              <circle cx="42" cy="48" r="3.2" fill="#fbbf24" className="jr-blip" />
              <circle cx="88" cy="96" r="3.8" fill="#a78bfa" className="jr-blip" />
              <circle cx="46" cy="98" r="3" fill="#22d3ee" className="jr-blip" />
              <circle cx="70" cy="70" r="4" fill="#ffffff" />
              <circle cx="70" cy="70" r="7" stroke="#34d399" strokeOpacity="0.6" strokeWidth="1.2" fill="none" />
            </svg>
          </div>
          <div className="hidden sm:flex flex-col gap-2 text-[11px] jr-mono text-stone-500">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 shadow-[0_0_10px_#34d399]" />
              <span>Offers</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-violet-400 shadow-[0_0_10px_#a78bfa]" />
              <span>Interviews</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-400 shadow-[0_0_10px_#fbbf24]" />
              <span>OAs Due</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-cyan-400 shadow-[0_0_10px_#22d3ee]" />
              <span>Walk-ins</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
