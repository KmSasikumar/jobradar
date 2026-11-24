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
    <section aria-label="Walk-in drives" className="jr-card shadow-sm">
      <div className="max-w-5xl mx-auto px-4 pt-4 pb-28 md:pt-6 md:pb-8">
        <div className="flex items-center gap-3 mb-3">
          <button
            type="button"
            onClick={onBackToDashboard}
            className="flex items-center gap-1 px-3 py-2 jr-card text-sm font-bold text-slate-700 min-h-[44px] shadow-sm shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            Dashboard
          </button>
          <div className="min-w-0 flex-1">
            <h2 className="font-bold text-slate-900 leading-tight">
              Walk-ins near me
            </h2>
            <p className="text-xs text-slate-500 leading-tight">
              {walkinScanStatus === 'locating'
                ? 'Finding your city from your location…'
                : `${homeCity} first · ${sortedWalkins.length} ${
                    sortedWalkins.length === 1 ? 'drive' : 'drives'
                  } · scanned live`}
            </p>
          </div>
          <span
            className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold border ${
              online
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : 'bg-red-50 text-red-700 border-red-200'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                online ? 'bg-emerald-500' : 'bg-red-500'
              }`}
            />
            {online ? 'Live' : 'Offline'}
          </span>
          <button
            type="button"
            onClick={() => onRefreshWalkins(true)}
            disabled={!online || isBusy}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 text-white text-sm font-bold min-h-[44px] shadow-sm disabled:opacity-60 shrink-0"
          >
            <RefreshCw className={`w-4 h-4 ${isBusy ? 'animate-spin' : ''}`} />
            {isBusy ? 'Scanning…' : 'Scan now'}
          </button>
        </div>

        <p className="text-xs text-slate-500 mb-3">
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
                  className="inline-block w-2 h-2 rounded-full bg-emerald-500 mr-1.5 align-middle"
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
          <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-xl px-3 py-2 mb-3">
            {walkinsRefreshError}
          </p>
        )}

        {walkinJob && (walkinScanStatus === 'scanning' || walkinScanStatus === 'done') && (
          <div className="mb-4">
            <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-500 transition-all"
                style={{
                  width: `${Math.round(
                    (walkinJob.scanned / Math.max(1, walkinJob.total)) * 100
                  )}%`,
                }}
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 mt-1.5">
              <span>
                {walkinJob.scanned}/{walkinJob.total} feeds checked
              </span>
              <span className="flex flex-wrap gap-2">
                <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-bold">
                  {sortedWalkins.length} upcoming drives
                </span>
                <span className="px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 font-bold">
                  {walkinJob.feedsOk} feeds ok
                </span>
              </span>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 mb-4">
          {walkinCityOptions.map((c) => (
            <button
              key={c.key}
              type="button"
              onClick={() => setWalkinCityFilter(c.key)}
              className={`px-3 py-1.5 rounded-full text-xs font-bold min-h-[36px] ${
                walkinCityFilter === c.key
                  ? 'bg-emerald-600 text-white'
                  : 'bg-white border border-slate-200 text-slate-700'
              }`}
            >
              {c.label} · {c.count}
            </button>
          ))}
          <span className="w-px h-6 bg-slate-200 mx-1" aria-hidden="true" />
          {(['TODAY', 'THIS_WEEK', 'ALL'] as const).map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setWalkinDateFilter(d)}
              className={`px-3 py-1.5 rounded-full text-xs font-bold min-h-[36px] ${
                walkinDateFilter === d
                  ? 'bg-emerald-600 text-white'
                  : 'bg-white border border-slate-200 text-slate-700'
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
          <p className="text-sm text-slate-500 py-8 text-center">
            Checking the first walk-in feeds…
          </p>
        ) : sortedWalkins.length === 0 ? (
          <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-6 text-center">
            <MapPin className="w-10 h-10 text-emerald-600 mx-auto mb-3 opacity-80" />
            <h3 className="text-base font-bold text-slate-900">
              No walk-ins near you right now
            </h3>
            <p className="text-sm text-slate-500 mt-1.5">
              Tap Scan now above to search the walk-in feeds live right now.
            </p>
          </div>
        ) : filteredWalkins.length === 0 ? (
          <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-6 text-center">
            <MapPin className="w-10 h-10 text-emerald-600 mx-auto mb-3 opacity-80" />
            <h3 className="text-base font-bold text-slate-900">
              No drives match these filters
            </h3>
            <p className="text-sm text-slate-500 mt-1.5">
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
              className="mt-3 px-3 py-2 rounded-xl bg-emerald-600 text-white text-sm font-bold"
            >
              Clear filters
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredWalkins.map((w, i) => (
              <article
                key={`${w.company}-${w.date}-${i}`}
                className="jr-card p-4 shadow-sm"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="font-bold text-slate-900 leading-tight">
                      {w.company}
                    </h3>
                    <p className="text-sm text-slate-700 mt-0.5">{w.role}</p>
                  </div>
                  <div className="shrink-0 flex flex-col items-end gap-1">
                    {w.live && (
                      <span className="px-2 py-0.5 rounded-full bg-sky-100 text-sky-700 text-xs font-bold">
                        Live
                      </span>
                    )}
                    {w.seeded && (
                      <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 text-xs font-bold">
                        Sample
                      </span>
                    )}
                    {w.roundup && (
                      <span className="px-2 py-0.5 rounded-full bg-violet-100 text-violet-700 text-xs font-bold">
                        Roundup
                      </span>
                    )}
                    <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-xs font-bold">
                      {formatReadableDate(w.date)}
                    </span>
                  </div>
                </div>
                <div className="mt-3 space-y-1.5 text-sm text-slate-600">
                  <p className="flex items-start gap-2">
                    <Calendar className="w-4 h-4 shrink-0 mt-0.5 text-slate-400" />
                    <span>
                      {formatReadableDate(w.date)}
                      {w.time ? ` · ${w.time}` : ''}
                    </span>
                  </p>
                  {w.venue && (
                    <p className="flex items-start gap-2">
                      <MapPin className="w-4 h-4 shrink-0 mt-0.5 text-slate-400" />
                      <span>
                        {w.venue}
                        {w.city ? `, ${w.city}` : ''}
                      </span>
                    </p>
                  )}
                  {!w.venue && w.city && (
                    <p className="flex items-start gap-2">
                      <MapPin className="w-4 h-4 shrink-0 mt-0.5 text-slate-400" />
                      <span>{w.city}</span>
                    </p>
                  )}
                  {w.eligibility && (
                    <p>
                      <span className="font-semibold text-slate-700">
                        Eligibility:{' '}
                      </span>
                      {w.eligibility}
                    </p>
                  )}
                  {w.mustBring && (
                    <p>
                      <span className="font-semibold text-slate-700">
                        Bring:{' '}
                      </span>
                      {w.mustBring}
                    </p>
                  )}
                  <p className="text-xs text-slate-400">Source: {w.source}</p>
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {WALKIN_STATUSES.map((s) => {
                    const active = getWalkinStatus(w) === s;
                    return (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setWalkinStatus(w, s)}
                        className={`px-2.5 py-1 rounded-full text-xs font-bold min-h-[32px] ${
                          active
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-100 text-slate-600'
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
                    className="mt-3 inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-slate-900 text-white text-sm font-bold"
                  >
                    View post <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
                {w.city.trim() &&
                  ![homeCityLower, 'remote'].includes(
                    w.city.trim().toLowerCase()
                  ) && (
                    <p className="mt-3 px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-sm font-semibold">
                      Travel needed — {w.city} is outside {homeCity}. In-person
                      attendance is your decision; travel is never booked for
                      you.
                    </p>
                  )}
                {w.notes && (
                  <p className="mt-2 text-sm text-slate-500">{w.notes}</p>
                )}
              </article>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
