import { ExternalLink, RefreshCw } from 'lucide-react';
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
  const isBusy =
    nearbyStatus === 'locating' ||
    nearbyStatus === 'downloading' ||
    nearbyStatus === 'scanning';

  return (
    <section aria-label="Companies near me" className="jr-card shadow-sm">
      <div className="max-w-3xl mx-auto px-4 py-4 md:py-5">
        <div className="flex items-center gap-3 mb-3">
          <div className="min-w-0 flex-1">
            <h2 className="font-bold text-slate-900 leading-tight">
              Companies near me
            </h2>
            <p className="text-xs text-slate-500 leading-tight">
              {nearbyCity
                ? `${nearbyCity} · ${nearbyDirectoryCount} companies in the list · scanned live`
                : 'Resolving your city, then downloading its company list…'}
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
            onClick={() => onScanNearby()}
            disabled={!online || isBusy}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 text-white text-sm font-bold min-h-[44px] shadow-sm disabled:opacity-60 shrink-0"
          >
            <RefreshCw
              className={`w-4 h-4 ${isBusy ? 'animate-spin' : ''}`}
            />
            {isBusy ? 'Scanning…' : 'Scan now'}
          </button>
        </div>

        {nearbyCities.length > 0 && (
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <label
              htmlFor="nearby-city"
              className="text-xs font-bold text-slate-600"
            >
              City list
            </label>
            <select
              id="nearby-city"
              value={
                nearbyCities.find(
                  (c) => c.city === (nearbyPickedCity || nearbyCity)
                )?.slug || ''
              }
              onChange={(e) => {
                const picked = nearbyCities.find(
                  (c) => c.slug === e.target.value
                );
                if (picked) onScanNearby(picked.city);
              }}
              disabled={isBusy}
              className="px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-900"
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
            <span className="text-xs text-slate-400">
              downloads that city's company list, then scans it
            </span>
          </div>
        )}

        <p className="text-xs text-slate-500 mb-3">
          {nearbyStatus === 'locating' &&
            'Finding your city from your location…'}
          {nearbyStatus === 'downloading' &&
            'Downloading the company list for your city…'}
          {nearbyStatus === 'scanning' &&
            nearbyJob &&
            `Scanning ${nearbyJob.scanned}/${nearbyJob.total} companies — results appear as they arrive.`}
          {nearbyStatus === 'done' &&
            nearbyJob &&
            `Scan finished ${
              nearbyLastRun
                ? new Date(nearbyLastRun).toLocaleTimeString('en-IN', {
                    hour: 'numeric',
                    minute: '2-digit',
                  })
                : ''
            } · ${nearbyJob.feeds.ok}/${nearbyJob.feeds.checked} walk-in feeds ok · ${
              nearbyJob.summary.boardsFound
            } live ATS boards found`}
          {nearbyStatus === 'idle' &&
            'Press Scan now to check every company in your city.'}
          {!online && ' · You are offline.'}
        </p>

        {nearbyError && (
          <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-xl px-3 py-2 mb-3">
            {nearbyError}
          </p>
        )}

        {nearbyJob && (
          <div className="mb-4">
            <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-500 transition-all"
                style={{
                  width: `${Math.round(
                    (nearbyJob.scanned / Math.max(1, nearbyJob.total)) * 100
                  )}%`,
                }}
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 mt-1.5">
              <span>
                {nearbyJob.scanned}/{nearbyJob.total} companies checked
              </span>
              <span className="flex flex-wrap gap-2">
                <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-bold">
                  {nearbyJob.summary.withOpenings} with openings
                </span>
                <span className="px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 font-bold">
                  {nearbyJob.summary.fresherOpenings} fresher roles
                </span>
                {nearbyJob.summary.mentionedInWalkins > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 font-bold">
                    {nearbyJob.summary.mentionedInWalkins} in walk-in posts
                  </span>
                )}
              </span>
            </div>
          </div>
        )}

        {nearbyJob &&
          nearbyJob.results.filter((r) => r.openingCount > 0).length > 0 && (
            <div className="space-y-3">
              {nearbyJob.results
                .filter((r) => r.openingCount > 0)
                .map((r) => (
                  <article
                    key={r.name}
                    className="border border-slate-200 rounded-2xl p-4"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="font-bold text-slate-900 leading-tight">
                          {r.name}
                        </h3>
                        <p className="text-xs text-slate-500">
                          {r.city}
                          {r.distanceKm != null
                            ? ` · ${r.distanceKm} km away`
                            : ''}
                          {r.ats ? ` · ${r.ats} board` : ''}
                          {r.atsSource === 'discovered' ? ' (found live)' : ''}
                        </p>
                      </div>
                      <span className="shrink-0 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-xs font-bold">
                        {r.openingCount} open
                      </span>
                    </div>
                    <ul className="mt-2 space-y-1">
                      {r.openings.map((o) => (
                        <li
                          key={o.url || o.title}
                          className="text-sm text-slate-700 flex items-start gap-2"
                        >
                          <span className="mt-1.5 w-1 h-1 rounded-full bg-slate-400 shrink-0" />
                          <a
                            href={o.url || r.careersUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="hover:underline"
                          >
                            {o.title}
                            {o.fresherFriendly && (
                              <span className="ml-1.5 px-1.5 py-px rounded bg-sky-100 text-sky-700 text-[10px] font-bold">
                                fresher
                              </span>
                            )}
                            {o.location && (
                              <span className="text-slate-400">
                                {' '}
                                · {o.location}
                              </span>
                            )}
                          </a>
                        </li>
                      ))}
                    </ul>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      {r.careersUrl && (
                        <a
                          href={r.careersUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-bold"
                        >
                          Careers page <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                      {r.feedMention && (
                        <span className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2 py-1">
                          {r.feedMention.count} recent walk-in post
                          {r.feedMention.count === 1 ? '' : 's'}
                        </span>
                      )}
                    </div>
                  </article>
                ))}
            </div>
          )}

        {nearbyJob &&
          nearbyJob.results.filter((r) => r.openingCount === 0).length > 0 && (
            <details className="mt-4">
              <summary className="cursor-pointer text-sm font-bold text-slate-700">
                {nearbyJob.results.filter((r) => r.openingCount === 0).length}{' '}
                companies checked with nothing open
              </summary>
              <ul className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {nearbyJob.results
                  .filter((r) => r.openingCount === 0)
                  .map((r) => (
                    <li
                      key={r.name}
                      className="text-sm text-slate-600 flex items-center justify-between gap-2 border border-slate-100 rounded-lg px-2.5 py-1.5"
                    >
                      <span className="truncate">{r.name}</span>
                      {r.careersUrl ? (
                        <a
                          href={r.careersUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-xs text-emerald-700 font-bold shrink-0"
                        >
                          check
                        </a>
                      ) : (
                        <span className="text-xs text-slate-400 shrink-0">
                          no board
                        </span>
                      )}
                    </li>
                  ))}
              </ul>
            </details>
          )}

        {nearbyJob &&
          nearbyJob.results.length === 0 &&
          nearbyStatus === 'scanning' && (
            <p className="text-sm text-slate-500 py-6 text-center">
              Checking the first companies…
            </p>
          )}
      </div>
    </section>
  );
}
