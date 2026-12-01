import fs from 'fs';
import path from 'path';

// ==================== COMPANY DIRECTORY (per city) ====================
// The "near me" scan works off a per-city company list that the client
// downloads when its location resolves to a city. The lists live in
// server/data/companies/<slug>.json with an index in companies/index.json,
// so adding a city or a company is a data edit, not a code change.
//
// A row is: { name, website, city, ats, atsToken, careersUrl, lat, lon }
//   ats        'greenhouse' | 'lever' | 'ashby' | 'smartrecruiters' | null
//   atsToken   the board token, when known (null -> discovered at scan time)
//   careersUrl optional verified careers page (falls back to website/careers)
//   lat/lon    optional; null means the company is in the city but its
//              distance from the user is unknown

export interface CompanyRow {
  name: string;
  website: string;
  city: string;
  ats: string | null;
  atsToken: string | null;
  careersUrl?: string | null;
  sourceUrl?: string | null;
  lat: number | null;
  lon: number | null;
}

export interface CityMeta {
  slug: string;
  city: string;
  aliases: string[];
  count: number;
}

export interface CityDirectory extends CityMeta {
  updatedAt: string;
  companies: CompanyRow[];
}

const DATA_DIR = path.join(__dirname, '..', 'data', 'companies');
const INDEX_FILE = path.join(DATA_DIR, 'index.json');

function readJson<T>(file: string): T | null {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as T;
  } catch {
    return null;
  }
}

export function listCities(): CityMeta[] {
  const index = readJson<{ cities: CityMeta[] }>(INDEX_FILE);
  if (!index || !Array.isArray(index.cities)) return [];
  return index.cities.map((c) => ({
    slug: c.slug,
    city: c.city,
    aliases: Array.isArray(c.aliases) ? c.aliases : [],
    count: Number(c.count) || 0,
  }));
}

// Map a free-text city ("Bangalore", "Gurgaon", "Secunderabad") to a slug.
export function resolveCitySlug(text: string): string | null {
  if (!text) return null;
  const t = text.trim().toLowerCase();
  const cities = listCities();
  const primary = t.split(',')[0].trim();
  const exact = cities.find(c => c.slug === primary || c.city.toLowerCase() === primary);
  if (exact) return exact.slug;
  const alias = cities.find(c => c.aliases.includes(t));
  if (alias) return alias.slug;
  // Geocoders can return "City, State" or a district name. Prefer the
  // most specific place name or alias that appears as a whole phrase.
  const words = ` ${t.replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;
  let best: { slug: string; length: number } | undefined;
  for (const c of cities) {
    for (const name of [c.city.toLowerCase(), ...c.aliases]) {
      const phrase = name.replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
      if (phrase && words.includes(` ${phrase} `) && phrase.length > (best?.length ?? 0)) {
        best = { slug: c.slug, length: phrase.length };
      }
    }
  }
  return best?.slug ?? null;
}

export function loadCityDirectory(slug: string): CityDirectory | null {
  const meta = listCities().find((c) => c.slug === slug);
  if (!meta) return null;
  const file = readJson<CityDirectory>(path.join(DATA_DIR, `${slug}.json`));
  if (!file || !Array.isArray(file.companies)) return null;
  return {
    ...meta,
    updatedAt: file.updatedAt || '',
    companies: file.companies.map((c) => ({
      name: String(c.name || '').trim(),
      website: String(c.website || '').trim(),
      city: String(c.city || meta.city).trim(),
      ats: c.ats ? String(c.ats) : null,
      atsToken: c.atsToken ? String(c.atsToken) : null,
      careersUrl: c.careersUrl ? String(c.careersUrl) : null,
      sourceUrl: c.sourceUrl ? String(c.sourceUrl) : null,
      lat: typeof c.lat === 'number' ? c.lat : null,
      lon: typeof c.lon === 'number' ? c.lon : null,
    })).filter((c) => c.name),
  };
}

// Reverse-geocode coordinates to a city name (Nominatim, free, no key).
// Best effort: an empty string means "could not tell", and the caller decides.
export async function cityFromCoords(lat: number, lng: number): Promise<string> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const r = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=10`,
      { signal: ctrl.signal, headers: { 'User-Agent': 'JobRadar/0.2 (personal job intelligence)' } }
    );
    if (!r.ok) return '';
    const j: any = await r.json();
    const city = j?.address?.city || j?.address?.town || j?.address?.village || j?.address?.state_district || '';
    return String(city || '');
  } catch {
    return '';
  } finally {
    clearTimeout(timer);
  }
}

// Distance in km, when both ends have coordinates.
export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

export const ALL_COMPANY_CITIES = 'all';

export function loadAllCompanyCities(): CityDirectory {
  const directories = listCities().map(({ slug }) => loadCityDirectory(slug))
    .filter((directory): directory is CityDirectory => directory !== null);
  const companies = directories.flatMap(directory => directory.companies);
  return {
    slug: ALL_COMPANY_CITIES, city: 'All indexed cities', aliases: [],
    count: companies.length, updatedAt: directories.reduce((latest, directory) => directory.updatedAt > latest ? directory.updatedAt : latest, ''),
    companies,
  };
}
