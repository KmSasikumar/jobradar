import { useState } from 'react';
import { ArrowUpRight, Building2, ChevronDown, Compass, MapPin, Plus, RefreshCw, Sparkles } from 'lucide-react';
import type { NearbyScanJob } from '../../types/jobradar';
import { DiscoverySearchField } from '../DiscoverySearchField';

export interface QuickTrackPayload {
  company: string;
  role: string;
  location: string;
  link?: string;
  platform?: 'Company site' | 'Other';
  notes?: string;
}

export interface NearbyCompaniesTabProps {
  nearbyCity: string;
  nearbyDirectoryCount: number;
  online: boolean;
  nearbyStatus: 'idle' | 'locating' | 'downloading' | 'scanning' | 'done' | 'error';
  nearbyCities: Array<{ slug: string; city: string; count: number }>;
  locationLabel: string;
  nearbyPickedCity: string;
  nearbyJob: NearbyScanJob | null;
  nearbyLastRun: number;
  nearbyError: string;
  onScanNearby: (city?: string) => void;
  onTrackRole?: (payload: QuickTrackPayload) => void;
}

export function NearbyCompaniesTab({
  nearbyCity, nearbyDirectoryCount, online, nearbyStatus, nearbyCities,
  locationLabel, nearbyPickedCity, nearbyJob, nearbyLastRun, nearbyError, onScanNearby, onTrackRole,
}: NearbyCompaniesTabProps) {
  const [query, setQuery] = useState('');
  const [fresherOnly, setFresherOnly] = useState(false);
  const city = nearbyPickedCity || nearbyCity || 'your area';
  const busy = ['locating', 'downloading', 'scanning'].includes(nearbyStatus);
  const term = query.trim().toLowerCase();
  const results = nearbyJob?.results || [];
  const matches = (value: string | null) => (value || '').toLowerCase().includes(term);
  const companies = results.map(company => ({
    ...company,
    roles: company.openings.filter(role =>
      (!fresherOnly || role.fresherFriendly) &&
      [company.name, company.ats, role.title, role.location].some(matches)),
  })).filter(company => company.roles.length);
  const checked = results.filter(company => !company.openingCount &&
    [company.name, company.ats, company.city].some(matches));
  const progress = Math.round(100 * (nearbyJob?.scanned || 0) / Math.max(1, nearbyJob?.total || 0));
  const messages = {
    idle: 'Scan local career boards to find current openings.',
    locating: 'Finding your city…',
    downloading: 'Loading the local company directory…',
    scanning: 'Checking career boards. Openings appear as they are found.',
    done: nearbyJob ? `${nearbyJob.summary.boardsFound} hiring boards found · ${nearbyJob.feeds.ok}/${nearbyJob.feeds.checked} walk-in feeds synced` : 'Scan complete.',
    error: 'The scan could not finish.',
  };

  return (
    <section aria-label="Companies near me" className="space-y-4">
      <header className="jr-discovery-hero jr-discovery-hero--companies p-5 sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-5">
          <div className="min-w-0 space-y-3">
            <span className="jr-discovery-location"><MapPin size={14} />{locationLabel}</span>
            <h2 className="jr-discovery-title">Companies hiring in <em>{city}</em></h2>
            <p className="jr-discovery-description">{messages[nearbyStatus]} {!online && 'You are offline.'}</p>
            <div className="flex flex-wrap items-center gap-2">
              {nearbyCities.length > 0 && (
                <label className="jr-discovery-city-picker"><Compass size={16} />
                  <select aria-label="City list" className="nearby-city-select"
                    value={nearbyCities.find(c => c.city === nearbyPickedCity)?.slug || ''}
                    onChange={event => onScanNearby(nearbyCities.find(c => c.slug === event.target.value)?.city || '')}>
                    <option value="">{locationLabel}</option>
                    <option value="detect">Detect my city again</option>
                    {nearbyCities.map(c => <option key={c.slug} value={c.slug}>{c.city} ({c.count})</option>)}
                  </select>
                </label>
              )}
              <button type="button" className="jr-discovery-action jr-discovery-action-primary" disabled={busy || !online} onClick={() => onScanNearby()}>
                <RefreshCw size={16} className={busy ? 'animate-spin' : ''} />{busy ? 'Scanning…' : 'Scan city boards'}
              </button>
            </div>
          </div>
          <dl className="jr-discovery-metrics grid-cols-3">
            <div><dt>Directory</dt><dd>{nearbyDirectoryCount}</dd></div>
            <div><dt>Hiring</dt><dd>{nearbyJob?.summary.withOpenings ?? '—'}</dd></div>
            <div><dt>Fresher roles</dt><dd>{nearbyJob?.summary.fresherOpenings ?? '—'}</dd></div>
          </dl>
        </div>
        {nearbyJob && <div className="jr-discovery-progress mt-5 pt-3">
          <p className="jr-discovery-progress-meta">{nearbyJob.scanned} of {nearbyJob.total} companies checked
            {nearbyStatus === 'done' && nearbyLastRun > 0 && ` · Finished ${new Date(nearbyLastRun).toLocaleTimeString([], {hour:'numeric', minute:'2-digit'})}`}
          </p>
          <progress className="jr-scan-progress" aria-label="Companies checked" max={100} value={progress} />
        </div>}
        {nearbyError && <p role="alert" className="jr-discovery-error mt-3">{nearbyError}</p>}
      </header>
      <div className="jr-card jr-discovery-filters flex flex-wrap items-center gap-3">
        <DiscoverySearchField label="Search hiring companies" placeholder="Company, role, location, or hiring platform" value={query} onChange={setQuery} />
        <button type="button" className="jr-discovery-filter-chip jr-discovery-city-chip" aria-pressed={fresherOnly} onClick={() => setFresherOnly(!fresherOnly)}>
          <Sparkles size={15} /> Fresher-friendly only
        </button>
      </div>
      {companies.length > 0 ? <>
        <h3 className="jr-h3 flex items-center gap-2">Hiring companies <span className="jr-chip jr-chip-mute">{companies.length}</span></h3>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {companies.map(company => <article className="jr-card jr-card-hover flex flex-col gap-4 p-5" key={company.name}>
            <div className="flex items-center gap-3">
              <span className="jr-company-mark" aria-hidden="true">{company.name.slice(0,2).toUpperCase()}</span>
              <div className="min-w-0 flex-1"><h4 className="font-display font-bold break-words">{company.name}</h4>
                <p className="text-xs text-stone-500">{[company.city, company.distanceKm != null && `${company.distanceKm} km`, company.ats, company.atsSource === 'discovered' && 'Live board'].filter(Boolean).join(' · ')}</p>
              </div>
              <span className="jr-chip jr-chip-ok">{company.roles.length} open</span>
            </div>
            <ul className="space-y-2">{company.roles.map(role => <li key={role.url || role.title} className="flex items-stretch gap-2">
              <a className="jr-opening-link flex-1" href={role.url || company.careersUrl} target="_blank" rel="noreferrer">
                <span><strong>{role.title}</strong><small className="block text-stone-500">{[role.location,role.fresherFriendly && 'Fresher-friendly'].filter(Boolean).join(' · ')}</small></span><ArrowUpRight size={16} className="shrink-0"/>
              </a>
              {onTrackRole && (
                <button
                  type="button"
                  title="Track this role in Applications"
                  aria-label={`Track ${role.title} at ${company.name}`}
                  onClick={() => onTrackRole({
                    company: company.name,
                    role: role.title,
                    location: role.location || company.city || city,
                    link: role.url || company.careersUrl || '',
                    platform: 'Company site',
                    notes: company.ats ? `Found via ${company.ats} board` : 'Found via Companies near me',
                  })}
                  className="jr-btn jr-btn-soft !h-auto !px-3 shrink-0"
                >
                  <Plus size={14} />
                  <span className="hidden sm:inline text-xs">Track</span>
                </button>
              )}
            </li>)}</ul>
            <div className="mt-auto flex flex-wrap items-center justify-between gap-2">
              {company.careersUrl && <a className="jr-btn jr-btn-ghost jr-btn-sm" href={company.careersUrl} target="_blank" rel="noreferrer">Careers page <ArrowUpRight size={14}/></a>}
              {company.feedMention && <span className="jr-chip jr-chip-warn">{company.feedMention.count} walk-in mentions</span>}
            </div>
          </article>)}
        </div>
      </> : <div className="jr-card jr-results-empty" role="status">
        <Building2 size={24} aria-hidden="true" />
        <h3>{busy ? 'Checking for openings…' : term || fresherOnly ? 'No matching openings' : nearbyStatus === 'done' ? 'No current openings found' : 'No openings listed yet'}</h3>
        {(term || fresherOnly) && <button type="button" className="jr-btn jr-btn-ghost" onClick={() => {setQuery(''); setFresherOnly(false);}}>Clear filters</button>}
      </div>}
      {!fresherOnly && checked.length > 0 && <details className="jr-card p-4">
        <summary className="flex cursor-pointer items-center justify-between gap-2 font-semibold">
          Checked companies without listed openings ({checked.length}) <ChevronDown className="jr-disclosure-arrow shrink-0" size={18}/>
        </summary>
        <ul className="mt-3 grid gap-2 sm:grid-cols-2">{checked.map(company => <li key={company.name} className="jr-checked-company">
          <span>{company.name}</span>
          {company.careersUrl && <a href={company.careersUrl} target="_blank" rel="noreferrer" className="jr-btn jr-btn-ghost jr-btn-sm">Careers <ArrowUpRight size={13}/></a>}
        </li>)}</ul>
      </details>}
    </section>
  );
}
