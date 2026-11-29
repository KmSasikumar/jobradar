import fs from 'fs';
import path from 'path';
import { getLocalDateString } from './db';

// ==================== WALK-INS: live RSS feed radar ====================
// Walk-in drives found by scanning freshers-job RSS feeds. The list is NOT a
// stored file: it is rebuilt from the feeds on each refresh (POST
// /api/walkins/refresh or POST /api/walkins/scan), cached in memory for 30
// minutes, and the drives that are still upcoming are kept in an in-memory
// store so a drive seen yesterday does not vanish when the feed drops it.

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
  { name: 'FreshersWorld', url: 'https://www.freshersworld.com/feed/' },
];

export const WALKIN_RE = /walk[\s-]?in/i;
export const OUT_RE = /\b(bpo|voice|call\s*cent(re|er)|support executive|helpdesk|help\s*desk|telecaller|non[\s-]?voice|kpo|sales executive)\b/i;
export const IT_ROLE_RE = /software|salesforce|full[\s-]?stack|backend|front[\s-]?end|\bqa\b|tester|testing|python|java\b|react|node\.?js|django|angular|vue|\bai\b|machine learning|\bml\b|data scientist|data engineer|devops|web developer|mobile developer|android|ios|flutter|mern|mean|\bsde\b|programmer|coder|developer/i;
export const OPENING_ROLE_RE = /developer|software engineer|\bsde\b|qa engineer|test engineer|data engineer|data scientist|devops|backend|frontend|full[\s-]?stack|mobile developer|android developer|ios developer|web developer|ai engineer|ml engineer|python|java\b|react|node\.?js|django|programmer/i;
export const NON_IT_ROLE_RE = /\bar caller\b|medical coder|medical billing|marketing executive|marketing manager|sales representative|sales manager|business developer|property developer|real estate|customer service|customer support|site engineer|civil engineer|mechanical engineer|electrical engineer|pharmacist|nurse|accountant|hr executive|recruiter|content writer|graphic designer|telecaller|field executive|delivery executive|driver|security guard|housekeeping/i;
export const CITIES = ['Bengaluru', 'Bangalore', 'Chennai', 'Hyderabad', 'Pune', 'Mumbai', 'Delhi', 'Noida', 'Gurugram', 'Gurgaon', 'Kolkata', 'Visakhapatnam', 'Vizag', 'Kochi', 'Cochin', 'Coimbatore', 'Mysuru', 'Mysore', 'Thiruvananthapuram', 'Trivandrum', 'Jaipur', 'Indore', 'Nagpur', 'Ahmedabad', 'Lucknow', 'Bhubaneswar'];
const MONTHS: Record<string, number> = { january: 0, february: 1, march: 2, april: 3, may: 4, june: 5, july: 6, august: 7, september: 8, october: 9, november: 10, december: 11, jan: 0, feb: 1, mar: 2, apr: 3, jun: 5, jul: 6, aug: 7, sep: 8, sept: 8, oct: 9, nov: 10, dec: 11 };
export const ROLE_KEYWORDS = ['Software Developer', 'Full Stack Developer', 'Full-Stack Developer', 'Backend Developer', 'Frontend Developer', 'Front-End Developer', 'Back-End Developer', 'QA Tester', 'QA Engineer', 'Software Tester', 'Test Engineer', 'Python Developer', 'Java Developer', 'React Developer', 'AI Engineer', 'ML Engineer', 'Data Engineer', 'Data Scientist', 'DevOps Engineer', 'Software Engineer', 'Web Developer', 'Mobile Developer', 'Android Developer'];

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
  // Last day this drive stays listed (YYYY-MM-DD). For an explicit drive
  // date it equals `date`; for a dateless post it is the end of the
  // 7-day freshness window (pub date + 7 days), so the drive survives
  // past midnight instead of expiring the day after it was classified.
  validUntil?: string;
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

export function cityFromText(text: string): string {
  const city = extractCity(text);
  if (city) return city;
  return text && REMOTE_RE.test(text) ? 'Remote' : '';
}

export function parseExplicitDate(text: string, todayStr?: string): string | null {
  if (!text) return null;
  const toIso = (year: number, month: number, day: number): string | null => {
    const value = new Date(Date.UTC(year, month, day));
    if (
      value.getUTCFullYear() !== year ||
      value.getUTCMonth() !== month ||
      value.getUTCDate() !== day
    ) return null;
    return value.toISOString().slice(0, 10);
  };

  // For a range, return its final day. That date is used as validUntil, so a
  // three-day drive remains visible for all three days.
  const rangeDayFirst = text.match(
    /(\d{1,2})(?:st|nd|rd|th)?\s*(?:-|–|to)\s*(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]+)\s+(\d{4})/
  );
  const singleDayFirst = text.match(
    /(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]+)\s+(\d{4})/
  );
  const rangeMonthFirst = text.match(
    /([A-Za-z]+)\s+(\d{1,2})(?:st|nd|rd|th)?\s*(?:-|–|to)\s*(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})/
  );
  const singleMonthFirst = text.match(
    /([A-Za-z]+)\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})/
  );
  let y = 0, m = -1, d = 0;
  if (rangeDayFirst) {
    m = MONTHS[rangeDayFirst[3].toLowerCase()] ?? -1;
    d = parseInt(rangeDayFirst[2], 10);
    y = parseInt(rangeDayFirst[4], 10);
  } else if (rangeMonthFirst) {
    m = MONTHS[rangeMonthFirst[1].toLowerCase()] ?? -1;
    d = parseInt(rangeMonthFirst[3], 10);
    y = parseInt(rangeMonthFirst[4], 10);
  } else if (singleDayFirst) {
    m = MONTHS[singleDayFirst[2].toLowerCase()] ?? -1;
    d = parseInt(singleDayFirst[1], 10);
    y = parseInt(singleDayFirst[3], 10);
  } else if (singleMonthFirst) {
    m = MONTHS[singleMonthFirst[1].toLowerCase()] ?? -1;
    d = parseInt(singleMonthFirst[2], 10);
    y = parseInt(singleMonthFirst[3], 10);
  }
  if (m >= 0 && d > 0 && y > 0) {
    const explicit = toIso(y, m, d);
    if (explicit) return explicit;
  }
  // Year-less dates are the common shape in feed titles ("Walk-In Drive
  // 2026: Software Engineer – Trainee | 29th Nov"). Default to the current
  // year; if that date is more than 30 days in the past, the post is about
  // next year's drive (a December post about a January drive).
  const today = todayStr || getISTDateString(0);
  const thisYear = parseInt(today.slice(0, 4), 10);
  const rangeDayFirstNoYear = text.match(
    /(\d{1,2})(?:st|nd|rd|th)?\s*(?:-|–|to)\s*(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]+)(?!\s*\d)/
  );
  const singleDayFirstNoYear = text.match(
    /(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]+)(?!\s*\d)/
  );
  const rangeMonthFirstNoYear = text.match(
    /([A-Za-z]+)\s+(\d{1,2})(?:st|nd|rd|th)?\s*(?:-|–|to)\s*(\d{1,2})(?:st|nd|rd|th)?(?!\d)/
  );
  const singleMonthFirstNoYear = text.match(
    /([A-Za-z]+)\s+(\d{1,2})(?:st|nd|rd|th)?(?!\d)/
  );
  let ny = 0, nm = -1, nd = 0;
  if (rangeDayFirstNoYear) {
    nm = MONTHS[rangeDayFirstNoYear[3].toLowerCase()] ?? -1;
    nd = parseInt(rangeDayFirstNoYear[2], 10);
    ny = thisYear;
  } else if (rangeMonthFirstNoYear) {
    nm = MONTHS[rangeMonthFirstNoYear[1].toLowerCase()] ?? -1;
    nd = parseInt(rangeMonthFirstNoYear[3], 10);
    ny = thisYear;
  } else if (singleDayFirstNoYear) {
    nm = MONTHS[singleDayFirstNoYear[2].toLowerCase()] ?? -1;
    nd = parseInt(singleDayFirstNoYear[1], 10);
    ny = thisYear;
  } else if (singleMonthFirstNoYear) {
    nm = MONTHS[singleMonthFirstNoYear[1].toLowerCase()] ?? -1;
    nd = parseInt(singleMonthFirstNoYear[2], 10);
    ny = thisYear;
  }
  if (nm >= 0 && nd > 0 && ny > 0) {
    const iso = toIso(ny, nm, nd);
    if (iso) {
      let dt = new Date(iso + 'T00:00:00Z');
      const daysPast = Math.round((new Date(today + 'T00:00:00Z').getTime() - dt.getTime()) / 86400000);
      if (daysPast > 30) {
        const nextYear = toIso(ny + 1, nm, nd);
        if (!nextYear) return null;
        dt = new Date(nextYear + 'T00:00:00Z');
      }
      return dt.toISOString().slice(0, 10);
    }
  }
  return null;
}

// ==================== IST date helper ====================
// The tracker serves one user in India (Asia/Kolkata) but the server runs
// in UTC. Between midnight and 05:30 IST the server's "today" is yesterday
// in IST, so a drive classified overnight would get yesterday's date and
// the client's TODAY filter would hide it. Stamp fallback dates in IST.
export function getISTDateString(daysAgo = 0): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date());
  const y = Number(parts.find((p) => p.type === 'year')!.value);
  const m = Number(parts.find((p) => p.type === 'month')!.value);
  const d = Number(parts.find((p) => p.type === 'day')!.value) - daysAgo;
  return new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10);
}

export function extractRole(text: string): string {
  if (!text) return '';
  for (const rk of ROLE_KEYWORDS) {
    if (new RegExp(rk.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i').test(text)) return rk;
  }
  return '';
}

// ==================== roundup detection ====================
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
  // Strip a trailing 4-digit year FIRST ("Soft Suave Walk-In Drive 2026"),
  // so the generic-word stripping below can see (and remove) the
  // "Walk-In Drive" the year was hiding. Stripping it after the loop left
  // the company as "Soft Suave Walk-In Drive" — and before the fix the
  // year made the whole head look date-like, so extraction fell through
  // to a nonsense segment ("Trainee").
  out = out.replace(/\s+((?:19|20)\d{2})\s*$/i, '').trim();
  for (let i = 0; i < 4; i++) out = out.replace(TRAILING_GENERIC, '').trim();
  return out.replace(/^[\s,|:.\-–—]+|[\s,|:.\-–—]+$/g, '').trim();
}

const DATEISH_RE = /\b\d{1,2}(?:st|nd|rd|th)?\s*(?:-|–|to)?\s*\d{0,2}(?:st|nd|rd|th)?\s*(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\b|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\s+\d{1,2}\b|\b(?:19|20)\d{2}\b/i;

function looksLikeCompany(s: string): boolean {
  if (!s) return false;
  if (s.length < 2 || s.length > 48) return false;
  if (!/[A-Za-z]/.test(s)) return false;
  if (!/^[A-Za-z0-9]/.test(s)) return false;
  if (DATEISH_RE.test(s)) return false;
  if (/^\d+\s*(am|pm)?$/i.test(s)) return false;
  const low = s.toLowerCase();
  if (GENERIC_WORDS.has(low)) return false;
  if (CITIES.some((c) => c.toLowerCase() === low)) return false;
  if (IT_ROLE_RE.test(s) || NON_IT_ROLE_RE.test(s)) return false;
  if (extractRole(s)) return false;
  return true;
}

export function buildCompany(title: string, feedName: string, roundup = false): string {
  if (roundup) return 'Multiple employers';
  if (!title) return feedName;
  const t = cleanTitle(title);

  const atMatch = t.match(/\bat\s+([A-Z][A-Za-z0-9&.'-]*(?:\s+[A-Z][A-Za-z0-9&.'-]*){0,3})/);
  if (atMatch) {
    const candidate = stripGeneric(atMatch[1].split(/[|,]/)[0]);
    if (looksLikeCompany(candidate)) return candidate;
  }

  let head = t.split(/\b(?:for|hiring|recruiting|recruitment)\b/i)[0];
  head = cutAtDate(head);
  head = head.split(/[|,:–—]|\s+[-–—]\s+/)[0];
  head = stripGeneric(head);
  if (looksLikeCompany(head)) return head;

  const segments = t.split(/[|,:–—]|\s-\s/).map((x) => stripGeneric(x)).filter(Boolean);
  for (const seg of segments) {
    const candidate = stripGeneric(seg);
    if (looksLikeCompany(candidate)) return candidate;
  }
  return feedName;
}

// ==================== one feed item -> one drive ====================

// ==================== walk-in exclusions (owner holds) ====================
// The live feed must apply the same holds as the nightly curation
// (jobradar-exclusions.md + the dedupe-index hold list). A drive whose
// employer is on this list must never appear in the tab.
export const WALKIN_EXCLUDED_COMPANIES: Array<{ name: string; reason: string }> = [
  { name: 'Soft Suave', reason: 'standing HOLD (dedupe-index, 12 Nov 2026): owner declined walk-ins 11 Nov 2026 — selection happens at the venue' },
  { name: 'Dreams Soft Solutions', reason: 'owner exclusion 5 Nov 2026 (jobradar-exclusions.md) — never re-add' },
  { name: 'YoungMinds', reason: 'class hold — do-not-reapply list' },
  { name: 'Young Minds', reason: 'class hold — do-not-reapply list' },
  { name: 'Scoutit', reason: 'class hold — do-not-reapply list' },
  { name: 'CodeRound', reason: 'class hold — do-not-reapply list' },
];

export function isExcludedCompany(company: string, title: string, desc: string): boolean {
  const hay = `${company} ${title} ${desc}`.toLowerCase();
  return WALKIN_EXCLUDED_COMPANIES.some((e) => hay.includes(e.name.toLowerCase()));
}

// ==================== fresher-eligibility screens ====================
// The nightly curation applies these to the curated file; the live feed
// must apply them too (defect 1).

// A stated experience minimum of 1+ years excludes a fresh graduate
// (0 years on file). "0-1 years" is fresher-eligible, so it never counts
// as a floor.
export function hasExperienceFloor(text: string): boolean {
  if (/\b0\s*(?:-|–|to)\s*[12]\s*(?:years?|yrs?)\b/i.test(text)) return false;
  if (/\b[1-9]\d*\s*\+\s*(?:years?|yrs?)\s*(?:of\s+)?(?:experience|exp\.?)\b/i.test(text)) return true;
  return /\b(?:minimum|min\.?|at\s+least|atleast|requires?|required|needs?|needed)\b[^.;\n]{0,40}?\b[1-9]\d*\s*\+?\s*(?:years?|yrs?)\b/i.test(text);
}

// A named pass-out/batch year that does not include 2026 excludes a 2026
// graduate. Ranges ("2025-2026") and lists ("2025 & 2026") that include
// 2026 stay.
export function hasExcludedBatch(text: string): boolean {
  const years = [...text.matchAll(/\b(20\d{2})\s*(?:batch|pass[\s-]?out|passed[\s-]?out|graduates?)\b/gi)].map((m) => m[1]);
  if (years.length === 0) return false;
  return !years.includes('2026');
}

// IIT-only drives are not open to a non-IIT graduate.
export function isIitOnly(text: string): boolean {
  return /\bIIT\b[^.;\n]{0,30}?\bonly\b/i.test(text) || /\bonly\s+(?:for\s+)?IIT\b/i.test(text);
}

// A fee ask (registration / application / processing / training fee, or a
// ₹ amount to pay) excludes the drive. "No fee" / "fee-free" phrases are
// stripped first so a free drive is never misread as a fee ask.
export function hasFeeAsk(text: string): boolean {
  const cleaned = text
    .replace(/\bno\s+(?:registration\s+|application\s+)?fee\b/gi, ' ')
    .replace(/\bfee[\s-]?free\b/gi, ' ')
    .replace(/\bwithout\s+(?:any\s+)?fee\b/gi, ' ');
  return /\b(?:registration|application|processing|training|placement|service)\s*fee\b/i.test(cleaned)
    || /\bfee\s*(?:of|:|is|=)?\s*(?:₹|rs\.?|inr)?\s*\d/i.test(cleaned)
    || /\bpay\s*(?:₹|rs\.?|inr)\s*\d/i.test(cleaned)
    || /₹\s*\d[\d,]*\s*(?:fee|charges?|registration)/i.test(cleaned);
}

// ==================== venue / time / eligibility extraction ====================
// RSS descriptions are usually truncated snippets and rarely carry venue
// or time, so this is best-effort: labelled fields ("Venue:", "Time:",
// "Eligibility:") and bare time ranges ("9 AM – 11 AM"). Anything the
// feed does not carry is flagged on the card, never invented.
function stripTags(s: string): string {
  return s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

function extractLabeled(clean: string, labels: string[]): string {
  for (const label of labels) {
    const re = new RegExp(`(?:\\b${label})\\s*[:\\-]\\s*([^.;\\n]{3,120})`, 'i');
    const m = clean.match(re);
    if (m) return m[1].replace(/\s+/g, ' ').trim();
  }
  return '';
}

export function extractDriveDetails(text: string): { venue: string; time: string; eligibility: string } {
  const clean = stripTags(text || '');
  const venue = extractLabeled(clean, ['walk-in venue', 'interview venue', 'venue', 'address']);
  let time = extractLabeled(clean, ['walk-in time', 'interview time', 'timing']);
  if (!time) {
    const tm = clean.match(/\b(\d{1,2}(?::\d{2})?\s*(?:AM|PM)(?:\s*(?:-|–|to)\s*\d{1,2}(?::\d{2})?\s*(?:AM|PM))?)/i);
    if (tm) time = tm[1];
  }
  const eligibility = extractLabeled(clean, ['eligibility', 'who can apply', 'who can attend', 'eligible', 'qualification']);
  return { venue, time, eligibility };
}

// ==================== one feed item -> one drive ====================

export function classifyItem(it: FeedItem, feedName: string, now: Date = new Date()): WalkinDrive | null {
  const title = it.title || '';
  const desc = it.desc || '';
  if (!WALKIN_RE.test(title)) return null;
  if (OUT_RE.test(title)) return null;
  if (NON_IT_ROLE_RE.test(title)) return null;
  // A roundup is a list of drives, never itself a drive — exclude it
  // outright (defect 2). Expanding it would need fetching and parsing
  // arbitrary post pages; the individual drives surface through their own
  // feed items when they exist.
  if (isRoundupTitle(title)) return null;
  if (!IT_ROLE_RE.test(title) && !IT_ROLE_RE.test(desc)) return null;

  const company = buildCompany(title, feedName);
  // Owner holds / exclusions apply to the live feed exactly as they do to
  // the nightly curation (defect 3). Checked against the extracted company
  // and the raw title/desc, so a hold still applies when company
  // extraction falls back to the feed name.
  if (isExcludedCompany(company, title, desc)) return null;

  // Fresher-eligibility screens (defect 1): experience floor, batch year,
  // IIT-only, fee ask. Checked on title + desc.
  const screenText = `${title} ${desc}`;
  if (hasExperienceFloor(screenText)) return null;
  if (hasExcludedBatch(screenText)) return null;
  if (isIitOnly(screenText)) return null;
  if (hasFeeAsk(screenText)) return null;

  const todayStr = getISTDateString(0);
  const explicitDate = parseExplicitDate(title, todayStr) || parseExplicitDate(desc, todayStr);
  const pub = it.pubDate ? new Date(it.pubDate) : null;
  const pubValid = !!pub && !isNaN(pub.getTime());
  const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 3600 * 1000);
  const futureDrive = !!explicitDate && explicitDate >= todayStr;

  if (pubValid && (pub as Date) < sevenDaysAgo && !futureDrive) return null;
  if (explicitDate && explicitDate < todayStr) return null;

  const city = cityFromText(title) || cityFromText(desc);
  // Drive date: the explicit date when the post names one. When it does not,
  // use today, not the publish date — the publish date is not the drive date.
  const date = explicitDate || todayStr;
  // Expiry: an explicit drive date expires on that day; a dateless post
  // stays listed until the end of its 7-day freshness window (pub date +
  // 7 days), so it survives past midnight instead of vanishing the day
  // after it was classified. Without this, pruneStore() (which keys on
  // `date`) would drop every dateless drive at midnight.
  const validUntil = explicitDate || (() => {
    const base = pubValid ? (pub as Date) : now;
    const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + 7);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  })();
  const role = extractRole(title) || extractRole(desc) || 'Walk-in drive';
  const details = extractDriveDetails(`${title} ${desc}`);

  return {
    company,
    role,
    city,
    date,
    validUntil,
    time: details.time,
    venue: details.venue,
    eligibility: details.eligibility,
    mustBring: '',
    source: `${feedName} (RSS, live search)`,
    notes: title,
    url: it.link,
    live: true,
    roundup: false,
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
// Soonest first; preferredCity (default Bengaluru) first within the same date;
// remote drives after in-person ones on the same date.
export function sortDrives(list: WalkinDrive[], preferredCity = 'Bengaluru'): WalkinDrive[] {
  const pref = (preferredCity || 'Bengaluru').trim().toLowerCase();
  return list.sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    const rank = (c: string) => {
      const low = c.trim().toLowerCase();
      if (pref && low === pref) return 0;
      if (low === 'remote') return 2;
      return 1;
    };
    return rank(a.city) - rank(b.city);
  });
}

// ==================== history store ====================
const upcomingStore = new Map<string, WalkinDrive>();

export function walkinStoreKey(w: WalkinDrive): string {
  return (w.url || `${w.company}|${w.date}|${w.role}`).trim().toLowerCase();
}

function pruneStore(): void {
  const todayStr = getLocalDateString(0);
  for (const [k, w] of upcomingStore) {
    // Expire by validUntil when present (dateless posts live to the end of
    // their freshness window); fall back to `date` for drives stored before
    // validUntil existed.
    const until = w.validUntil || w.date;
    if (!until || until < todayStr) upcomingStore.delete(k);
  }
}

export function upsertUpcomingWalkins(drives: WalkinDrive[], preferredCity = 'Bengaluru'): WalkinDrive[] {
  for (const drive of drives) upcomingStore.set(walkinStoreKey(drive), drive);
  pruneStore();
  return sortDrives([...upcomingStore.values()], preferredCity).slice(0, 50);
}

export function getStoredWalkins(preferredCity = 'Bengaluru'): WalkinDrive[] {
  pruneStore();
  return sortDrives([...upcomingStore.values()], preferredCity);
}

export function clearWalkinHistory(): void {
  upcomingStore.clear();
}

// ==================== refresh (legacy single-shot endpoint) ====================

export const WALKINS_CACHE_TTL_MS = 30 * 60 * 1000;
let walkinsLiveCache: { at: number; payload: WalkinRefreshPayload } | null = null;

export async function refreshWalkinsLive(force = false): Promise<WalkinRefreshPayload> {
  if (!force && walkinsLiveCache && Date.now() - walkinsLiveCache.at < WALKINS_CACHE_TTL_MS) {
    return walkinsLiveCache.payload;
  }
  const now = new Date();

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

  const merged = upsertUpcomingWalkins(fresh);
  const freshKeys = new Set(fresh.map(walkinStoreKey));
  const keptFromEarlier = merged.filter((d) => !freshKeys.has(walkinStoreKey(d))).length;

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

// ==================== force-refresh rate limit ====================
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
