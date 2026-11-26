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
    <section aria-label="Companies near me" className="space-y-4">
      {/* Header card — same jr-card / jr-h2 / jr-chip / jr-btn language as the
          dashboard header and the Applications/Referrals filter cards. */}
      <div className="jr-card p-4 sm:p-5 space-y-3">
        {/* Header stacks on phones (title on its own row, actions below) so
            the title never gets squeezed by the nowrap Scan button; single
            row from sm up, as on desktop. */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="min-w-0 flex-1">
            <h2 className="jr-h2 leading-tight">Companies near me</h2>
            <p className="text-xs text-stone-500 leading-tight">
              {nearbyCity
                ? `${nearbyCity} · ${nearbyDirectoryCount} companies in the list · scanned live`
                : 'Resolving your city, then downloading its company list…'}
            </p>
          </div>
          <div className="flex items-center gap-3">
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
              onClick={() => onScanNearby()}
              disabled={!online || isBusy}
              className="jr-btn jr-btn-primary min-h-[44px] md:min-h-0 shrink-0 flex-1 sm:flex-none disabled:opacity-60"
            >
              <RefreshCw
                className={`w-4 h-4 ${isBusy ? 'animate-spin' : ''}`}
              />
              {isBusy ? 'Scanning…' : 'Scan now'}
            </button>
          </div>
        </div>

        {nearbyCities.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <label
              htmlFor="nearby-city"
              className="text-xs font-bold text-stone-600"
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
              className="min-h-[44px] md:min-h-0 px-3 py-2 rounded-lg bg-stone-50 border border-stone-200 text-sm text-stone-900"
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
            <span className="text-xs text-stone-400">
              downloads that city's company list, then scans it
            </span>
          </div>
        )}

        <p className="text-xs text-stone-500">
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
          <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
            {nearbyError}
          </p>
        )}

        {nearbyJob && (
          <div>
            <div className="h-1.5 bg-stone-200 rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-800 transition-all"
                style={{
                  width: `${Math.round(
                    (nearbyJob.scanned / Math.max(1, nearbyJob.total)) * 100
                  )}%`,
                }}
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-500 mt-1.5">
              <span>
                {nearbyJob.scanned}/{nearbyJob.total} companies checked
              </span>
              <span className="flex flex-wrap gap-2">
                <span className="jr-chip jr-chip-ok">
                  {nearbyJob.summary.withOpenings} with openings
                </span>
                <span className="jr-chip jr-chip-mute">
                  {nearbyJob.summary.fresherOpenings} fresher roles
                </span>
                {nearbyJob.summary.mentionedInWalkins > 0 && (
                  <span className="jr-chip jr-chip-warn">
                    {nearbyJob.summary.mentionedInWalkins} in walk-in posts
                  </span>
                )}
              </span>
            </div>
          </div>
        )}
      </div>

      {nearbyJob &&
        nearbyJob.results.filter((r) => r.openingCount > 0).length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {nearbyJob.results
              .filter((r) => r.openingCount > 0)
              .map((r) => (
                <article
                  key={r.name}
                  className="jr-card jr-card-hover flex flex-col gap-3 p-5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-base font-bold text-stone-900 leading-tight">
                        {r.name}
                      </h3>
                      <p className="text-xs text-stone-500">
                        {r.city}
                        {r.distanceKm != null
                          ? ` · ${r.distanceKm} km away`
                          : ''}
                        {r.ats ? ` · ${r.ats} board` : ''}
                        {r.atsSource === 'discovered' ? ' (found live)' : ''}
                      </p>
                    </div>
                    <span className="shrink-0 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-800/15 text-emerald-700 border border-emerald-800/30">
                      {r.openingCount} open
                    </span>
                  </div>
                  <ul className="space-y-1">
                    {r.openings.map((o) => (
                      <li
                        key={o.url || o.title}
                        className="text-sm text-stone-700 flex items-start gap-2"
                      >
                        <span className="mt-1.5 w-1 h-1 rounded-full bg-stone-400 shrink-0" />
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
                            <span className="text-stone-400">
                              {' '}
                              · {o.location}
                            </span>
                          )}
                        </a>
                      </li>
                    ))}
                  </ul>
                  <div className="mt-auto flex flex-wrap items-center gap-2">
                    {r.careersUrl && (
                      <a
                        href={r.careersUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="jr-btn jr-btn-ghost jr-btn-sm"
                      >
                        Careers page <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                    {r.feedMention && (
                      <span className="jr-chip jr-chip-warn">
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
          <details className="jr-card p-4 sm:p-5">
            <summary className="cursor-pointer text-sm font-bold text-stone-700">
              {nearbyJob.results.filter((r) => r.openingCount === 0).length}{' '}
              companies checked with nothing open
            </summary>
            <ul className="mt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5">
              {nearbyJob.results
                .filter((r) => r.openingCount === 0)
                .map((r) => (
                  <li
                    key={r.name}
                    className="text-sm text-stone-600 flex items-center justify-between gap-2 border border-stone-100 rounded-lg px-2.5 py-1.5"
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
                      <span className="text-xs text-stone-400 shrink-0">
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
          <p className="text-sm text-stone-500 py-6 text-center">
            Checking the first companies…
          </p>
        )}
    </section>
  );
}
