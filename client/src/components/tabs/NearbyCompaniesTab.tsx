import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Building2,
  Compass,
  ExternalLink,
  MapPin,
  Radar,
  RefreshCw,
  Search,
  Sparkles,
} from 'lucide-react';
import { NearbyScanJob } from '../../types/jobradar';

export interface NearbyCompaniesTabProps {
  nearbyCity: string;
  nearbyDirectoryCount: number;
  online: boolean;
  nearbyStatus: 'idle' | 'locating' | 'downloading' | 'scanning' | 'done' | 'error';
  nearbyCities: Array<{ slug: string; city: string; count: number }>;
  nearbyPickedCity: string;
  nearbyJob: NearbyScanJob | null;
  nearbyLastRun: number;
  nearbyError: string;
  onScanNearby: (city?: string) => void;
}

const COMPANY_GRADIENTS = [
  'from-emerald-500 to-teal-500',
  'from-cyan-500 to-blue-500',
  'from-violet-500 to-purple-500',
  'from-amber-500 to-orange-500',
  'from-pink-500 to-rose-500',
];

function companyBg(name: string) {
  return COMPANY_GRADIENTS[(name || 'C').charCodeAt(0) % COMPANY_GRADIENTS.length];
}

export function NearbyCompaniesTab({
  nearbyCity,
  nearbyDirectoryCount,
  online,
  nearbyStatus,
  nearbyCities,
  nearbyPickedCity,
  nearbyJob,
  nearbyLastRun,
  nearbyError,
  onScanNearby,
}: NearbyCompaniesTabProps) {
  const [query, setQuery] = useState('');
  const [fresherOnly, setFresherOnly] = useState(false);

  const isBusy =
    nearbyStatus === 'locating' ||
    nearbyStatus === 'downloading' ||
    nearbyStatus === 'scanning';

  const activeCity = nearbyPickedCity || nearbyCity || 'Bengaluru';
  const scanPct = nearbyJob
    ? Math.round((nearbyJob.scanned / Math.max(1, nearbyJob.total)) * 100)
    : 0;

  const companiesWithOpenings = useMemo(() => {
    if (!nearbyJob) return [];
    const q = query.trim().toLowerCase();
    return nearbyJob.results
      .filter((r) => r.openingCount > 0)
      .map((r) => {
        const filteredOpenings = r.openings.filter((o) => {
          const matchesFresher = !fresherOnly || o.fresherFriendly;
          const matchesQ =
            !q ||
            r.name.toLowerCase().includes(q) ||
            o.title.toLowerCase().includes(q) ||
            (o.location || '').toLowerCase().includes(q) ||
            (r.ats || '').toLowerCase().includes(q);
          return matchesFresher && matchesQ;
        });
        return { ...r, filteredOpenings };
      })
      .filter((r) => r.filteredOpenings.length > 0);
  }, [nearbyJob, query, fresherOnly]);

  const emptyCompanies = useMemo(() => {
    if (!nearbyJob) return [];
    return nearbyJob.results.filter((r) => r.openingCount === 0);
  }, [nearbyJob]);

  return (
    <section aria-label="Companies near me" className="space-y-4">
      {/* ==================== ATS RADAR COMMAND HERO ==================== */}
      <div className="jr-hero-hud rounded-3xl p-5 sm:p-6 relative overflow-hidden">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5 relative z-10">
          <div className="space-y-3 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/80 dark:bg-slate-950/75 border border-cyan-400/40 text-[11px] jr-mono font-bold text-cyan-700 dark:text-cyan-300">
                <span className="relative flex h-2 w-2">
                  <span
                    className={`absolute inline-flex h-full w-full rounded-full ${
                      online ? 'bg-cyan-400 animate-ping' : 'bg-rose-400'
                    } opacity-75`}
                  />
                  <span
                    className={`relative inline-flex rounded-full h-2 w-2 ${
                      online ? 'bg-cyan-400' : 'bg-rose-400'
                    }`}
                  />
                </span>
                ATS BOARD RADAR · {activeCity.toUpperCase()} HUB
              </span>
              {nearbyStatus === 'done' && nearbyLastRun > 0 && (
                <span className="text-[11px] jr-mono text-stone-500">
                  Finished{' '}
                  {new Date(nearbyLastRun).toLocaleTimeString('en-IN', {
                    hour: 'numeric',
                    minute: '2-digit',
                  })}
                </span>
              )}
            </div>

            <div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-stone-900">
                Companies hiring in{' '}
                <span className="bg-gradient-to-r from-cyan-400 via-emerald-400 to-violet-400 bg-clip-text text-transparent">
                  {activeCity}
                </span>
              </h2>
              <p className="text-xs sm:text-sm text-stone-600 mt-1">
                {nearbyStatus === 'locating' &&
                  'Finding your city from your device location…'}
                {nearbyStatus === 'downloading' &&
                  'Downloading the company directory for your city…'}
                {nearbyStatus === 'scanning' &&
                  nearbyJob &&
                  `Scanning ${nearbyJob.scanned}/${nearbyJob.total} company career boards — live roles stream in as discovered.`}
                {nearbyStatus === 'done' &&
                  nearbyJob &&
                  `${nearbyDirectoryCount} companies indexed · ${nearbyJob.summary.boardsFound} live ATS boards found · ${nearbyJob.feeds.ok}/${nearbyJob.feeds.checked} walk-in feeds synced.`}
                {nearbyStatus === 'idle' &&
                  `${nearbyDirectoryCount} local tech companies ready to scan across Greenhouse, Lever, Ashby & direct boards.`}
                {!online && ' You are offline.'}
              </p>
            </div>

            {/* City picker + Scan CTA */}
            <div className="flex flex-wrap items-center gap-2.5 pt-0.5">
              {nearbyCities.length > 0 && (
                <div className="inline-flex items-center gap-2 rounded-xl border border-stone-200 bg-white/80 dark:bg-slate-950/75 px-3 py-1">
                  <Compass className="w-4 h-4 text-cyan-500 shrink-0" />
                  <select
                    id="nearby-city"
                    aria-label="City list"
                    value={
                      nearbyCities.find((c) => c.city === activeCity)?.slug || ''
                    }
                    onChange={(e) => {
                      const picked = nearbyCities.find(
                        (c) => c.slug === e.target.value
                      );
                      if (picked) onScanNearby(picked.city);
                    }}
                    disabled={isBusy}
                    className="bg-transparent text-xs sm:text-sm font-bold text-stone-900 focus:outline-none py-1.5 pr-2"
                  >
                    {!nearbyCity && !nearbyPickedCity && (
                      <option value="">Detecting…</option>
                    )}
                    {nearbyCities.map((c) => (
                      <option key={c.slug} value={c.slug}>
                        {c.city} ({c.count})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <button
                type="button"
                onClick={() => onScanNearby()}
                disabled={!online || isBusy}
                className="jr-btn jr-btn-primary min-h-[42px] md:min-h-0 px-4 disabled:opacity-60"
              >
                <RefreshCw
                  className={`w-4 h-4 ${isBusy ? 'animate-spin' : ''}`}
                />
                {isBusy ? 'Scanning ATS…' : 'Scan City Boards'}
              </button>
            </div>
          </div>

          {/* 4-cell Telemetry Summary */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-2.5 shrink-0 lg:w-[290px]">
            <div className="rounded-2xl border border-emerald-400/25 bg-white/75 dark:bg-slate-950/65 backdrop-blur-md p-3">
              <div className="jr-mono text-[10px] uppercase tracking-wider text-stone-500">
                Openings
              </div>
              <div className="jr-mono text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">
                {nearbyJob?.summary.withOpenings ?? 0}
              </div>
              <div className="text-[10px] text-stone-500">companies hiring</div>
            </div>
            <div className="rounded-2xl border border-cyan-400/25 bg-white/75 dark:bg-slate-950/65 backdrop-blur-md p-3">
              <div className="jr-mono text-[10px] uppercase tracking-wider text-stone-500">
                Fresher
              </div>
              <div className="jr-mono text-2xl font-bold text-cyan-600 dark:text-cyan-400 mt-0.5">
                {nearbyJob?.summary.fresherOpenings ?? 0}
              </div>
              <div className="text-[10px] text-stone-500">entry-level roles</div>
            </div>
            <div className="rounded-2xl border border-violet-400/25 bg-white/75 dark:bg-slate-950/65 backdrop-blur-md p-3">
              <div className="jr-mono text-[10px] uppercase tracking-wider text-stone-500">
                ATS Live
              </div>
              <div className="jr-mono text-2xl font-bold text-violet-600 dark:text-violet-400 mt-0.5">
                {nearbyJob?.summary.boardsFound ?? 0}
              </div>
              <div className="text-[10px] text-stone-500">boards verified</div>
            </div>
            <div className="rounded-2xl border border-amber-400/25 bg-white/75 dark:bg-slate-950/65 backdrop-blur-md p-3">
              <div className="jr-mono text-[10px] uppercase tracking-wider text-stone-500">
                Walk-ins
              </div>
              <div className="jr-mono text-2xl font-bold text-amber-600 dark:text-amber-400 mt-0.5">
                {nearbyJob?.summary.mentionedInWalkins ?? 0}
              </div>
              <div className="text-[10px] text-stone-500">feed mentions</div>
            </div>
          </div>
        </div>

        {/* Scan Progress Bar */}
        {nearbyJob && (
          <div className="mt-4 pt-4 border-t border-cyan-400/20 relative z-10">
            <div className="h-2 bg-stone-200/70 dark:bg-slate-900/90 rounded-full overflow-hidden">
              <div
                className="h-full jr-progress-fill rounded-full transition-all duration-300"
                style={{ width: `${scanPct}%` }}
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs jr-mono text-stone-500 mt-2">
              <span className="inline-flex items-center gap-1.5">
                <Radar className="w-3.5 h-3.5 text-cyan-500" />
                {nearbyJob.scanned}/{nearbyJob.total} companies scanned (
                {scanPct}%)
              </span>
              <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                {nearbyJob.summary.withOpenings} hiring now
              </span>
            </div>
          </div>
        )}

        {nearbyError && (
          <p className="mt-3 text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5 flex items-center gap-2 relative z-10">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            {nearbyError}
          </p>
        )}
      </div>

      {/* ==================== SEARCH & FRESHER FILTER BAR ==================== */}
      {nearbyJob && nearbyJob.results.some((r) => r.openingCount > 0) && (
        <div className="jr-card p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search company, role title, or ATS (Greenhouse, Lever)…"
              className="jr-input !pl-9 !py-2 text-xs"
            />
          </div>
          <button
            type="button"
            onClick={() => setFresherOnly((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition-all ${
              fresherOnly
                ? 'bg-gradient-to-r from-cyan-500 to-emerald-500 text-white border-cyan-400 shadow-sm'
                : 'border-stone-200 bg-stone-50/70 text-stone-600 hover:border-cyan-400/50'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            Fresher-friendly only
          </button>
        </div>
      )}

      {/* ==================== COMPANY CARDS GRID ==================== */}
      {companiesWithOpenings.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {companiesWithOpenings.map((r) => (
            <article
              key={r.name}
              className="jr-card jr-card-hover relative overflow-hidden flex flex-col gap-3.5 p-5"
            >
              <div
                aria-hidden="true"
                className="absolute inset-x-0 top-0 h-[2.5px] bg-gradient-to-r from-cyan-400 via-emerald-400 to-violet-400"
              />

              {/* Company Header */}
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <div
                    className={`w-11 h-11 rounded-2xl bg-gradient-to-br ${companyBg(
                      r.name
                    )} flex items-center justify-center text-white font-display font-bold text-sm shrink-0 shadow-md`}
                  >
                    {r.name.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-display text-base font-bold text-stone-900 leading-tight truncate">
                      {r.name}
                    </h3>
                    <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[11px] text-stone-500">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-emerald-500" />
                        {r.city}
                        {r.distanceKm != null ? ` · ${r.distanceKm} km` : ''}
                      </span>
                      {r.ats && (
                        <span className="px-1.5 py-0.5 rounded-md bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border border-cyan-400/30 jr-mono text-[10px] font-bold">
                          {r.ats}
                          {r.atsSource === 'discovered' ? ' · live' : ''}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <span className="shrink-0 px-2.5 py-1 rounded-full text-xs jr-mono font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-400/35">
                  {r.filteredOpenings.length} open
                </span>
              </div>

              {/* Role List */}
              <ul className="space-y-1.5">
                {r.filteredOpenings.map((o) => (
                  <li key={o.url || o.title}>
                    <a
                      href={o.url || r.careersUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="group flex items-start justify-between gap-2 rounded-xl border border-stone-200/70 bg-stone-50/70 px-3 py-2 text-xs sm:text-[13px] text-stone-800 hover:border-emerald-400/50 hover:bg-emerald-500/10 transition-all"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold group-hover:text-emerald-600 dark:group-hover:text-emerald-300 leading-snug">
                          {o.title}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1">
                          {o.fresherFriendly && (
                            <span className="px-1.5 py-0.5 rounded-md bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border border-cyan-400/30 text-[10px] font-bold">
                              Fresher
                            </span>
                          )}
                          {o.location && (
                            <span className="text-[11px] text-stone-400">
                              {o.location}
                            </span>
                          )}
                        </div>
                      </div>
                      <ArrowUpRight className="w-4 h-4 text-stone-400 group-hover:text-emerald-400 shrink-0 mt-0.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                    </a>
                  </li>
                ))}
              </ul>

              {/* Footer */}
              <div className="mt-auto pt-2 border-t border-stone-200/70 flex flex-wrap items-center justify-between gap-2">
                {r.careersUrl ? (
                  <a
                    href={r.careersUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="jr-btn jr-btn-ghost jr-btn-sm"
                  >
                    <Building2 className="w-3.5 h-3.5 text-emerald-500" />
                    Careers page <ExternalLink className="w-3 h-3" />
                  </a>
                ) : (
                  <span />
                )}
                {r.feedMention && (
                  <span className="jr-chip jr-chip-warn">
                    {r.feedMention.count} walk-in post
                    {r.feedMention.count === 1 ? '' : 's'}
                  </span>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      {/* ==================== EMPTY / SCANNING STATES ==================== */}
      {nearbyJob &&
        nearbyJob.results.length === 0 &&
        nearbyStatus === 'scanning' && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="jr-card p-5 space-y-3 animate-pulse"
                aria-hidden="true"
              >
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-2xl bg-cyan-500/20" />
                  <div className="flex-1 space-y-2">
                    <div className="h-4 w-2/3 rounded bg-stone-200" />
                    <div className="h-3 w-1/2 rounded bg-stone-200" />
                  </div>
                </div>
                <div className="h-10 w-full rounded-xl bg-stone-200" />
                <div className="h-10 w-full rounded-xl bg-stone-200" />
              </div>
            ))}
          </div>
        )}

      {/* ==================== CHECKED WITH NO OPENINGS DRAWER ==================== */}
      {emptyCompanies.length > 0 && (
        <details className="jr-card p-4 sm:p-5">
          <summary className="cursor-pointer text-sm font-bold text-stone-700 select-none flex items-center justify-between">
            <span>
              {emptyCompanies.length} companies checked with no current openings
            </span>
            <span className="jr-mono text-[11px] text-stone-400">
              Expand list
            </span>
          </summary>
          <ul className="mt-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {emptyCompanies.map((r) => (
              <li
                key={r.name}
                className="text-xs sm:text-sm text-stone-600 flex items-center justify-between gap-2 border border-stone-200/70 bg-stone-50/60 rounded-xl px-3 py-2"
              >
                <span className="truncate font-medium">{r.name}</span>
                {r.careersUrl ? (
                  <a
                    href={r.careersUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="jr-mono text-xs text-emerald-600 dark:text-emerald-400 font-bold hover:underline shrink-0"
                  >
                    check →
                  </a>
                ) : (
                  <span className="jr-mono text-[11px] text-stone-400 shrink-0">
                    no board
                  </span>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
