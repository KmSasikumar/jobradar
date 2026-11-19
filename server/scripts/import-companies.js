// Builds the per-city company lists from Wikidata.
//
//   node scripts/import-companies.js            (all cities)
//   node scripts/import-companies.js bengaluru  (one city)
//
// Wikidata is free and needs no key. Each city query asks for companies whose
// headquarters is that city and that have an official website (P856); the
// result is merged into server/data/companies/<slug>.json, keeping the rows
// already there (they carry the ATS board tokens the scan uses) and skipping
// anything whose domain is already listed.
//
// Run this when you want a bigger list. The scan then probes each company for
// a live ATS board at run time, so a company only needs a name and a website
// here — the board is discovered when it is checked.

const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '..', 'data', 'companies');
const SPARQL = 'https://query.wikidata.org/sparql';
const UA = 'JobRadar/0.3 (personal job tracker; company directory import)';

// city slug -> Wikidata item for the city
const CITIES = {
  bengaluru: { city: 'Bengaluru', qid: 'Q1355', aliases: ['bengaluru', 'bangalore', 'blr', 'bengaluru urban'] },
  hyderabad: { city: 'Hyderabad', qid: 'Q1361', aliases: ['hyderabad', 'hyd', 'secunderabad', 'rangareddy'] },
  chennai: { city: 'Chennai', qid: 'Q1352', aliases: ['chennai', 'madras', 'tamil nadu'] },
  pune: { city: 'Pune', qid: 'Q1538', aliases: ['pune', 'pimpri', 'pimpri-chinchwad', 'hinjewadi'] },
  mumbai: { city: 'Mumbai', qid: 'Q1156', aliases: ['mumbai', 'bombay', 'navi mumbai', 'thane'] },
  'delhi-ncr': { city: 'Delhi NCR', qid: 'Q1353', aliases: ['delhi', 'new delhi', 'noida', 'gurugram', 'gurgaon', 'faridabad', 'ghaziabad', 'ncr'] },
};

// Domains that are not a company's own site.
const SKIP_HOSTS = [
  'facebook.com', 'linkedin.com', 'twitter.com', 'x.com', 'instagram.com',
  'youtube.com', 'wikipedia.org', 'wikidata.org', 'google.com', 'blogspot.com',
  'wordpress.com', 'medium.com', 'amazon.in', 'amazon.com',
];

function hostOf(url) {
  try {
    const u = new URL(String(url).trim());
    return u.hostname.replace(/^www\./i, '').toLowerCase();
  } catch {
    return '';
  }
}

function cleanName(label) {
  return String(label || '')
    .replace(/\s*\([^)]*\)\s*$/, '')   // drop a trailing disambiguator
    .replace(/\s+/g, ' ')
    .trim();
}

async function sparql(query) {
  // Behind a proxy (CI, a locked-down box) curl is used, because Node's fetch
  // does not read HTTPS_PROXY on its own.
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
  if (proxy) {
    const { execFileSync } = require('child_process');
    const out = execFileSync(
      'curl',
      ['-s', '-G', SPARQL, '--data-urlencode', `query=${query}`,
       '-H', 'Accept: application/sparql-results+json', '-H', `User-Agent: ${UA}`],
      { maxBuffer: 128 * 1024 * 1024 }
    );
    return JSON.parse(out.toString());
  }
  const res = await fetch(`${SPARQL}?format=json&query=${encodeURIComponent(query)}`, {
    headers: { Accept: 'application/sparql-results+json', 'User-Agent': UA },
  });
  if (!res.ok) throw new Error(`Wikidata HTTP ${res.status}`);
  return res.json();
}

async function companiesForCity(qid) {
  const query = `
SELECT ?c ?cLabel ?site ?coord WHERE {
  ?c wdt:P31/wdt:P279* wd:Q4830453 .
  ?c wdt:P159 wd:${qid} .
  OPTIONAL { ?c wdt:P856 ?site }
  OPTIONAL { ?c wdt:P625 ?coord }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
} LIMIT 1200`;
  const json = await sparql(query);
  return json.results.bindings;
}

function coordOf(point) {
  // "Point(77.571111111 13.03527777)"
  const m = String(point || '').match(/Point\(([-\d.]+)\s+([-\d.]+)\)/);
  if (!m) return { lon: null, lat: null };
  return { lon: Number(m[1]), lat: Number(m[2]) };
}

// ==================== website verification ====================
// --verify pings every company's website once and records what came back.
// Only a definitive "not found" (404/410) is treated as dead; a 403 or a
// timeout is kept, because those are usually a bot wall or a slow host, not a
// company that closed.
const VERIFY_CONCURRENCY = 10;
const VERIFY_TIMEOUT_MS = 8000;

function classify(status) {
  if (status === 404 || status === 410) return 'dead';
  if (status === 403 || status === 429) return 'blocked';
  if (status === 0) return 'unreachable';
  if (status >= 500) return 'error';
  if (status >= 200 && status < 400) return 'ok';
  return 'error';
}

async function checkSite(website) {
  const url = `https://${website}`;
  // Behind a proxy curl is used (Node's fetch ignores HTTPS_PROXY).
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
  if (proxy) {
    const { execFileSync } = require('child_process');
    try {
      // A one-byte range GET: no page is downloaded, and servers that reject
      // HEAD still answer.
      const out = execFileSync(
        'curl',
        ['-s', '-o', '/dev/null', '-w', '%{http_code}', '-L', '--max-time', '8',
         '-A', UA, '-r', '0-0', url],
        { encoding: 'utf8', timeout: 12000 }
      );
      const code = parseInt(String(out).trim().slice(-3), 10);
      return classify(isNaN(code) ? 0 : code);
    } catch {
      return 'unreachable';
    }
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), VERIFY_TIMEOUT_MS);
  try {
    let res = await fetch(url, {
      method: 'HEAD',
      redirect: 'follow',
      signal: ctrl.signal,
      headers: { 'User-Agent': UA, Accept: 'text/html,*/*' },
    });
    if (res.status === 405 || res.status === 501) {
      res = await fetch(url, {
        method: 'GET',
        redirect: 'follow',
        signal: ctrl.signal,
        headers: { 'User-Agent': UA, Accept: 'text/html,*/*' },
      });
    }
    if (res.status === 404 || res.status === 410) return 'dead';
    if (res.status === 403 || res.status === 429) return 'blocked';
    if (res.status >= 500) return 'error';
    return res.ok || (res.status >= 300 && res.status < 400) ? 'ok' : 'error';
  } catch (e) {
    const msg = String(e && e.message ? e.message : e);
    if (/abort/i.test(msg)) return 'timeout';
    if (/ENOTFOUND|EAI_AGAIN|ERR_NAME/i.test(msg)) return 'dead';
    return 'unreachable';
  } finally {
    clearTimeout(timer);
  }
}

async function verifyCity(slug, meta, opts) {
  const file = path.join(DATA_DIR, `${slug}.json`);
  if (!fs.existsSync(file)) return { slug, checked: 0, note: 'no file' };
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  const rows = data.companies;
  const today = new Date().toISOString().slice(0, 10);
  let i = 0;
  const counts = { ok: 0, blocked: 0, error: 0, timeout: 0, unreachable: 0, dead: 0 };

  await Promise.all(
    Array.from({ length: Math.min(VERIFY_CONCURRENCY, rows.length) }, async () => {
      for (;;) {
        const idx = i++;
        if (idx >= rows.length) return;
        const row = rows[idx];
        if (!row.website) continue;
        const status = await checkSite(row.website);
        row.websiteStatus = status;
        row.websiteCheckedAt = today;
        counts[status] = (counts[status] || 0) + 1;
      }
    })
  );

  const kept = opts.prune ? rows.filter((r) => r.websiteStatus !== 'dead') : rows;
  data.companies = kept;
  data.verifiedAt = today;
  fs.writeFileSync(file, JSON.stringify(data, null, 1));
  return { slug, checked: rows.length, kept: kept.length, dropped: rows.length - kept.length, counts };
}

async function main() {
  const args = process.argv.slice(2);
  const flags = new Set(args.filter((a) => a.startsWith('--')));
  const positional = args.filter((a) => !a.startsWith('--'));
  const only = positional[0];

  if (flags.has('--verify')) {
    const index = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'index.json'), 'utf8'));
    console.log('city            checked  ok  blocked  dead  other  kept');
    let totals = { checked: 0, ok: 0, blocked: 0, dead: 0, other: 0, kept: 0 };
    for (const [slug, meta] of Object.entries(CITIES)) {
      if (only && only !== slug) continue;
      const r = await verifyCity(slug, meta, { prune: flags.has('--prune') });
      if (!r.checked) continue;
      const other = (r.counts.error || 0) + (r.counts.timeout || 0) + (r.counts.unreachable || 0);
      console.log(
        `${slug.padEnd(14)} ${String(r.checked).padStart(7)} ${String(r.counts.ok).padStart(3)} ` +
        `${String(r.counts.blocked).padStart(8)} ${String(r.counts.dead).padStart(5)} ` +
        `${String(other).padStart(6)} ${String(r.kept).padStart(5)}`
      );
      totals.checked += r.checked; totals.ok += r.counts.ok || 0; totals.blocked += r.counts.blocked || 0;
      totals.dead += r.counts.dead || 0; totals.other += other; totals.kept += r.kept;
      const entry = index.cities.find((c) => c.slug === slug);
      if (entry) entry.count = r.kept;
    }
    index.verifiedAt = new Date().toISOString().slice(0, 10);
    fs.writeFileSync(path.join(DATA_DIR, 'index.json'), JSON.stringify(index, null, 1));
    console.log(`total: ${totals.checked} checked, ${totals.ok} ok, ${totals.blocked} blocked, ${totals.dead} dead, ${totals.other} slow/error, ${totals.kept} kept`);
    return;
  }
  const index = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'index.json'), 'utf8'));
  const report = [];

  for (const [slug, meta] of Object.entries(CITIES)) {
    if (only && only !== slug) continue;
    const file = path.join(DATA_DIR, `${slug}.json`);
    const existing = JSON.parse(fs.readFileSync(file, 'utf8'));
    // Drop rows whose label never resolved: Wikidata falls back to the QID.
    const rows = existing.companies.filter((r) => !/^Q\d+$/.test(r.name));
    const seenHosts = new Set(rows.map((r) => hostOf(r.website ? `https://${r.website}` : '')).filter(Boolean));
    const seenNames = new Set(rows.map((r) => r.name.toLowerCase()));

    let bindings = [];
    try {
      bindings = await companiesForCity(meta.qid);
    } catch (e) {
      console.error(`  ${slug}: query failed — ${e.message}`);
      report.push({ slug, before: rows.length, added: 0, after: rows.length, error: e.message });
      continue;
    }

    let added = 0;
    for (const b of bindings) {
      const name = cleanName(b.cLabel?.value);
      if (!name || name.length < 2) continue;
      if (/^Q\d+$/.test(name)) continue;   // no English label on Wikidata
      const site = b.site?.value || '';
      if (!site) continue;
      const host = hostOf(site);
      if (!host || SKIP_HOSTS.some((h) => host === h || host.endsWith(`.${h}`))) continue;
      if (seenHosts.has(host) || seenNames.has(name.toLowerCase())) continue;
      const { lat, lon } = coordOf(b.coord?.value);
      rows.push({
        name,
        website: host,
        ats: null,
        atsToken: null,
        careersUrl: null,
        lat,
        lon,
        city: meta.city,
        source: 'wikidata',
      });
      seenHosts.add(host);
      seenNames.add(name.toLowerCase());
      added++;
    }

    rows.sort((a, b) => a.name.localeCompare(b.name));
    existing.companies = rows;
    existing.updatedAt = new Date().toISOString().slice(0, 10);
    existing.source = 'curated seed + Wikidata (CC0)';
    fs.writeFileSync(file, JSON.stringify(existing, null, 1));

    const entry = index.cities.find((c) => c.slug === slug);
    if (entry) entry.count = rows.length;
    report.push({ slug, before: rows.length - added, added, after: rows.length });
  }

  index.updatedAt = new Date().toISOString().slice(0, 10);
  fs.writeFileSync(path.join(DATA_DIR, 'index.json'), JSON.stringify(index, null, 1));

  console.log('city            before   added   total');
  let total = 0;
  for (const r of report) {
    if (r.error) { console.log(`${r.slug.padEnd(14)} ${r.before}  FAILED: ${r.error}`); continue; }
    console.log(`${r.slug.padEnd(14)} ${String(r.before).padStart(6)}  ${String(r.added).padStart(6)}  ${String(r.after).padStart(6)}`);
    total += r.after;
  }
  console.log(`total companies: ${total}`);
}

main().catch((e) => {
  console.error('import failed:', e);
  process.exit(1);
});
