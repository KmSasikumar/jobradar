import { useDeferredValue, useMemo, useState } from 'react';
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
  compact?: boolean;
  nearbyCity: string;
  nearbyDirectoryCount: number;
  online: boolean;
  nearbyStatus: 'idle' | 'locating' | 'downloading' | 'scanning' | 'done' | 'error';
  nearbyCities: Array<{ slug: string; city: string; count: number }>;
  locationLabel: string;
  nearbyPickedCity: string;
  allCities: boolean;
  nearbyJob: NearbyScanJob | null;
  nearbyLastRun: number;
  nearbyError: string;
  onScanNearby: (city?: string) => void;
  onTrackRole?: (payload: QuickTrackPayload) => void;
}

export function NearbyCompaniesTab({
  compact = false, nearbyCity, nearbyDirectoryCount, online, nearbyStatus, nearbyCities,
  locationLabel, nearbyPickedCity, allCities, nearbyJob, nearbyLastRun, nearbyError, onScanNearby, onTrackRole,
}: NearbyCompaniesTabProps) {
  const [query, setQuery] = useState('');
  const [fresherOnly, setFresherOnly] = useState(false);
  const [checkedOpen, setCheckedOpen] = useState(false);
  const [checkedLimit, setCheckedLimit] = useState(30);
  const [roleLimits, setRoleLimits] = useState<Record<string, number>>({});
  const term = useDeferredValue(query).trim().toLowerCase();
  const city = allCities ? 'all indexed cities' : nearbyPickedCity || nearbyCity || 'your area';
  const pageSize = compact ? 8 : 30;
  const rolePageSize = compact ? 3 : 10;
  const [companyPages, setCompanyPages] = useState(1);
  const companyLimit = companyPages * pageSize;
  const busy = ['locating', 'downloading', 'scanning'].includes(nearbyStatus);
  const results = nearbyJob?.results;
  const { companies, checked } = useMemo(() => {
    const matches = (value: string | null) => (value || '').toLowerCase().includes(term);
    const rows = results || [];
    const hiring = rows.map(company => ({
      ...company,
      roles: company.openings.filter(role =>
        (!fresherOnly || role.fresherFriendly) &&
        [company.name, company.city, company.ats, role.title, role.location].some(matches)),
    })).filter(company => company.roles.length);
    const withoutOpenings = rows.filter(company => !company.openingCount &&
      [company.name, company.ats, company.city].some(matches));
    return { companies: hiring, checked: withoutOpenings };
  }, [results, term, fresherOnly]);
  const progress = Math.round(100 * (nearbyJob?.scanned || 0) / Math.max(1, nearbyJob?.total || 0));
  const messages = {
    idle: 'Scan local career boards to find current openings.',
    locating: 'Finding your city…',
    downloading: 'Loading the local company directory…',
    scanning: 'Checking career boards. Openings appear as they are found.',
    done: 'Scan complete. Open a posting to see its current application instructions.',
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
            <div className="jr-company-scan-actions flex flex-wrap items-center gap-2">
              {nearbyCities.length > 0 && (
                <label className="jr-discovery-city-picker"><Compass size={16} />
                  <select aria-label="City list" className="nearby-city-select"
                    value={allCities ? 'all' : nearbyCities.find(c => c.city === nearbyPickedCity)?.slug || ''}
                    onChange={event => {
                      const selected = event.target.value;
                      setCompanyPages(1);
                      onScanNearby(selected === 'all' ? 'all' : nearbyCities.find(c => c.slug === selected)?.city || '');
                    }}>
                    <option value="">{locationLabel}</option>
                    <option value="all">All indexed cities ({nearbyCities.reduce((sum, entry) => sum + entry.count, 0)})</option>
                    <option value="detect">Detect my city again</option>
                    {nearbyCities.map(c => <option key={c.slug} value={c.slug}>{c.city} ({c.count})</option>)}
                  </select>
                </label>
              )}
              <button type="button" className="jr-discovery-action jr-discovery-action-primary" disabled={busy || !online} onClick={() => onScanNearby()}>
                <RefreshCw size={16} className={busy ? 'animate-spin' : ''} />{busy ? 'Scanning…' : allCities ? 'Scan all companies' : 'Scan city boards'}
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
        <DiscoverySearchField label="Search hiring companies" placeholder="Company, role, location, or hiring platform" value={query} onChange={value => { setQuery(value); setCompanyPages(1); }} />
        <button type="button" className="jr-discovery-filter-chip jr-discovery-city-chip" aria-pressed={fresherOnly} onClick={() => setFresherOnly(!fresherOnly)}>
          <Sparkles size={15} /> Fresher-friendly only
        </button>
      </div>
      {companies.length > 0 ? <>
        <h3 className="jr-h3 flex items-center gap-2">Hiring companies <span className="jr-chip jr-chip-mute">{companies.length}</span></h3>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {companies.slice(0, companyLimit).map(company => <article className="jr-company-result jr-card jr-card-hover min-w-0 flex flex-col gap-4 p-4 sm:p-5" key={`${company.city}:${company.name}`}>
            <div className="flex items-center gap-3">
              <span className="jr-company-mark" aria-hidden="true">{company.name.slice(0,2).toUpperCase()}</span>
              <div className="min-w-0 flex-1"><h4 className="font-display font-bold break-words">{company.name}</h4>
                <p className="text-xs text-stone-500">{[company.city, company.distanceKm != null && `${company.distanceKm} km`, company.ats, company.atsSource === 'discovered' && 'Live board'].filter(Boolean).join(' · ')}</p>
              </div>
              <span className="jr-chip jr-chip-ok">{company.roles.length} open</span>
            </div>
            <ul className="space-y-2">{company.roles.slice(0, roleLimits[JSON.stringify([company.city, company.name])] || rolePageSize).map(role => <li key={role.url || role.title} className="flex items-stretch gap-2">
              <a className="jr-opening-link flex-1" href={role.url} target="_blank" rel="noreferrer">
                <span><strong>{role.title}</strong><small className="block text-stone-500">{[role.location || 'Location not specified',role.fresherFriendly && 'Fresher-friendly'].filter(Boolean).join(' · ')}</small></span><ArrowUpRight size={16} className="shrink-0"/>
              </a>
              {onTrackRole && (
                <button
                  type="button"
                  title="Track this role in Applications"
                  aria-label={`Track ${role.title} at ${company.name}`}
                  onClick={() => onTrackRole({
                    company: company.name,
                    role: role.title,
                    location: role.location || 'Location not specified',
                    link: role.url,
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
            {company.roles.length > (roleLimits[JSON.stringify([company.city, company.name])] || rolePageSize) && (
              <button type="button" className="jr-btn jr-btn-ghost jr-btn-sm self-start"
                onClick={() => setRoleLimits(limits => ({ ...limits, [JSON.stringify([company.city, company.name])]: (limits[JSON.stringify([company.city, company.name])] || rolePageSize) + rolePageSize }))}>
                Show more openings at {company.name}
              </button>
            )}
            <div className="mt-auto flex flex-wrap items-center justify-between gap-2">
              {company.careersUrl && <a className="jr-btn jr-btn-ghost jr-btn-sm" href={company.careersUrl} target="_blank" rel="noreferrer">Careers page <ArrowUpRight size={14}/></a>}
              {company.feedMention && <span className="jr-chip jr-chip-warn">{company.feedMention.count} walk-in mentions</span>}
            </div>
          </article>)}
        </div>
        {companies.length > companyLimit && (
          <button type="button" className="jr-btn jr-btn-ghost" onClick={() => setCompanyPages(pages => pages + 1)}>
            Show more hiring companies
          </button>
        )}
      </> : <div className="jr-card jr-results-empty" role="status">
        <Building2 size={24} aria-hidden="true" />
        <h3>{busy ? 'Checking for openings…' : term || fresherOnly ? 'No matching openings' : nearbyStatus === 'done' ? 'No openings confirmed in this scan' : 'No openings listed yet'}</h3>
        {(term || fresherOnly) && <button type="button" className="jr-btn jr-btn-ghost" onClick={() => {setQuery(''); setFresherOnly(false);}}>Clear filters</button>}
      </div>}
      {!fresherOnly && checked.length > 0 && <details className="jr-card p-4" onToggle={event => setCheckedOpen(event.currentTarget.open)}>
        <summary className="flex cursor-pointer items-center justify-between gap-2 font-semibold">
          Directory companies without confirmed openings ({checked.length}) <ChevronDown className="jr-disclosure-arrow shrink-0" size={18}/>
        </summary>
        {checkedOpen && <ul className="mt-3 grid gap-2 sm:grid-cols-2">{checked.slice(0, checkedLimit).map(company => <li key={`${company.city}:${company.name}`} className="jr-checked-company">
          <span>{company.name}<small className="block text-stone-500">
            {company.status === 'error' ? 'Source unavailable' : company.status === 'no-board' ? 'No machine-readable source found' : 'No matching openings on source'}
          </small></span>
          {(company.careersUrl || company.sourceUrl) && (
            <a href={company.careersUrl || company.sourceUrl} target="_blank" rel="noreferrer" className="jr-btn jr-btn-ghost jr-btn-sm">
              {company.careersUrl ? 'Careers' : 'Source'} <ArrowUpRight size={13}/>
            </a>
          )}
        </li>)}</ul>}
        {checkedOpen && checked.length > checkedLimit && (
          <button type="button" className="jr-btn jr-btn-ghost mt-3" onClick={() => setCheckedLimit(limit => limit + 30)}>
            Show more companies
          </button>
        )}
      </details>}
    </section>
  );
}
