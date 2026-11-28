import {
  ArrowLeft,
  Calendar,
  ExternalLink,
  MapPin,
  RefreshCw,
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
  const homeCity = (walkinCity || 'Bengaluru').trim();
  const homeCityLower = homeCity.toLowerCase();
  const isBusy =
    walkinsRefreshing ||
    walkinScanStatus === 'locating' ||
    walkinScanStatus === 'scanning';

  return (
    <section aria-label="Walk-in drives" className="space-y-4">
      {/* Header card — same jr-card / jr-h2 / jr-chip / jr-btn language as the
          dashboard header and the Applications/Referrals filter cards. */}
      <div className="jr-card p-4 sm:p-5 space-y-3">
        {/* Header stacks on phones (title on its own row, actions below) so
            the title never gets squeezed into a word-per-line column by the
            two nowrap buttons; single row from sm up, as on desktop. */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="min-w-0 flex-1">
            <h2 className="jr-h2 leading-tight">Walk-ins near me</h2>
            <p className="text-xs text-stone-500 leading-tight">
              {walkinScanStatus === 'locating'
                ? 'Finding your city from your location…'
                : `${homeCity} first · ${sortedWalkins.length} ${
                    sortedWalkins.length === 1 ? 'drive' : 'drives'
                  } · scanned live`}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBackToDashboard}
              className="jr-btn jr-btn-ghost min-h-[44px] md:min-h-0 shrink-0 flex-1 sm:flex-none"
            >
              <ArrowLeft className="w-4 h-4" />
              Dashboard
            </button>
            <span
              className={`jr-chip hidden sm:inline-flex ${
                online ? 'jr-chip-ok' : 'jr-chip-danger'
              }`}
            >
              <span
                className={`jr-dot ${online ? 'bg-emerald-500' : 'bg-red-500'}`}
              />
              {online ? 'Live' : 'Offline'}
            </span>
            <button
              type="button"
              onClick={() => onRefreshWalkins(true)}
              disabled={!online || isBusy}
              className="jr-btn jr-btn-primary min-h-[44px] md:min-h-0 shrink-0 flex-1 sm:flex-none disabled:opacity-60"
            >
              <RefreshCw className={`w-4 h-4 ${isBusy ? 'animate-spin' : ''}`} />
              {isBusy ? 'Scanning…' : 'Scan now'}
            </button>
          </div>
        </div>

        <p className="text-xs text-stone-500">
          {walkinScanStatus === 'locating' &&
            'Resolving your city from your phone location…'}
          {walkinScanStatus === 'scanning' &&
            walkinJob &&
            `Scanning ${walkinJob.scanned}/${walkinJob.total} live walk-in feeds — drives appear as they arrive.`}
          {walkinScanStatus === 'scanning' &&
            !walkinJob &&
            'Connecting to live walk-in feeds…'}
          {walkinScanStatus !== 'locating' &&
            walkinScanStatus !== 'scanning' &&
            walkinsLiveAtMs !== null && (
              <>
                <span
                  className="jr-dot bg-emerald-500 mr-1.5 align-middle"
                  aria-hidden="true"
                />
                Live · updated{' '}
                {nowTick - walkinsLiveAtMs < 60000
                  ? 'just now'
                  : formatTime12Hour(walkinsLiveAtMs)}
                {walkinsFeedsChecked > 0
                  ? ` · ${walkinsFeedsOk}/${walkinsFeedsChecked} feeds ok`
                  : ''}
                {walkinsKeptFromEarlier > 0
                  ? ` · ${walkinsKeptFromEarlier} kept from earlier`
                  : ''}
                {liveWalkins.length > 0
                  ? ` · ${liveWalkins.length} live ${
                      liveWalkins.length === 1 ? 'drive' : 'drives'
                    }`
                  : ' · no new drives from the feeds'}
              </>
            )}
          {!online && ' · You are offline — will auto-scan when mobile data reconnects.'}
        </p>

        {walkinsRefreshError && (
          <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
            {walkinsRefreshError}
          </p>
        )}

        {walkinJob && (walkinScanStatus === 'scanning' || walkinScanStatus === 'done') && (
          <div>
            <div className="h-1.5 bg-stone-200 rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-800 transition-all"
                style={{
                  width: `${Math.round(
                    (walkinJob.scanned / Math.max(1, walkinJob.total)) * 100
                  )}%`,
                }}
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-500 mt-1.5">
              <span>
                {walkinJob.scanned}/{walkinJob.total} feeds checked
              </span>
              <span className="flex flex-wrap gap-2">
                <span className="jr-chip jr-chip-ok">
                  {sortedWalkins.length} upcoming drives
                </span>
                <span className="jr-chip jr-chip-mute">
                  {walkinJob.feedsOk} feeds ok
                </span>
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Filter pills — the app's jr-tab pill pattern (same as the top nav). */}
      <div className="flex flex-wrap items-center gap-2">
        {walkinCityOptions.map((c) => (
          <button
            key={c.key}
            type="button"
            onClick={() => setWalkinCityFilter(c.key)}
            className={`jr-tab ${
              walkinCityFilter === c.key ? 'jr-tab-active' : 'jr-tab-idle'
            }`}
          >
            {c.label} · {c.count}
          </button>
        ))}
        <span className="w-px h-6 bg-stone-200 mx-1" aria-hidden="true" />
        {(['TODAY', 'THIS_WEEK', 'ALL'] as const).map((d) => (
          <button
            key={d}
            type="button"
            onClick={() => setWalkinDateFilter(d)}
            className={`jr-tab ${
              walkinDateFilter === d ? 'jr-tab-active' : 'jr-tab-idle'
            }`}
          >
            {d === 'TODAY'
              ? 'Today'
              : d === 'THIS_WEEK'
                ? 'This Week'
                : 'All dates'}{' '}
            · {walkinDateCounts[d]}
          </button>
        ))}
      </div>

      {sortedWalkins.length === 0 && isBusy ? (
        <p className="text-sm text-stone-500 py-8 text-center">
          Checking the first walk-in feeds…
        </p>
      ) : sortedWalkins.length === 0 ? (
        <div className="rounded-2xl bg-white border border-dashed border-stone-300 p-6 sm:p-10 text-center max-w-2xl mx-auto my-4">
          <MapPin className="w-10 h-10 text-emerald-700 mx-auto mb-3 opacity-80" />
          <h3 className="text-base font-bold text-stone-900">
            No walk-ins near you right now
          </h3>
          <p className="text-sm text-stone-500 mt-1.5">
            Tap Scan now above to search the walk-in feeds live right now.
          </p>
        </div>
      ) : filteredWalkins.length === 0 ? (
        <div className="rounded-2xl bg-white border border-dashed border-stone-300 p-6 sm:p-10 text-center max-w-2xl mx-auto my-4">
          <MapPin className="w-10 h-10 text-emerald-700 mx-auto mb-3 opacity-80" />
          <h3 className="text-base font-bold text-stone-900">
            No drives match these filters
          </h3>
          <p className="text-sm text-stone-500 mt-1.5">
            {sortedWalkins.length}{' '}
            {sortedWalkins.length === 1 ? 'drive' : 'drives'} available — try
            a different city or date.
          </p>
          <button
            type="button"
            onClick={() => {
              setWalkinCityFilter('ALL');
              setWalkinDateFilter('ALL');
            }}
            className="jr-btn jr-btn-primary mt-3"
          >
            Clear filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredWalkins.map((w, i) => (
            <article
              key={`${w.company}-${w.date}-${i}`}
              className="jr-card jr-card-hover flex flex-col gap-3 p-5"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-base font-bold text-stone-900 leading-tight">
                      {w.company}
                    </h3>
                    <p className="text-sm text-stone-600 mt-0.5">{w.role}</p>
                  </div>
                  <div className="shrink-0 flex flex-col items-end gap-1">
                    {w.live && (
                      <span className="jr-chip jr-chip-ok">Live</span>
                    )}
                    {w.seeded && (
                      <span className="jr-chip jr-chip-warn">Sample</span>
                    )}
                    {w.roundup && (
                      <span className="px-2 py-0.5 rounded-full bg-violet-100 text-violet-700 border border-violet-200 text-xs font-bold">
                        Roundup
                      </span>
                    )}
                    <span className="jr-chip jr-chip-ok">
                      {formatReadableDate(w.date)}
                    </span>
                  </div>
                </div>
                <div className="mt-3 space-y-1.5 text-sm text-stone-600">
                  <p className="flex items-start gap-2">
                    <Calendar className="w-4 h-4 shrink-0 mt-0.5 text-stone-400" />
                    <span>
                      {formatReadableDate(w.date)}
                      {w.time ? ` · ${w.time}` : ''}
                    </span>
                  </p>
                  {w.venue && (
                    <p className="flex items-start gap-2">
                      <MapPin className="w-4 h-4 shrink-0 mt-0.5 text-stone-400" />
                      <span>
                        {w.venue}
                        {w.city ? `, ${w.city}` : ''}
                      </span>
                    </p>
                  )}
                  {!w.venue && w.city && (
                    <p className="flex items-start gap-2">
                      <MapPin className="w-4 h-4 shrink-0 mt-0.5 text-stone-400" />
                      <span>{w.city}</span>
                    </p>
                  )}
                  {w.eligibility && (
                    <p>
                      <span className="font-semibold text-stone-700">
                        Eligibility:{' '}
                      </span>
                      {w.eligibility}
                    </p>
                  )}
                  {w.mustBring && (
                    <p>
                      <span className="font-semibold text-stone-700">
                        Bring:{' '}
                      </span>
                      {w.mustBring}
                    </p>
                  )}
                  {/* A live drive with no venue is a verification gap, not a
                      complete listing: RSS snippets almost never carry the
                      venue or time. Flag it instead of presenting the card
                      as verified. Curated drives always carry a venue. */}
                  {w.live && !w.venue && (
                    <p className="px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold">
                      Venue & time not listed in the feed — open the post to
                      confirm before going.
                    </p>
                  )}
                  <p className="text-xs text-stone-400">Source: {w.source}</p>
                </div>
              </div>
              {/* Status switcher — same grid pattern as the Applications /
                  Referrals pipeline switchers in App.tsx. */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 bg-stone-50 p-2 rounded-xl border border-stone-200">
                {WALKIN_STATUSES.map((s) => {
                  const active = getWalkinStatus(w) === s;
                  return (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setWalkinStatus(w, s)}
                      className={`py-1 px-1 rounded text-[10px] font-semibold truncate ${
                        active
                          ? 'bg-emerald-800 text-white'
                          : 'bg-white text-stone-500 hover:bg-stone-200'
                      }`}
                    >
                      {s}
                    </button>
                  );
                })}
              </div>
              {w.url && (
                <a
                  href={w.url}
                  target="_blank"
                  rel="noreferrer"
                  className="jr-btn jr-btn-ghost jr-btn-sm self-start"
                >
                  View post <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
              {w.city.trim() &&
                ![homeCityLower, 'remote'].includes(
                  w.city.trim().toLowerCase()
                ) && (
                  <p className="px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-sm font-semibold">
                    Travel needed — {w.city} is outside {homeCity}. In-person
                    attendance is your decision; travel is never booked for
                    you.
                  </p>
                )}
              {w.notes && (
                <p className="text-sm text-stone-500">{w.notes}</p>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
