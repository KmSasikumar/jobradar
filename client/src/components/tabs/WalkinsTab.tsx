import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Briefcase,
  CheckCircle2,
  Clock,
  Compass,
  ExternalLink,
  MapPin,
  Navigation,
  Radio,
  RefreshCw,
  Search,
  AlertTriangle,
} from 'lucide-react';
import { Walkin, WalkinScanJob, WalkinStatus } from '../../types/jobradar';
import { WALKIN_STATUSES } from '../../constants/jobradar';
import { formatReadableDate, formatTime12Hour } from '../../utils/dates';

export interface WalkinsTabProps {
  online: boolean;
  walkinCity: string;
  walkinScanStatus: 'idle' | 'locating' | 'scanning' | 'done' | 'error';
  walkinJob: WalkinScanJob | null;
  sortedWalkins: Walkin[];
  filteredWalkins: Walkin[];
  liveWalkins: Walkin[];
  walkinsRefreshing: boolean;
  walkinsLiveAtMs: number | null;
  nowTick: number;
  walkinsFeedsChecked: number;
  walkinsFeedsOk: number;
  walkinsKeptFromEarlier: number;
  walkinsRefreshError: string;
  walkinCityFilter: string;
  setWalkinCityFilter: (c: string) => void;
  walkinCityOptions: Array<{ key: string; label: string; count: number }>;
  walkinDateFilter: 'TODAY' | 'THIS_WEEK' | 'ALL';
  setWalkinDateFilter: (d: 'TODAY' | 'THIS_WEEK' | 'ALL') => void;
  walkinDateCounts: Record<'TODAY' | 'THIS_WEEK' | 'ALL', number>;
  getWalkinStatus: (w: Walkin) => WalkinStatus;
  setWalkinStatus: (w: Walkin, s: WalkinStatus) => void;
  onRefreshWalkins: (force?: boolean) => void;
  onBackToDashboard: () => void;
}

const MONOGRAM_GRADIENTS = [
  'from-emerald-500 to-cyan-500',
  'from-violet-500 to-fuchsia-500',
  'from-sky-500 to-indigo-500',
  'from-amber-500 to-rose-500',
  'from-teal-500 to-emerald-500',
];

function getMonogramBg(name: string) {
  const code = (name || 'W').charCodeAt(0);
  return MONOGRAM_GRADIENTS[code % MONOGRAM_GRADIENTS.length];
}

function getDateParts(isoDate: string): { month: string; day: string } {
  const parsed = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) {
    return { month: 'TBD', day: '—' };
  }
  return {
    month: parsed.toLocaleDateString('en-IN', { month: 'short' }).toUpperCase(),
    day: String(parsed.getDate()).padStart(2, '0'),
  };
}

function getStatusPillStyle(status: WalkinStatus, active: boolean) {
  if (!active) {
    return 'bg-transparent text-stone-500 hover:bg-stone-200/70 dark:hover:bg-slate-800/80 hover:text-stone-900';
  }
  switch (status) {
    case 'Upcoming':
      return 'bg-gradient-to-r from-emerald-500 to-cyan-500 text-white shadow-sm shadow-emerald-500/30';
    case 'Attended':
      return 'bg-gradient-to-r from-violet-500 to-indigo-500 text-white shadow-sm shadow-violet-500/30';
    case 'Skipped':
      return 'bg-slate-600 text-white shadow-sm';
    case 'Missed':
      return 'bg-gradient-to-r from-rose-500 to-pink-500 text-white shadow-sm shadow-rose-500/30';
  }
}

export function WalkinsTab({
  online,
  walkinCity,
  walkinScanStatus,
  walkinJob,
  sortedWalkins,
  filteredWalkins,
  liveWalkins,
  walkinsRefreshing,
  walkinsLiveAtMs,
  nowTick,
  walkinsFeedsChecked,
  walkinsFeedsOk,
  walkinsKeptFromEarlier,
  walkinsRefreshError,
  walkinCityFilter,
  setWalkinCityFilter,
  walkinCityOptions,
  walkinDateFilter,
  setWalkinDateFilter,
  walkinDateCounts,
  getWalkinStatus,
  setWalkinStatus,
  onRefreshWalkins,
  onBackToDashboard,
}: WalkinsTabProps) {
  const [query, setQuery] = useState('');
  const homeCity = (walkinCity || 'Bengaluru').trim();
  const homeCityLower = homeCity.toLowerCase();
  const isBusy =
    walkinsRefreshing ||
    walkinScanStatus === 'locating' ||
    walkinScanStatus === 'scanning';

  const visibleWalkins = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return filteredWalkins;
    return filteredWalkins.filter(
      (w) =>
        w.company.toLowerCase().includes(q) ||
        w.role.toLowerCase().includes(q) ||
        (w.venue || '').toLowerCase().includes(q) ||
        (w.city || '').toLowerCase().includes(q)
    );
  }, [filteredWalkins, query]);

  const scanPct = walkinJob
    ? Math.round((walkinJob.scanned / Math.max(1, walkinJob.total)) * 100)
    : 0;

  return (
    <section aria-label="Walk-in drives" className="space-y-4">
      {/* ==================== LUMINOUS WALK-IN RADAR HERO ==================== */}
      <div className="jr-hero-hud rounded-3xl p-5 sm:p-6 relative overflow-hidden">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5 relative z-10">
          <div className="space-y-3 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/80 dark:bg-slate-950/75 border border-emerald-400/40 text-[11px] jr-mono font-bold text-emerald-700 dark:text-emerald-300">
                <span className="relative flex h-2 w-2">
                  <span
                    className={`absolute inline-flex h-full w-full rounded-full ${
                      online ? 'bg-emerald-400 animate-ping' : 'bg-rose-400'
                    } opacity-75`}
                  />
                  <span
                    className={`relative inline-flex rounded-full h-2 w-2 ${
                      online ? 'bg-emerald-400' : 'bg-rose-400'
                    }`}
                  />
                </span>
                {walkinScanStatus === 'locating'
                  ? 'ACQUIRING GPS LOCK…'
                  : `GPS LOCKED · ${homeCity.toUpperCase()} WALK-IN RADAR`}
              </span>
              {walkinsLiveAtMs !== null && !isBusy && (
                <span className="text-[11px] jr-mono text-stone-500">
                  Synced{' '}
                  {nowTick - walkinsLiveAtMs < 60000
                    ? 'just now'
                    : formatTime12Hour(walkinsLiveAtMs)}
                </span>
              )}
            </div>

            <div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-stone-900">
                Live Walk-ins near{' '}
                <span className="bg-gradient-to-r from-emerald-400 via-cyan-400 to-violet-400 bg-clip-text text-transparent">
                  {homeCity}
                </span>
              </h2>
              <p className="text-xs sm:text-sm text-stone-600 mt-1">
                {walkinScanStatus === 'locating' &&
                  'Resolving your city from your device location…'}
                {walkinScanStatus === 'scanning' &&
                  walkinJob &&
                  `Streaming ${walkinJob.scanned}/${walkinJob.total} live walk-in feeds — verified drives appear as they land.`}
                {walkinScanStatus === 'scanning' &&
                  !walkinJob &&
                  'Connecting to live walk-in feeds…'}
                {!isBusy &&
                  `${sortedWalkins.length} upcoming ${
                    sortedWalkins.length === 1 ? 'drive' : 'drives'
                  } prioritized for ${homeCity}${
                    walkinsFeedsChecked > 0
                      ? ` · ${walkinsFeedsOk}/${walkinsFeedsChecked} feeds healthy`
                      : ''
                  }${
                    walkinsKeptFromEarlier > 0
                      ? ` · ${walkinsKeptFromEarlier} retained`
                      : ''
                  }.`}
                {!online &&
                  ' You are offline — radar will auto-scan when connection returns.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-0.5">
              <button
                type="button"
                onClick={() => onRefreshWalkins(true)}
                disabled={!online || isBusy}
                className="jr-btn jr-btn-primary min-h-[42px] md:min-h-0 px-4 disabled:opacity-60"
              >
                <RefreshCw
                  className={`w-4 h-4 ${isBusy ? 'animate-spin' : ''}`}
                />
                {isBusy ? 'Scanning feeds…' : 'Scan Live Feeds'}
              </button>
              <button
                type="button"
                onClick={onBackToDashboard}
                className="jr-btn jr-btn-ghost min-h-[42px] md:min-h-0"
              >
                <ArrowLeft className="w-4 h-4" />
                Dashboard
              </button>
            </div>
          </div>

          {/* Right Telemetry Mini-Grid */}
          <div className="grid grid-cols-3 gap-2.5 shrink-0 lg:w-[320px]">
            <div className="rounded-2xl border border-emerald-400/25 bg-white/75 dark:bg-slate-950/65 backdrop-blur-md p-3 text-center">
              <div className="jr-mono text-[10px] uppercase tracking-wider text-stone-500">
                Drives
              </div>
              <div className="jr-mono text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-1">
                {sortedWalkins.length}
              </div>
              <div className="text-[10px] text-stone-500 mt-0.5">total</div>
            </div>
            <div className="rounded-2xl border border-cyan-400/25 bg-white/75 dark:bg-slate-950/65 backdrop-blur-md p-3 text-center">
              <div className="jr-mono text-[10px] uppercase tracking-wider text-stone-500">
                Today
              </div>
              <div className="jr-mono text-2xl font-bold text-cyan-600 dark:text-cyan-400 mt-1">
                {walkinDateCounts.TODAY}
              </div>
              <div className="text-[10px] text-stone-500 mt-0.5">active</div>
            </div>
            <div className="rounded-2xl border border-violet-400/25 bg-white/75 dark:bg-slate-950/65 backdrop-blur-md p-3 text-center">
              <div className="jr-mono text-[10px] uppercase tracking-wider text-stone-500">
                Live
              </div>
              <div className="jr-mono text-2xl font-bold text-violet-600 dark:text-violet-400 mt-1">
                {liveWalkins.length}
              </div>
              <div className="text-[10px] text-stone-500 mt-0.5">from feeds</div>
            </div>
          </div>
        </div>

        {/* Live Scan Progress Bar */}
        {walkinJob &&
          (walkinScanStatus === 'scanning' || walkinScanStatus === 'done') && (
            <div className="mt-4 pt-4 border-t border-emerald-400/20 relative z-10">
              <div className="h-2 bg-stone-200/70 dark:bg-slate-900/90 rounded-full overflow-hidden">
                <div
                  className="h-full jr-progress-fill rounded-full transition-all duration-300"
                  style={{ width: `${scanPct}%` }}
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs jr-mono text-stone-500 mt-2">
                <span className="inline-flex items-center gap-1.5">
                  <Radio className="w-3.5 h-3.5 text-emerald-500" />
                  {walkinJob.scanned}/{walkinJob.total} feeds scanned ({scanPct}%)
                </span>
                <span className="flex flex-wrap gap-2">
                  <span className="jr-chip jr-chip-ok">
                    {walkinJob.feedsOk} feeds ok
                  </span>
                  <span className="jr-chip jr-chip-mute">
                    {sortedWalkins.length} upcoming
                  </span>
                </span>
              </div>
            </div>
          )}

        {walkinsRefreshError && (
          <p className="mt-3 text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5 flex items-center gap-2 relative z-10">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            {walkinsRefreshError}
          </p>
        )}
      </div>

      {/* ==================== COMMAND FILTER BAR ==================== */}
      <div className="jr-card p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center gap-3">
          {/* Quick search */}
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter by company, role, or venue…"
              className="jr-input !pl-9 !py-2 text-xs"
            />
          </div>

          {/* Date segmented toggle */}
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-stone-100 dark:bg-slate-900/80 border border-stone-200 self-start md:ml-auto">
            {(['TODAY', 'THIS_WEEK', 'ALL'] as const).map((d) => {
              const active = walkinDateFilter === d;
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => setWalkinDateFilter(d)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                    active
                      ? 'bg-gradient-to-r from-emerald-500 to-cyan-500 text-white shadow-sm'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  {d === 'TODAY'
                    ? 'Today'
                    : d === 'THIS_WEEK'
                      ? 'This Week'
                      : 'All Dates'}{' '}
                  <span className="jr-mono opacity-80">
                    {walkinDateCounts[d]}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* City filter chips */}
        {walkinCityOptions.length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto pb-0.5 no-scrollbar">
            {walkinCityOptions.map((c) => {
              const active = walkinCityFilter === c.key;
              return (
                <button
                  key={c.key}
                  type="button"
                  onClick={() => setWalkinCityFilter(c.key)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold transition-all ${
                    active
                      ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 shadow-sm'
                      : 'border-stone-200 bg-stone-50/70 text-stone-600 hover:border-emerald-400/40'
                  }`}
                >
                  <Compass className="w-3 h-3" />
                  {c.label}
                  <span className="jr-mono text-[10px] opacity-75">
                    {c.count}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* ==================== RESULTS GRID / STATES ==================== */}
      {sortedWalkins.length === 0 && isBusy ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="jr-card p-5 space-y-3 animate-pulse"
              aria-hidden="true"
            >
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-emerald-500/20" />
                <div className="flex-1 space-y-2">
                  <div className="h-4 w-2/3 rounded bg-stone-200" />
                  <div className="h-3 w-1/2 rounded bg-stone-200" />
                </div>
              </div>
              <div className="h-3 w-full rounded bg-stone-200" />
              <div className="h-3 w-4/5 rounded bg-stone-200" />
              <div className="h-9 w-full rounded-xl bg-stone-200 mt-2" />
            </div>
          ))}
        </div>
      ) : sortedWalkins.length === 0 ? (
        <div className="jr-card relative overflow-hidden p-8 sm:p-12 text-center max-w-xl mx-auto my-4">
          <span className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-emerald-500 via-cyan-500 to-violet-500" />
          <div className="relative mx-auto mb-5 h-24 w-24">
            <span className="absolute inset-0 rounded-full border border-emerald-500/25" />
            <span className="absolute inset-3 rounded-full border border-emerald-500/25" />
            <span className="absolute inset-6 rounded-full border border-emerald-500/25" />
            <span className="absolute inset-0 m-auto flex h-14 w-14 items-center justify-center rounded-2xl jr-emblem text-white">
              <MapPin className="w-7 h-7" />
            </span>
            <span className="jr-blip absolute right-4 top-4 h-2.5 w-2.5 rounded-full bg-emerald-400 ring-2 ring-white dark:ring-slate-900" />
          </div>
          <h3 className="font-display text-lg font-bold text-stone-900">
            No walk-ins near {homeCity} right now
          </h3>
          <p className="text-sm text-stone-500 mt-1.5">
            The feeds are live — no in-person drive has landed yet.
          </p>
          {walkinsFeedsChecked > 0 && (
            <p className="jr-mono mt-3 text-[11px] text-stone-400">
              {walkinsFeedsOk}/{walkinsFeedsChecked} feeds healthy
              {walkinsLiveAtMs !== null && !isBusy && (
                <>
                  {' · synced '}
                  {nowTick - walkinsLiveAtMs < 60000
                    ? 'just now'
                    : formatTime12Hour(walkinsLiveAtMs)}
                </>
              )}
            </p>
          )}
          <button
            type="button"
            onClick={() => onRefreshWalkins(true)}
            disabled={!online || isBusy}
            className="jr-btn jr-btn-primary mt-5 min-h-[42px] px-4 disabled:opacity-60"
          >
            <RefreshCw
              className={`w-4 h-4 ${isBusy ? 'animate-spin' : ''}`}
            />
            {isBusy ? 'Scanning feeds…' : 'Scan Live Feeds'}
          </button>
        </div>
      ) : visibleWalkins.length === 0 ? (
        <div className="jr-card relative overflow-hidden p-8 sm:p-10 text-center max-w-xl mx-auto my-4">
          <span className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-emerald-500 via-cyan-500 to-violet-500" />
          <div className="w-14 h-14 rounded-2xl jr-emblem mx-auto mb-4 flex items-center justify-center text-white">
            <MapPin className="w-7 h-7" />
          </div>
          <h3 className="font-display text-base font-bold text-stone-900">
            No drives match your filters
          </h3>
          <p className="text-sm text-stone-500 mt-1.5">
            {sortedWalkins.length}{' '}
            {sortedWalkins.length === 1 ? 'drive' : 'drives'} available — try
            clearing search or switching dates.
          </p>
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setWalkinCityFilter('ALL');
              setWalkinDateFilter('ALL');
            }}
            className="jr-btn jr-btn-primary mt-4"
          >
            Reset all filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {visibleWalkins.map((w, i) => {
            const { month, day } = getDateParts(w.date);
            const currentStatus = getWalkinStatus(w);
            const needsTravel =
              Boolean(w.city.trim()) &&
              ![homeCityLower, 'remote'].includes(w.city.trim().toLowerCase());
            const mapsHref = w.venue
              ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                  `${w.company} ${w.venue} ${w.city || homeCity}`
                )}`
              : null;

            return (
              <article
                key={`${w.company}-${w.date}-${i}`}
                className="jr-card jr-card-hover relative overflow-hidden flex flex-col justify-between gap-3.5 p-5"
              >
                {/* Top chromatic rim */}
                <div
                  aria-hidden="true"
                  className={`absolute inset-x-0 top-0 h-[2.5px] ${
                    needsTravel
                      ? 'bg-gradient-to-r from-amber-400 to-rose-400'
                      : w.live
                        ? 'bg-gradient-to-r from-emerald-400 via-cyan-400 to-violet-400'
                        : 'bg-gradient-to-r from-teal-400 to-sky-400'
                  }`}
                />

                <div className="space-y-3">
                  {/* Top row: Monogram + Company/Role + Date Ticket Block */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <div
                        className={`w-11 h-11 rounded-2xl bg-gradient-to-br ${getMonogramBg(
                          w.company
                        )} flex items-center justify-center text-white font-display font-bold text-sm shrink-0 shadow-md`}
                      >
                        {w.company.slice(0, 2).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <h3 className="font-display text-base font-bold text-stone-900 leading-tight truncate">
                            {w.company}
                          </h3>
                          {w.live && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-400/35 text-[10px] jr-mono font-bold text-emerald-700 dark:text-emerald-300">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                              LIVE
                            </span>
                          )}
                          {w.seeded && (
                            <span className="jr-chip jr-chip-warn !py-0 !text-[10px]">
                              Sample
                            </span>
                          )}
                          {w.roundup && (
                            <span className="px-1.5 py-0.5 rounded-md bg-violet-500/15 text-violet-700 dark:text-violet-300 border border-violet-400/35 text-[10px] font-bold">
                              Roundup
                            </span>
                          )}
                        </div>
                        <p className="text-xs sm:text-sm font-medium text-stone-600 mt-0.5 line-clamp-2">
                          {w.role}
                        </p>
                      </div>
                    </div>

                    {/* Calendar Date Ticket */}
                    <div className="shrink-0 w-12 rounded-xl border border-emerald-400/30 bg-emerald-500/10 text-center py-1.5 px-1">
                      <div className="jr-mono text-[9px] font-bold tracking-wider text-emerald-700 dark:text-emerald-300">
                        {month}
                      </div>
                      <div className="jr-mono text-lg font-bold leading-none text-stone-900 mt-0.5">
                        {day}
                      </div>
                    </div>
                  </div>

                  {/* Metadata stack */}
                  <div className="space-y-2 text-xs sm:text-[13px] text-stone-600">
                    <div className="flex items-start gap-2">
                      <Clock className="w-4 h-4 shrink-0 mt-0.5 text-cyan-500" />
                      <span>
                        {formatReadableDate(w.date)}
                        {w.time ? ` · ${w.time}` : ''}
                      </span>
                    </div>

                    {(w.venue || w.city) && (
                      <div className="flex items-start gap-2">
                        <MapPin className="w-4 h-4 shrink-0 mt-0.5 text-emerald-500" />
                        <span>
                          {w.venue ? w.venue : w.city}
                          {w.venue && w.city ? `, ${w.city}` : ''}
                        </span>
                      </div>
                    )}

                    {w.eligibility && (
                      <div className="flex items-start gap-2">
                        <Briefcase className="w-4 h-4 shrink-0 mt-0.5 text-violet-400" />
                        <span>
                          <strong className="text-stone-700">
                            Eligibility:{' '}
                          </strong>
                          {w.eligibility}
                        </span>
                      </div>
                    )}

                    {w.mustBring && (
                      <div className="flex items-start gap-2">
                        <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-amber-500" />
                        <span>
                          <strong className="text-stone-700">Bring: </strong>
                          {w.mustBring}
                        </span>
                      </div>
                    )}

                    {w.live && !w.venue && (
                      <p className="px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold">
                        Venue &amp; time not listed in the feed — open the post
                        to confirm before going.
                      </p>
                    )}

                    {needsTravel && (
                      <p className="px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold">
                        Travel needed — {w.city} is outside {homeCity}.
                        In-person attendance is your decision; travel is never
                        booked for you.
                      </p>
                    )}

                    {w.notes && (
                      <p className="text-xs text-stone-500 italic">{w.notes}</p>
                    )}
                  </div>
                </div>

                {/* Bottom Controls */}
                <div className="space-y-2.5 pt-2 border-t border-stone-200/70">
                  {/* 4-segment status bar */}
                  <div className="grid grid-cols-4 gap-1 bg-stone-100/80 dark:bg-slate-900/75 p-1 rounded-xl border border-stone-200">
                    {WALKIN_STATUSES.map((s) => {
                      const active = currentStatus === s;
                      return (
                        <button
                          key={s}
                          type="button"
                          onClick={() => setWalkinStatus(w, s)}
                          className={`py-1.5 px-1 rounded-lg text-[10px] font-bold truncate transition-all ${getStatusPillStyle(
                            s,
                            active
                          )}`}
                        >
                          {s}
                        </button>
                      );
                    })}
                  </div>

                  {/* Footer links + source */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      {w.url && (
                        <a
                          href={w.url}
                          target="_blank"
                          rel="noreferrer"
                          className="jr-btn jr-btn-soft jr-btn-sm"
                        >
                          View post <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                      {mapsHref && (
                        <a
                          href={mapsHref}
                          target="_blank"
                          rel="noreferrer"
                          className="jr-btn jr-btn-ghost jr-btn-sm"
                        >
                          <Navigation className="w-3 h-3 text-cyan-500" />
                          Map
                        </a>
                      )}
                    </div>
                    <span className="jr-mono text-[10px] text-stone-400 truncate max-w-[130px]">
                      {w.source}
                    </span>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
