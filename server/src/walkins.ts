import fs from 'fs';
import path from 'path';
import { getLocalDateString } from './db';

// ==================== WALK-INS: live RSS feed radar ====================
// Walk-in drives found by scanning freshers-job RSS feeds. The list is NOT a
// stored file: it is rebuilt from the feeds on each refresh (POST
// /api/walkins/refresh), cached in memory for 30 minutes, and the drives that
// are still upcoming are kept in an in-memory store so a drive seen yesterday
// does not vanish when the feed drops it (Render has no persistent disk, so
// the store is process memory, not a file).
//
// Filtering, in order:
//   1. the title must say "walk-in"
//   2. BPO / voice / support / sales titles are rejected
//   3. a denylist of non-IT roles is rejected
//   4. a technical role must be named in the title (or the body)
//   5. stale posts are dropped - but never when the post announces a drive
//      date that is still in the future
//   6. duplicate links/titles are dropped
//   7. city, date and role are read from the title, then the body
//   8. a post whose explicit drive date has already passed is dropped

export type FeedDef = { name: string; url: string };

export const WALKIN_FEEDS: FeedDef[] = [
  { name: 'FreshersNow', url: 'https://www.freshersnow.com/feed/' },
  { name: 'FreshersIndia', url: 'https://freshersindia.in/feed/' },
  { name: 'FreshersVoice', url: 'https://www.freshersvoice.com/feed/' },
  { name: 'Job4Freshers', url: 'https://job4freshers.co.in/feed/' },
  { name: 'ThePowerHunt', url: 'https://thepowerhunt.in/feed/' },
  { name: 'JobsCoupe', url: 'https://www.jobscoupe.com/feed/' },
  { name: 'FrontlinesMedia', url: 'https://frontlinesmedia.in/feed/' },
  { name: 'PDTVJobs', url: 'https://pdtvjobs.com/feed/' },
  { name: 'FreshersHunt', url: 'https://freshershunt.in/feed/' },
  { name: 'FreshersCamp', url: 'https://www.fresherscamp.com/feed/' },
  { name: 'Apuzz', url: 'https://www.apuzz.com/feed/' },
];

export const WALKIN_RE = /walk[\s-]?in/i;
export const OUT_RE = /\b(bpo|voice|call\s*cent(re|er)|support executive|helpdesk|help\s*desk|telecaller|non[\s-]?voice|kpo|sales executive)\b/i;
// IT roles that count as a software/QA/AI walk-in. A bare "engineer" is NOT
// enough (Site Engineer, Civil Engineer are not software roles).
export const IT_ROLE_RE = /software|salesforce|full[\s-]?stack|backend|front[\s-]?end|\bqa\b|tester|testing|python|java\b|react|node\.?js|django|angular|vue|\bai\b|machine learning|\bml\b|data scientist|data engineer|devops|web developer|mobile developer|android|ios|flutter|mern|mean|\bsde\b|programmer|coder|developer/i;
// Openings filter for ATS jobs: the title must name a technical IC role
// (Developer / Engineer / QA / Data / DevOps / SDE / Programmer). A bare
// tech buzzword is not enough — "AI Builder (Senior Product Designer)" is
// a design role, not a software opening, even though it contains "AI".
export const OPENING_ROLE_RE = /developer|software engineer|\bsde\b|qa engineer|test engineer|data engineer|data scientist|devops|backend|frontend|full[\s-]?stack|mobile developer|android developer|ios developer|web developer|ai engineer|ml engineer|python|java\b|react|node\.?js|django|programmer/i;
// Non-IT roles that must be rejected even if the post body mentions software
// somewhere (e.g. "AR Caller" posts that mention billing software).
export const NON_IT_ROLE_RE = /\bar caller\b|medical coder|medical billing|marketing executive|marketing manager|sales representative|sales manager|business developer|property developer|real estate|customer service|customer support|site engineer|civil engineer|mechanical engineer|electrical engineer|pharmacist|nurse|accountant|hr executive|recruiter|content writer|graphic designer|telecaller|field executive|delivery executive|driver|security guard|housekeeping/i;
export const CITIES = ['Bengaluru', 'Bangalore', 'Chennai', 'Hyderabad', 'Pune', 'Mumbai', 'Delhi', 'Noida', 'Gurugram', 'Gurgaon', 'Kolkata', 'Visakhapatnam', 'Vizag', 'Kochi', 'Cochin', 'Coimbatore', 'Mysuru', 'Mysore', 'Thiruvananthapuram', 'Trivandrum', 'Jaipur', 'Indore', 'Nagpur', 'Ahmedabad', 'Lucknow', 'Bhubaneswar'];
const MONTHS: Record<string, number> = { january: 0, february: 1, march: 2, april: 3, may: 4, june: 5, july: 6, august: 7, september: 8, october: 9, november: 10, december: 11, jan: 0, feb: 1, mar: 2, apr: 3, jun: 5, jul: 6, aug: 7, sep: 8, sept: 8, oct: 9, nov: 10, dec: 11 };
export const ROLE_KEYWORDS = ['Software Developer', 'Full Stack Developer', 'Full-Stack Developer', 'Backend Developer', 'Frontend Developer', 'Front-End Developer', 'Back-End Developer', 'QA Tester', 'QA Engineer', 'Software Tester', 'Test Engineer', 'Python Developer', 'Java Developer', 'React Developer', 'AI Engineer', 'ML Engineer', 'Data Engineer', 'Data Scientist', 'DevOps Engineer', 'Software Engineer', 'Web Developer', 'Mobile Developer', 'Android Developer'];

// Remote drives carry no city; "Remote" is a city-like value for sorting and
// for the "travel needed" note (which must not fire for a remote drive).
const REMOTE_RE = /\bremote\b|work\s*from\s*home|\bwfh\b|anywhere\s+in\s+india|\bpan[\s-]?india\b/i;

export interface WalkinDrive {
  company: string;
  role: string;
  city: string;
  date: string; // YYYY-MM-DD
  time: string;
  venue: string;
  eligibility: string;
  mustBring: string;
  source: string;
  notes: string;
  url: string;
  live: boolean;
  roundup?: boolean;
}

export interface WalkinRefreshPayload {
  refreshedAt: string;
  feedsChecked: number;
  feedsOk: number;
  feedsFailed: Array<{ feed: string; error: string }>;
  count: number;
  newCount: number;
  keptFromEarlier: number;
  results: WalkinDrive[];
}

export interface FeedItem {
  title: string;
  link: string;
  pubDate: string;
  desc: string;
}

// ==================== text helpers ====================

export function stripCdata(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(parseInt(n, 10)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").trim();
}

export function tagText(block: string, tag: string): string {
  const m = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, 'i'));
  return m ? stripCdata(m[1]) : '';
}

export function parseRssItems(xml: string): FeedItem[] {
  const items: FeedItem[] = [];
  const blocks = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) || [];
  for (const b of blocks) {
    const title = tagText(b, 'title');
    const link = tagText(b, 'link');
    if (!title || !link) continue;
    items.push({ title, link, pubDate: tagText(b, 'pubDate'), desc: tagText(b, 'description') });
  }
  return items;
}

function normalizeCity(c: string): string {
  return c === 'Bangalore' ? 'Bengaluru' : c === 'Cochin' ? 'Kochi' : c === 'Vizag' ? 'Visakhapatnam' : c === 'Gurgaon' ? 'Gurugram' : c;
}

export function extractCity(text: string): string {
  if (!text) return '';
  for (const c of CITIES) {
    if (new RegExp(`\\b${c}\\b`, 'i').test(text)) return normalizeCity(c);
  }
  return '';
}

// City for display: a named city, else "Remote" when the post says so.
export function cityFromText(text: string): string {
  const city = extractCity(text);
  if (city) return city;
  return text && REMOTE_RE.test(text) ? 'Remote' : '';
}

// The first explicit drive date in the text, as YYYY-MM-DD, or null.
// "4-7 November 2026", "4th-7th November 2026", "7 November 2026" and
// "November 4-7, 2026" all resolve to their first day.
export function parseExplicitDate(text: string): string | null {
  if (!text) return null;
  const rangeDayFirst = text.match(/(\d{1,2})(?:st|nd|rd|th)?\s*(?:-|–|to)\s*\d{1,2}(?:st|nd|rd|th)?\s+([A-Za-z]+)\s+(\d{4})/)
    || text.match(/(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]+)\s+(\d{4})/);
  const rangeMonthFirst = text.match(/([A-Za-z]+)\s+(\d{1,2})(?:st|nd|rd|th)?\s*(?:-|–|to)\s*\d{1,2}(?:st|nd|rd|th)?,?\s+(\d{4})/)
    || text.match(/([A-Za-z]+)\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})/);
  let y = 0, m = -1, d = 0;
  if (rangeDayFirst) {
    m = MONTHS[rangeDayFirst[2].toLowerCase()] ?? -1;
    d = parseInt(rangeDayFirst[1], 10);
    y = parseInt(rangeDayFirst[3], 10);
  } else if (rangeMonthFirst) {
    m = MONTHS[rangeMonthFirst[1].toLowerCase()] ?? -1;
    d = parseInt(rangeMonthFirst[2], 10);
    y = parseInt(rangeMonthFirst[3], 10);
  }
  if (m >= 0 && d > 0 && y > 0) {
    const dt = new Date(Date.UTC(y, m, d));
    if (!isNaN(dt.getTime())) return dt.toISOString().slice(0, 10);
  }
  return null;
}

export function extractRole(text: string): string {
  if (!text) return '';
  for (const rk of ROLE_KEYWORDS) {
    if (new RegExp(rk.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i').test(text)) return rk;
  }
  return '';
}

// ==================== roundup detection ====================
// A roundup is one post listing many drives or many employers ("10 Walk-in
// Drives in Bengaluru This Week", "Walk-in Drive for Freshers - Multiple
// Companies"). It is kept, but labelled as a roundup so it is not mistaken for
// a single company's drive.
const ROUNDUP_PATTERNS: RegExp[] = [
  /multiple\s+(companies|employers|openings|roles|hiring)/i,
  /various\s+(companies|employers)/i,
  /all\s+(companies|employers)/i,
  /(list\s+of|top\s+\d+)\s+(walk[\s-]?in|companies|drives)/i,
  /\d+\s*\+?\s*(walk[\s-]?in|drives|companies|openings|jobs)/i,
  /walk[\s-]?in\s+(jobs|drives)\b/i,
  /(weekly|monthly|this\s+week|this\s+month)\s+(walk[\s-]?in|drive|hiring)/i,
  /walk[\s-]?in\s+(drive|hiring)\s+(this|next)\s+week/i,
  /(mega|mass|bulk)\s+(walk[\s-]?in|drive|hiring)\s+(for|across)\s+(multiple|various|all)\b/i,
];

export function isRoundupTitle(title: string): boolean {
  if (!title) return false;
  return ROUNDUP_PATTERNS.some((re) => re.test(title));
}

// ==================== company extraction ====================
// The company is what the title says before the drive details: never the text
// split on the word "walk-in". "Infosys Hiring Drive - Bengaluru, 25 Nov 2026
// (walk-in)" is Infosys; "Walk-in Drive at Accenture, Chennai" is Accenture;
// "Walk-in Interview | Python Developer | Bengaluru" has no company, so the
// feed name is used.

const GENERIC_WORDS = new Set([
  'freshers', 'fresher', 'multiple companies', 'multiple employers', 'various companies',
  'walk in', 'walk-in', 'walkin', 'walk in drive', 'walk-in drive', 'walkin drive',
  'walk in interview', 'walk-in interview', 'walkin interview', 'hiring drive', 'hiring',
  'drive', 'drives', 'interview', 'interviews', 'jobs', 'job', 'careers', 'career',
  'openings', 'opening', 'vacancy', 'vacancies', 'recruitment', 'recruitment drive',
  'off campus', 'off-campus', 'off campus drive', 'campus drive', 'campus', 'mega drive',
  'urgent', 'urgent hiring', 'immediate', 'immediate joining', 'apply now', 'latest',
  'this week', 'this month', 'today', 'tomorrow', 'upcoming', 'remote', 'wfh',
  'work from home', 'india', 'pan india', 'all cities', 'it jobs', 'software jobs',
  'fresher jobs', 'private jobs', 'govt jobs', 'internship', 'internships',
  'multiple', 'companies', 'company', 'employers', 'for freshers', 'for freshers 2026',
]);

const LEADING_GENERIC = /^(walk[\s-]?in|walkin)\s*(drive|interview|hiring|jobs?)?\s*(at|for|in|:|-)?\s*/i;
const TRAILING_GENERIC = /[\s,|:-]*\b(walk[\s-]?in|walkin)\s*(drive|drives|interview|interviews|hiring|jobs?)?\s*$|[\s,|:-]*\b(hiring|recruitment|recruiting|campus|off[\s-]?campus)\s*(drive|drives)?\s*$|[\s,|:-]*\b(drive|drives|jobs?|careers?|openings?|vacanc(y|ies)|interview|interviews)\s*$/i;

function cleanTitle(title: string): string {
  return title.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
}

function cutAtDate(s: string): string {
  const dateish = /\b\d{1,2}(?:st|nd|rd|th)?\s*(?:-|–|to)?\s*\d{0,2}(?:st|nd|rd|th)?\s*(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\s*,?\s*\d{0,4}\b/i;
  const monthFirst = /\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\s+\d{1,2}(?:st|nd|rd|th)?\s*,?\s*\d{0,4}\b/i;
  let cut = s.length;
  for (const re of [dateish, monthFirst]) {
    const m = s.match(re);
    if (m && m.index !== undefined && m.index < cut) cut = m.index;
  }
  return s.slice(0, cut);
}

function stripGeneric(s: string): string {
  let out = s.replace(/\s+/g, ' ').trim();
  out = out.replace(LEADING_GENERIC, '').trim();
  for (let i = 0; i < 4; i++) out = out.replace(TRAILING_GENERIC, '').trim();
  return out.replace(/^[\s,|:.\-–—]+|[\s,|:.\-–—]+$/g, '').trim();
}

const DATEISH_RE = /\b\d{1,2}(?:st|nd|rd|th)?\s*(?:-|–|to)?\s*\d{0,2}(?:st|nd|rd|th)?\s*(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\b|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\s+\d{1,2}\b|\b(?:19|20)\d{2}\b/i;

function looksLikeCompany(s: string): boolean {
  if (!s) return false;
  if (s.length < 2 || s.length > 48) return false;
  if (!/[A-Za-z]/.test(s)) return false;
  if (!/^[A-Za-z0-9]/.test(s)) return false;
  // A date, a year or a clock time is not a company.
  if (DATEISH_RE.test(s)) return false;
  if (/^\d+\s*(am|pm)?$/i.test(s)) return false;
  const low = s.toLowerCase();
  if (GENERIC_WORDS.has(low)) return false;
  if (CITIES.some((c) => c.toLowerCase() === low)) return false;
  if (IT_ROLE_RE.test(s) || NON_IT_ROLE_RE.test(s)) return false;
  // A bare role phrase ("software engineer", "qa tester") is not a company.
  if (extractRole(s)) return false;
  return true;
}

export function buildCompany(title: string, feedName: string, roundup = false): string {
  if (roundup) return 'Multiple employers';
  if (!title) return feedName;
  const t = cleanTitle(title);

  // 1. "<something> at <Company>" — the company follows "at".
  const atMatch = t.match(/\bat\s+([A-Z][A-Za-z0-9&.'-]*(?:\s+[A-Z][A-Za-z0-9&.'-]*){0,3})/);
  if (atMatch) {
    const candidate = stripGeneric(atMatch[1].split(/[|,]/)[0]);
    if (looksLikeCompany(candidate)) return candidate;
  }

  // 2. Otherwise the head of the title, cut at the drive details.
  let head = t.split(/\b(?:for|hiring|recruiting|recruitment)\b/i)[0];
  head = cutAtDate(head);
  head = head.split(/[|,:–—]|\s+[-–—]\s+/)[0];
  head = stripGeneric(head);
  if (looksLikeCompany(head)) return head;

  // 3. Fall back to the first segment that reads like a name.
  const segments = t.split(/[|,:–—]|\s-\s/).map((x) => stripGeneric(x)).filter(Boolean);
  for (const seg of segments) {
    const candidate = stripGeneric(seg);
    if (looksLikeCompany(candidate)) return candidate;
  }
  return feedName;
}

// ==================== one feed item -> one drive ====================

export function classifyItem(it: FeedItem, feedName: string, now: Date = new Date()): WalkinDrive | null {
  const title = it.title || '';
  const desc = it.desc || '';
  if (!WALKIN_RE.test(title)) return null;
  if (OUT_RE.test(title)) return null; // BPO / voice / support — out of domain
  if (NON_IT_ROLE_RE.test(title)) return null;
  const roundup = isRoundupTitle(title);
  // A non-IT role in the title is rejected even if the body mentions software
  // somewhere. A title with no clear role falls back to the body, but only for
  // a specific IT role — a bare "engineer" is not enough.
  if (!roundup && !IT_ROLE_RE.test(title) && !IT_ROLE_RE.test(desc)) return null;

  const todayStr = getLocalDateString(0);
  const explicitDate = parseExplicitDate(title) || parseExplicitDate(desc);
  const pub = it.pubDate ? new Date(it.pubDate) : null;
  const pubValid = !!pub && !isNaN(pub.getTime());
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 3600 * 1000);
  const futureDrive = !!explicitDate && explicitDate >= todayStr;

  // A post announcing a drive that has not happened yet is never "stale", no
  // matter when it was published: early announcements are the drives worth
  // having. Only posts with no future date are subject to the 7-day rule.
  if (pubValid && (pub as Date) < sevenDaysAgo && !futureDrive) return null;
  // A drive whose stated date has already passed is done.
  if (explicitDate && explicitDate < todayStr) return null;

  const city = cityFromText(title) || cityFromText(desc);
  const date = explicitDate || (pubValid ? (pub as Date).toISOString().slice(0, 10) : todayStr);
  const role = extractRole(title) || extractRole(desc) || 'Walk-in drive';

  return {
    company: buildCompany(title, feedName, roundup),
    role: roundup ? 'Walk-in drives (roundup — open the post for individual drives)' : role,
    city,
    date,
    time: '',
    venue: '',
    eligibility: '',
    mustBring: '',
    source: `${feedName} (RSS, live search)`,
    notes: title,
    url: it.link,
    live: true,
    roundup,
  };
}

// ==================== fetch ====================

export async function fetchFeedText(url: string): Promise<string> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12000);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        Accept: 'application/rss+xml, application/xml, text/xml, */*',
      },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

// ==================== sort ====================
// Soonest first; Bengaluru first within the same date; remote drives after
// in-person ones on the same date.
export function sortDrives(list: WalkinDrive[]): WalkinDrive[] {
  return list.sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    const rank = (c: string) => (c.trim().toLowerCase() === 'bengaluru' ? 0 : c.trim().toLowerCase() === 'remote' ? 2 : 1);
    return rank(a.city) - rank(b.city);
  });
}

// ==================== history store (FIX 7) ====================
// Drives that are still upcoming are kept across refreshes so a drive seen
// yesterday survives the feed dropping it. Process memory only: Render has no
// persistent disk, so this survives refreshes and cache expiry but not a
// restart — the same lifetime as the 30-minute cache, only longer.
const upcomingStore = new Map<string, WalkinDrive>();

function storeKey(w: WalkinDrive): string {
  return (w.url || `${w.company}|${w.date}|${w.role}`).trim().toLowerCase();
}

function pruneStore(now: Date = new Date()): void {
  const todayStr = getLocalDateString(0);
  for (const [k, w] of upcomingStore) {
    if (!w.date || w.date < todayStr) upcomingStore.delete(k);
  }
}

export function getStoredWalkins(): WalkinDrive[] {
  pruneStore(new Date());
  return sortDrives([...upcomingStore.values()]);
}

export function clearWalkinHistory(): void {
  upcomingStore.clear();
}

// ==================== refresh ====================

export const WALKINS_CACHE_TTL_MS = 30 * 60 * 1000;
let walkinsLiveCache: { at: number; payload: WalkinRefreshPayload } | null = null;

export async function refreshWalkinsLive(force = false): Promise<WalkinRefreshPayload> {
  if (!force && walkinsLiveCache && Date.now() - walkinsLiveCache.at < WALKINS_CACHE_TTL_MS) {
    return walkinsLiveCache.payload;
  }
  const now = new Date();

  // All feeds at once: the whole refresh is capped at one 12-second timeout
  // instead of eleven in sequence.
  const settled = await Promise.all(
    WALKIN_FEEDS.map(async (feed) => {
      try {
        const xml = await fetchFeedText(feed.url);
        return { feed, items: parseRssItems(xml), error: null as string | null };
      } catch (e: any) {
        return { feed, items: [] as FeedItem[], error: (e && e.message) || String(e) };
      }
    })
  );

  const failed: Array<{ feed: string; error: string }> = [];
  let okFeeds = 0;
  const fresh: WalkinDrive[] = [];
  const seen = new Set<string>();

  for (const { feed, items, error } of settled) {
    if (error) {
      failed.push({ feed: feed.name, error });
      continue;
    }
    okFeeds++;
    for (const it of items) {
      const key = it.link || it.title;
      if (seen.has(key)) continue;
      seen.add(key);
      const drive = classifyItem(it, feed.name, now);
      if (drive) fresh.push(drive);
    }
  }

  // Keep every fresh drive that is still upcoming, and keep what earlier
  // refreshes saw.
  for (const drive of fresh) upcomingStore.set(storeKey(drive), drive);
  pruneStore(now);

  const merged = sortDrives([...upcomingStore.values()]).slice(0, 50);
  const freshKeys = new Set(fresh.map(storeKey));
  const keptFromEarlier = merged.filter((d) => !freshKeys.has(storeKey(d))).length;

  const payload: WalkinRefreshPayload = {
    refreshedAt: now.toISOString(),
    feedsChecked: WALKIN_FEEDS.length,
    feedsOk: okFeeds,
    feedsFailed: failed,
    count: merged.length,
    newCount: fresh.length,
    keptFromEarlier,
    results: merged,
  };
  walkinsLiveCache = { at: Date.now(), payload };
  return payload;
}

// ==================== force-refresh rate limit (FIX 6) ====================
// A forced refresh costs eleven outbound fetches, so it is limited per account
// and globally. A non-forced call is served from the 30-minute cache and needs
// no limit.
const FORCE_WINDOW_MS = 60 * 1000;
const FORCE_GLOBAL_WINDOW_MS = 10 * 60 * 1000;
const FORCE_GLOBAL_MAX = 5;
const lastForceByUser = new Map<string, number>();
let globalForces: number[] = [];

export function checkForceAllowed(userId: string, nowMs: number = Date.now()): { ok: boolean; retryAfterSec: number; reason?: string } {
  const last = lastForceByUser.get(userId) || 0;
  if (nowMs - last < FORCE_WINDOW_MS) {
    return { ok: false, retryAfterSec: Math.ceil((FORCE_WINDOW_MS - (nowMs - last)) / 1000), reason: 'per-user' };
  }
  globalForces = globalForces.filter((t) => nowMs - t < FORCE_GLOBAL_WINDOW_MS);
  if (globalForces.length >= FORCE_GLOBAL_MAX) {
    return { ok: false, retryAfterSec: Math.ceil((FORCE_GLOBAL_WINDOW_MS - (nowMs - globalForces[0])) / 1000), reason: 'global' };
  }
  return { ok: true, retryAfterSec: 0 };
}

export function noteForceRefresh(userId: string, nowMs: number = Date.now()): void {
  lastForceByUser.set(userId, nowMs);
  globalForces.push(nowMs);
}

// The persisted curated list (server/data/walkins.json) is still read as a
// fallback for a fresh process, before any refresh has run.
export function readCuratedWalkinsFile(): WalkinDrive[] {
  try {
    const file = path.join(__dirname, '..', 'data', 'walkins.json');
    const raw = fs.readFileSync(file, 'utf8');
    const list = JSON.parse(raw);
    return Array.isArray(list) ? (list as WalkinDrive[]) : [];
  } catch {
    return [];
  }
}
