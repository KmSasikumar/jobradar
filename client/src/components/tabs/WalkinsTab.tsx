import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Briefcase,
  CalendarPlus,
  CheckCircle2,
  Clock,
  Compass,
  ExternalLink,
  MapPin,
  Navigation,
  Plus,
  Radio,
  RefreshCw,
  AlertTriangle,
} from 'lucide-react';
import { Walkin, WalkinScanJob, WalkinStatus } from '../../types/jobradar';
import { WALKIN_STATUSES } from '../../constants/jobradar';
import { formatReadableDate, formatTime12Hour, getLocalDateString } from '../../utils/dates';
import { DiscoverySearchField } from '../DiscoverySearchField';
import type { QuickTrackPayload } from './NearbyCompaniesTab';

export interface WalkinsTabProps {
  online: boolean;
  locationLabel: string;
  walkinCity: string;
  walkinScanStatus: 'idle' | 'locating' | 'scanning' | 'done' | 'error';
  walkinJob: WalkinScanJob | null;
  sortedWalkins: Walkin[];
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
  walkinDateFilter: 'TODAY' | 'THIS_WEEK' | 'ALL';
  setWalkinDateFilter: (d: 'TODAY' | 'THIS_WEEK' | 'ALL') => void;
  getWalkinStatus: (w: Walkin) => WalkinStatus;
  setWalkinStatus: (w: Walkin, s: WalkinStatus) => void;
  onRefreshWalkins: (force?: boolean) => void;
  onBackToDashboard: () => void;
  onTrackWalkin?: (payload: QuickTrackPayload) => void;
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

function walkinLocation(w: Walkin) {
  if (!w.venue || !w.city) return w.venue || w.city || '';
  return w.venue.toLowerCase().includes(w.city.toLowerCase()) ? w.venue : `${w.venue}, ${w.city}`;
}

function walkinDateLabel(w: Walkin) {
  const start = formatReadableDate(w.date);
  return w.validUntil && w.validUntil > w.date
    ? `${start} – ${formatReadableDate(w.validUntil)}`
    : start;
}

function downloadWalkinIcs(w: Walkin) {
  const cleanDate = (w.date || '').replace(/-/g, '');
  if (!/^\d{8}$/.test(cleanDate)) return;
  const esc = (s: string) =>
    s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
  const location = walkinLocation(w);
  const lastDay = w.validUntil && w.validUntil >= w.date ? w.validUntil : w.date;
  const end = new Date(`${lastDay}T00:00:00Z`);
  if (Number.isNaN(end.getTime())) return;
  end.setUTCDate(end.getUTCDate() + 1);
  const calendarDate = (date: Date) => date.toISOString().slice(0, 10).replace(/-/g, '');
  const stamp = new Date().toISOString().replace(/[-:]|\.\d{3}/g, '');
  const description = [
    w.role && `Role: ${w.role}`,
    w.time && `Time: ${w.time}`,
    w.eligibility && `Eligibility: ${w.eligibility}`,
    w.mustBring && `Bring: ${w.mustBring}`,
    w.url && `Post: ${w.url}`,
  ]
    .filter(Boolean)
    .join('\n');

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//JobRadar//Walkin Drive//EN',
    'BEGIN:VEVENT',
    `UID:walkin-${cleanDate}-${encodeURIComponent(JSON.stringify([w.company, w.role, w.city]))}@jobradar`,
    `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${cleanDate}`,
    `DTEND;VALUE=DATE:${calendarDate(end)}`,
    `SUMMARY:${esc(`${w.company} Walk-in — ${w.role}`)}`,
    location ? `LOCATION:${esc(location)}` : '',
    description ? `DESCRIPTION:${esc(description)}` : '',
    'END:VEVENT',
    'END:VCALENDAR',
  ].filter(Boolean);

  const blob = new Blob([lines.join('\r\n') + '\r\n'], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${w.company.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-walkin-${w.date}.ics`;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function getStatusPillStyle(status: WalkinStatus, active: boolean) {
  if (!active) {
    return 'bg-transparent text-stone-500 hover:bg-stone-200/70 dark:hover:bg-slate-800/80 hover:text-stone-900';
  }
  switch (status) {
    case 'Upcoming':
      return 'bg-emerald-600 text-white shadow-sm';
    case 'Attended':
      return 'bg-violet-600 text-white shadow-sm';
    case 'Skipped':
      return 'bg-slate-600 text-white shadow-sm';
    case 'Missed':
      return 'bg-rose-600 text-white shadow-sm';
  }
}

export function WalkinsTab({
  online,
  locationLabel,
  walkinCity,
  walkinScanStatus,
  walkinJob,
  sortedWalkins,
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
  walkinDateFilter,
  setWalkinDateFilter,
  getWalkinStatus,
  setWalkinStatus,
  onRefreshWalkins,
  onBackToDashboard,
  onTrackWalkin,
}: WalkinsTabProps) {
  const [query, setQuery] = useState('');
  const homeCity = (walkinCity || 'your area').trim();
  const homeCityLower = homeCity.toLowerCase();
  const isBusy =
    walkinsRefreshing ||
    walkinScanStatus === 'locating' ||
    walkinScanStatus === 'scanning';

  const today = getLocalDateString(0);
  const weekEnd = getLocalDateString(-6);
  const { visibleWalkins, walkinCityOptions, walkinDateCounts } = useMemo(() => {
    const term = query.trim().toLowerCase();
    const dateCounts = { TODAY: 0, THIS_WEEK: 0, ALL: 0 };
    const cities = new Map<string, { key: string; label: string; count: number }>();
    const cityFilter = walkinCityFilter.toLowerCase();
    const visible: Walkin[] = [];
    let allCitiesCount = 0;

    for (const drive of sortedWalkins) {
      if (term && ![drive.company, drive.role, drive.venue, drive.city]
        .some(value => (value || '').toLowerCase().includes(term))) continue;
      const city = drive.city.trim();
      const key = city.toLowerCase();
      const end = drive.validUntil || drive.date;
      const isToday = Boolean(drive.date && drive.date <= today && end >= today);
      const isThisWeek = Boolean(drive.date && drive.date <= weekEnd && end >= today);
      const dateMatches = walkinDateFilter === 'ALL'
        || (walkinDateFilter === 'TODAY' ? isToday : isThisWeek);
      const cityMatches = cityFilter === 'all' || key === cityFilter;

      if (cityMatches) {
        dateCounts.ALL++;
        if (isToday) dateCounts.TODAY++;
        if (isThisWeek) dateCounts.THIS_WEEK++;
      }
      if (city && !cities.has(key)) cities.set(key, { key: city, label: city, count: 0 });
      if (dateMatches) {
        allCitiesCount++;
        const option = cities.get(key);
        if (option) option.count++;
        if (cityMatches) visible.push(drive);
      }
    }
    const cityOptions = [...cities.values()].filter(city => city.count || city.key.toLowerCase() === cityFilter);
    if (walkinCityFilter !== 'ALL' && !cities.has(cityFilter)) {
      cityOptions.unshift({ key: walkinCityFilter, label: walkinCityFilter, count: 0 });
    }
    return {
      visibleWalkins: visible,
      walkinDateCounts: dateCounts,
      walkinCityOptions: [{ key: 'ALL', label: 'All cities', count: allCitiesCount }, ...cityOptions],
    };
  }, [query, sortedWalkins, today, weekEnd, walkinCityFilter, walkinDateFilter]);

  const scanPct = walkinJob
    ? Math.round((walkinJob.scanned / Math.max(1, walkinJob.total)) * 100)
    : 0;

  return (
    <section aria-label="Walk-in drives" className="space-y-4">
      {/* ==================== WALK-IN RADAR HERO ==================== */}
      <div className="jr-discovery-hero p-5 sm:p-7">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5 relative z-10">
          <div className="space-y-3 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="jr-discovery-location">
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
                  ? 'Detecting location…'
                  : `${locationLabel} · ${homeCity}`}
              </span>
              {walkinsLiveAtMs !== null && !isBusy && (
                <span className="jr-discovery-timestamp">
                  Synced{' '}
                  {nowTick - walkinsLiveAtMs < 60000
                    ? 'just now'
                    : formatTime12Hour(walkinsLiveAtMs)}
                </span>
              )}
            </div>

            <div>
              <h2 className="jr-discovery-title">
                Live Walk-ins near <em>{homeCity}</em>
              </h2>
              <p className="jr-discovery-description">
                {walkinScanStatus === 'locating' &&
                  'Resolving your city from your device location…'}
                {walkinScanStatus === 'scanning' &&
                  walkinJob &&
                  `Streaming ${walkinJob.scanned}/${walkinJob.total} walk-in feeds. Open the source link to confirm the details.`}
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
                className="jr-discovery-action jr-discovery-action-primary"
              >
                <RefreshCw
                  className={`w-4 h-4 ${isBusy ? 'animate-spin' : ''}`}
                />
                {isBusy ? 'Scanning feeds…' : 'Scan Live Feeds'}
              </button>
              <button
                type="button"
                onClick={onBackToDashboard}
                className="jr-discovery-action"
              >
                <ArrowLeft className="w-4 h-4" />
                Dashboard
              </button>
            </div>
          </div>

          <dl className="jr-discovery-metrics grid-cols-3 lg:w-[320px]">
            <div>
              <dt>Drives</dt>
              <dd>{sortedWalkins.length}</dd>
              <dd>upcoming</dd>
            </div>
            <div>
              <dt>Today</dt>
              <dd>{walkinDateCounts.TODAY}</dd>
              <dd>active</dd>
            </div>
            <div>
              <dt>Live</dt>
              <dd>{liveWalkins.length}</dd>
              <dd>from feeds</dd>
            </div>
          </dl>
        </div>

        {/* Live Scan Progress Bar */}
        {walkinJob &&
          (walkinScanStatus === 'scanning' || walkinScanStatus === 'done') && (
            <div className="jr-discovery-progress mt-5 pt-4 relative z-10">
              <div className="jr-discovery-track">
                <div
                  className="jr-discovery-fill"
                  style={{ width: `${scanPct}%` }}
                />
              </div>
              <div className="jr-discovery-progress-meta flex flex-wrap items-center justify-between gap-2 mt-2">
                <span className="inline-flex items-center gap-1.5">
                  <Radio className="w-3.5 h-3.5 jr-discovery-accent" />
                  {walkinJob.scanned}/{walkinJob.total} feeds scanned ({scanPct}%)
                </span>
                <span className="flex flex-wrap gap-2">
                  <span className="jr-discovery-progress-tag">
                    {walkinJob.feedsOk} feeds ok
                  </span>
                  <span className="jr-discovery-progress-tag">
                    {sortedWalkins.length} upcoming
                  </span>
                </span>
              </div>
            </div>
          )}

        {!!walkinJob?.feedsFailed.length && (
          <details className="jr-discovery-error mt-3">
            <summary className="cursor-pointer">{walkinJob.feedsFailed.length} sources unavailable</summary>
            <ul className="mt-2 space-y-1">
              {walkinJob.feedsFailed.map(source => <li key={source.feed}>{source.feed}</li>)}
            </ul>
          </details>
        )}

        {walkinsRefreshError && (
          <p className="jr-discovery-error mt-4 flex items-center gap-2 relative z-10">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            {walkinsRefreshError}
          </p>
        )}
      </div>

      {/* ==================== COMMAND FILTER BAR ==================== */}
      <div className="jr-card jr-discovery-filters space-y-3">
        <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
          <DiscoverySearchField
            label="Search walk-ins"
            placeholder="Company, role, venue, or city"
            value={query}
            onChange={setQuery}
          />

          {/* Date segmented toggle */}
          <div className="jr-discovery-date-filter jr-walkin-date-filter" role="group" aria-label="Filter by date">
            {(['TODAY', 'THIS_WEEK', 'ALL'] as const).map((d) => {
              const active = walkinDateFilter === d;
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => setWalkinDateFilter(d)}
                  aria-pressed={active}
                  className="jr-discovery-filter-chip"
                >
                  {d === 'TODAY'
                    ? 'Today'
                    : d === 'THIS_WEEK'
                      ? 'Next 7 days'
                      : 'All dates'}{' '}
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
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter by city">
            {walkinCityOptions.map((c) => {
              const active = walkinCityFilter.toLowerCase() === c.key.toLowerCase();
              return (
                <button
                  key={c.key}
                  type="button"
                  onClick={() => setWalkinCityFilter(c.key)}
                  aria-pressed={active}
                  className="jr-discovery-filter-chip jr-discovery-city-chip"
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
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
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
          <span className="jr-discovery-result-accent" aria-hidden="true" />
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
          <span className="jr-discovery-result-accent" aria-hidden="true" />
          <div className="w-14 h-14 rounded-2xl jr-emblem mx-auto mb-4 flex items-center justify-center text-white">
            <MapPin className="w-7 h-7" />
          </div>
          <h3 className="font-display text-base font-bold text-stone-900">
            No drives match your filters
          </h3>
          <p className="text-sm text-stone-500 mt-1.5">
            {sortedWalkins.length}{' '}
            {sortedWalkins.length === 1 ? 'drive' : 'drives'} available — try
            clearing search or changing the city or dates.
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
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {visibleWalkins.map((w) => {
            const { month, day } = getDateParts(w.date);
            const location = walkinLocation(w);
            const dateLabel = walkinDateLabel(w);
            const currentStatus = getWalkinStatus(w);
            const needsTravel =
              locationLabel !== 'Locating' && w.city.trim() &&
              ![homeCityLower, 'remote'].includes(w.city.trim().toLowerCase());
            const mapsHref = w.venue
              ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                  location
                )}`
              : null;

            return (
              <article
                key={JSON.stringify([w.company, w.role, w.city, w.date, w.url])}
                className="jr-card min-w-0 relative overflow-hidden flex flex-col gap-4 p-4 sm:p-5"
              >
                {/* Top status accent line */}
                <div
                  aria-hidden="true"
                  className={`absolute inset-x-0 top-0 h-[2.5px] ${
                    needsTravel
                      ? 'bg-amber-500'
                      : w.live
                        ? 'bg-emerald-500'
                        : 'bg-cyan-500'
                  }`}
                />

                <div className="space-y-3">
                  {/* Top row: Monogram + Company/Role + Date Ticket Block */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <span className="jr-company-mark shrink-0" aria-hidden="true">
                        {w.company.slice(0, 2).toUpperCase()}
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <h3 className="font-display text-base font-bold text-stone-900 leading-tight [overflow-wrap:anywhere]">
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
                        <p className="text-xs sm:text-sm font-medium text-stone-600 mt-0.5 [overflow-wrap:anywhere]">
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
                        {dateLabel}
                        {w.time ? ` · ${w.time}` : ''}
                      </span>
                    </div>

                    {(w.venue || w.city) && (
                      <div className="flex items-start gap-2">
                        <MapPin className="w-4 h-4 shrink-0 mt-0.5 text-emerald-500" />
                        <span>
                          {location}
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
                        Venue missing from the feed. Check the source for the address.
                      </p>
                    )}

                    {needsTravel && (
                      <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">
                        Outside {homeCity}
                      </p>
                    )}

                    {w.notes && (
                      <p className="text-xs text-stone-500 italic">{w.notes}</p>
                    )}
                  </div>
                </div>

                {/* Bottom Controls */}
                <div className="jr-walkin-controls mt-auto space-y-2.5 pt-3">
                  {/* 4-segment status bar with comfortable tap targets */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 bg-stone-100/80 dark:bg-slate-900/75 p-1 rounded-xl border border-stone-200">
                    {WALKIN_STATUSES.map((s) => {
                      const active = currentStatus === s;
                      return (
                        <button
                          key={s}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setWalkinStatus(w, s)}
                          className={`min-h-[40px] py-1.5 px-2 rounded-lg text-[11px] font-bold transition-all ${getStatusPillStyle(
                            s,
                            active
                          )}`}
                        >
                          {s}
                        </button>
                      );
                    })}
                  </div>

                  {/* Footer links + actions */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="jr-walkin-links flex flex-wrap items-center gap-1.5">
                      {onTrackWalkin && (
                        <button
                          type="button"
                          onClick={() =>
                            onTrackWalkin({
                              company: w.company,
                              role: w.role,
                              location: w.city,
                              link: w.url || '',
                              platform: 'Other',
                              notes: [
                                `Walk-in drive (${dateLabel}${w.time ? ` · ${w.time}` : ''})`,
                                w.venue && `Venue: ${w.venue}`,
                              ]
                                .filter(Boolean)
                                .join(' — '),
                            })
                          }
                          className="jr-btn jr-btn-primary jr-btn-sm"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Track
                        </button>
                      )}
                      {w.url && (
                        <a
                          href={w.url}
                          target="_blank"
                          rel="noreferrer"
                          className="jr-btn jr-btn-soft jr-btn-sm"
                        >
                          Source <ExternalLink className="w-3 h-3" />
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
                      {w.date && (
                        <button
                          type="button"
                          title="Download calendar event (.ics)"
                          onClick={() => downloadWalkinIcs(w)}
                          className="jr-btn jr-btn-ghost jr-btn-sm"
                        >
                          <CalendarPlus className="w-3.5 h-3.5" />
                          Calendar
                        </button>
                      )}
                    </div>
                    <span className="jr-mono text-[10px] text-stone-500 break-words">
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
