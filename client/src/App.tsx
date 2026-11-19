import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  ArrowLeft,
  Briefcase,
  Plus,
  Download,
  Upload,
  Clock,
  AlertTriangle,
  CheckCircle2,
  Search,
  Users,
  Calendar,
  ExternalLink,
  Trash2,
  Edit3,
  BookOpen,
  RefreshCw,
  Filter,
  Server,
  Bell,
  Copy,
  ChevronDown,
  ChevronUp,
  ChevronRight,
  X,
  LogOut,
  MapPin,
  Navigation,
} from 'lucide-react';

// ==================== JOBRADAR LOGO MARK ====================
// Radar mark: a radar ring + sweep wedge + centre dot + blip. Used in the
// desktop + mobile headers (white on the header tile) and as the favicon.
function JobRadarMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.8" />
      <path d="M12 12 L12 3.5 A8.5 8.5 0 0 1 20.5 12 Z" fill="currentColor" className="radar-sweep" />
      <circle cx="12" cy="12" r="1.8" fill="currentColor" />
      <circle cx="6.5" cy="8" r="1.2" fill="currentColor" />
    </svg>
  );
}

// ==================== TYPES & INTERFACES ====================
export type ApplicationStatus =
  | 'Applied'
  | 'Assessment'
  | 'Interview'
  | 'Offer'
  | 'Rejected'
  | 'Withdrawn';

export type WorkType = 'On-site' | 'Hybrid' | 'Remote';

export type PlatformType =
  | 'Naukri'
  | 'Indeed'
  | 'LinkedIn'
  | 'Referral'
  | 'Company site'
  | 'Instahyre'
  | 'Wellfound'
  | 'Other';

export type AssessmentType = 'Assessment' | 'Take-home' | 'Interview' | 'Follow-up';

export type ReferralStage =
  | 'Invited'
  | 'Accepted'
  | 'Referred'
  | 'HR Contacted'
  | 'Closed';

export interface CompletedStepRecord {
  type: AssessmentType;
  completedAt: number;
}

export interface JobApplication {
  id: string;
  company: string;
  role: string;
  location: string;
  workType: WorkType;
  platform: PlatformType;
  source: PlatformType;
  dateApplied: string;
  status: ApplicationStatus;
  link: string;
  applicationLink: string;
  salary: string;
  notes: string;
  prepNotes: string;
  nextStepType?: AssessmentType | '';
  nextStepDatetime?: string;
  nextStepLink?: string;
  nextStepDone?: boolean;
  nextStepCompletedAt?: number | null;
  completedSteps: CompletedStepRecord[];
  createdAt: number;
}

export interface ReferralContact {
  id: string;
  name: string;
  company: string;
  role: string;
  stage: ReferralStage;
  status: ReferralStage;
  dateLastContact: string;
  contactLink: string;
  notes: string;
  createdAt: number;
}

export interface AssessmentItem {
  id: string;
  title: string;
  company: string;
  role?: string;
  deadline: string;
  type: AssessmentType;
  link?: string;
  done: boolean;
  completedAt?: number | null;
  applicationId?: string;
  notes?: string;
  createdAt: number;
}

// Walk-in drive found by the engines going through companies (not a
// job-board search). Served from GET /api/walkins (server/data/walkins.json).
// Company near the user, with the openings found for it (ATS board + feed
// mentions). Served from GET /api/companies/near (location-based search).
export interface CompanyNear {
  name: string;
  website: string;
  careersUrl: string;
  city: string;
  distanceKm: number | null;
  isNear: boolean;
  hasOpenings: boolean;
  openings: Array<{ title: string; location: string; url: string; inUserCity: boolean; fresherFriendly: boolean }>;
  openingCount: number;
  feedMention: { count: number; latest: string } | null;
}

export interface Walkin {
  company: string;
  role: string;
  venue: string;
  city: string;
  date: string; // YYYY-MM-DD
  time: string;
  eligibility: string;
  mustBring?: string;
  source: string;
  notes?: string;
  url?: string; // source post link (live feed results)
  roundup?: boolean; // one post listing many drives/employers
  live?: boolean; // true when this came from the live RSS search (Reload), not the curated list
  seeded?: boolean; // true for the seeded sample drives (demo parity) — shown with a Sample pill, not ledger-verified
}

// Per-drive attendance status, stored per user in localStorage (the
// walk-ins list itself is shared). Default: a past drive is Missed, any
// other drive is Upcoming — one tap on a status pill changes it.
export type WalkinStatus = 'Upcoming' | 'Attended' | 'Skipped' | 'Missed';

const WALKIN_STATUSES: WalkinStatus[] = ['Upcoming', 'Attended', 'Skipped', 'Missed'];

export interface ImportReport {
  applicationsAdded: number;
  applicationsSkippedDuplicates: number;
  referralsAdded: number;
  referralsSkippedDuplicates: number;
  assessmentsAdded: number;
  assessmentsSkippedDuplicates: number;
  message: string;
}

// ==================== CONSTANTS ====================
const PIPELINE_STAGES: ApplicationStatus[] = [
  'Applied',
  'Assessment',
  'Interview',
  'Offer',
];

const ALL_STATUSES: ApplicationStatus[] = [
  'Applied',
  'Assessment',
  'Interview',
  'Offer',
  'Rejected',
  'Withdrawn',
];

const PLATFORMS: PlatformType[] = [
  'Naukri',
  'Indeed',
  'LinkedIn',
  'Referral',
  'Company site',
  'Instahyre',
  'Wellfound',
  'Other',
];

const WORK_TYPES: WorkType[] = ['On-site', 'Hybrid', 'Remote'];

const REFERRAL_STAGES: ReferralStage[] = [
  'Invited',
  'Accepted',
  'Referred',
  'HR Contacted',
  'Closed',
];

const ASSESSMENT_TYPES: AssessmentType[] = [
  'Assessment',
  'Take-home',
  'Interview',
  'Follow-up',
];

const PREP_SNIPPETS: Record<string, string> = {
  react:
    '• React Prep: Virtual DOM reconciliation, useEffect cleanup, useMemo/useCallback, Redux Toolkit / Context API, JWT auth flow in SPA.',
  django:
    '• Django Prep: Django ORM select_related vs prefetch_related, DRF serializers & ViewSets, middleware lifecycle, migrations & PostgreSQL indexing.',
  node: '• Node.js Prep: Event loop phases, Promises/async-await error handling, Express middleware chain, REST API rate limiting & CORS.',
  dsa: '• Coding / OA Prep: Sliding window, two pointers, hash maps, BFS/DFS graph traversal, SQL joins & window functions.',
  questions:
    '• Questions for Panel: What does the first 90-day onboarding roadmap look like for a fresher full-stack engineer on your team?',
};

const CACHE_KEY = 'jobradar_api_cache_v2';
const API_BASE = '/api';

// v5 hardening (Lingguang demo fix, ported): no data query may hang
// forever — every fetch gets an AbortController timeout and falls back
// gracefully instead of leaving the app stuck on a loading screen.
const API_TIMEOUT_MS = 15000; // default for all data queries
const AUTH_TIMEOUT_MS = 10000; // sign-in check must never block first paint
const LIVE_FETCH_TIMEOUT_MS = 45000; // walk-ins live search / companies-near fan out to many feeds

// ==================== DATE & MATH HELPERS ====================
function getLocalDateString(daysAgo = 0): string {
  const now = new Date();
  const target = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() - daysAgo
  );
  const yyyy = target.getFullYear();
  const mm = String(target.getMonth() + 1).padStart(2, '0');
  const dd = String(target.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function parseLocalDateMidnight(dateStr?: string): number | null {
  if (!dateStr || typeof dateStr !== 'string') return null;
  const parts = dateStr.trim().split('T')[0].split('-');
  if (parts.length !== 3) return null;
  const y = parseInt(parts[0], 10);
  const m = parseInt(parts[1], 10) - 1;
  const d = parseInt(parts[2], 10);
  const dt = new Date(y, m, d);
  return isNaN(dt.getTime()) ? null : dt.getTime();
}

function parseLocalDateTimeMs(dtStr?: string): number | null {
  if (!dtStr || typeof dtStr !== 'string') return null;
  const clean = dtStr.trim();
  const match = clean.match(
    /^(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{2}):(\d{2})(?::(\d{2}))?)?/
  );
  if (match) {
    const y = parseInt(match[1], 10);
    const m = parseInt(match[2], 10) - 1;
    const d = parseInt(match[3], 10);
    const hh = match[4] !== undefined ? parseInt(match[4], 10) : 17;
    const mm = match[5] !== undefined ? parseInt(match[5], 10) : 0;
    const ss = match[6] !== undefined ? parseInt(match[6], 10) : 0;
    const dt = new Date(y, m, d, hh, mm, ss);
    return isNaN(dt.getTime()) ? null : dt.getTime();
  }
  const fallback = new Date(clean);
  return isNaN(fallback.getTime()) ? null : fallback.getTime();
}

function getDaysSince(dateStr?: string): number {
  const ms = parseLocalDateMidnight(dateStr);
  if (ms === null) return 0;
  const now = new Date();
  const todayMs = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  ).getTime();
  return Math.round((todayMs - ms) / 86400000);
}

function formatReadableDate(dateStr?: string): string {
  const ms = parseLocalDateMidnight(dateStr);
  if (ms === null) return dateStr || '';
  return new Date(ms).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function formatTime12Hour(ms: number): string {
  const dt = new Date(ms);
  let hours = dt.getHours();
  const mins = String(dt.getMinutes()).padStart(2, '0');
  const ampm = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12;
  if (hours === 0) hours = 12;
  return `${hours}:${mins} ${ampm}`;
}

interface DeadlineEval {
  deadlineMs: number;
  isOverdue: boolean;
  isToday: boolean;
  badgeText: string;
  readableDateTime: string;
}

function evaluateDeadline(datetimeStr?: string, nowMs = Date.now()): DeadlineEval | null {
  const deadlineMs = parseLocalDateTimeMs(datetimeStr);
  if (deadlineMs === null) return null;

  const now = new Date(nowMs);
  const diffMs = deadlineMs - nowMs;
  const dDate = new Date(deadlineMs);
  const isSameDay =
    dDate.getFullYear() === now.getFullYear() &&
    dDate.getMonth() === now.getMonth() &&
    dDate.getDate() === now.getDate();

  const readableDateTime = `${dDate.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
  })}, ${formatTime12Hour(deadlineMs)}`;

  if (diffMs <= 0) {
    const overdueMins = Math.max(1, Math.floor(Math.abs(diffMs) / 60000));
    const overdueDays = Math.floor(overdueMins / 1440);
    const overdueHours = Math.floor((overdueMins % 1440) / 60);
    const agoStr =
      overdueDays > 0
        ? `${overdueDays}d ${overdueHours}h ago`
        : overdueHours > 0
        ? `${overdueHours}h ${overdueMins % 60}m ago`
        : `${overdueMins}m ago`;

    return {
      deadlineMs,
      isOverdue: true,
      isToday: isSameDay,
      badgeText: `OVERDUE (${agoStr})`,
      readableDateTime,
    };
  }

  const totalMinutes = Math.max(1, Math.floor(diffMs / 60000));
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const mins = totalMinutes % 60;

  const relativeStr =
    days > 0
      ? `in ${days}d ${hours}h`
      : hours > 0
      ? `in ${hours}h ${mins}m`
      : `in ${mins}m`;

  if (isSameDay) {
    return {
      deadlineMs,
      isOverdue: false,
      isToday: true,
      badgeText: `TODAY ${formatTime12Hour(deadlineMs)} · ${relativeStr}`,
      readableDateTime,
    };
  }

  return {
    deadlineMs,
    isOverdue: false,
    isToday: false,
    badgeText: relativeStr,
    readableDateTime,
  };
}

function getAppDupKey(item: {
  company?: string;
  role?: string;
  dateApplied?: string;
  date?: string;
}): string {
  const c = String(item.company || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
  const r = String(item.role || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
  const d = String(item.dateApplied || item.date || '').trim();
  return `${c}||${r}||${d}`;
}

function getRefDupKey(item: {
  name?: string;
  company?: string;
  role?: string;
}): string {
  const n = String(item.name || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
  const c = String(item.company || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
  const r = String(item.role || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
  return `${n}||${c}||${r}`;
}

function getAsmtDupKey(item: {
  title?: string;
  company?: string;
  deadline?: string;
}): string {
  const t = String(item.title || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
  const c = String(item.company || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
  const d = String(item.deadline || '').trim();
  return `${t}||${c}||${d}`;
}

// ==================== MAIN COMPONENT ====================
export default function App() {
  // Primary State (starts completely EMPTY — zero sample applications/referrals/assessments)
  const [applications, setApplications] = useState<JobApplication[]>([]);
  const [referrals, setReferrals] = useState<ReferralContact[]>([]);
  // Walk-ins near me: shared list from GET /api/walkins (not per-user).
  const [walkins, setWalkins] = useState<Walkin[]>([]);
  const [assessments, setAssessments] = useState<AssessmentItem[]>([]);
  const [apiConnected, setApiConnected] = useState<boolean>(false);
  const [currentUser, setCurrentUser] = useState<{
    id: string;
    name: string;
    email: string;
    headline: string;
  } | null>(null);
  const [authChecked, setAuthChecked] = useState<boolean>(false);
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [authName, setAuthName] = useState('');
  const [authEmail, setAuthEmail] = useState('');
  const [authHeadline, setAuthHeadline] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [nowTick, setNowTick] = useState<number>(Date.now());

  // Navigation & UI Tabs
  const [activeTab, setActiveTab] = useState<'applications' | 'referrals' | 'schema'>(
    'applications'
  );
  const [showCompletedDeadlines, setShowCompletedDeadlines] = useState<boolean>(false);

  // Application Filters (Platform, Status, WorkType, Date Range, Search, Sort)
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [filterStatus, setFilterStatus] = useState<string>('ALL');
  const [filterPlatform, setFilterPlatform] = useState<string>('ALL');
  const [filterWorkType, setFilterWorkType] = useState<string>('ALL');
  const [filterDateFrom, setFilterDateFrom] = useState<string>('');
  const [filterDateTo, setFilterDateTo] = useState<string>('');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest' | 'company'>('newest');
  // Mobile-only: whether the collapsible Filters panel is open (phone layout).
  const [showFilters, setShowFilters] = useState<boolean>(false);
  // Walk-ins near me: whether the full-screen Walk-ins view is open.
  const [showWalkins, setShowWalkins] = useState<boolean>(false);
  // Live search results from the Reload button (POST /api/walkins/refresh).
  // Kept separate from the curated list so a failed/empty live search never
  // wipes the saved drives; merged into sortedWalkins below.
  const [liveWalkins, setLiveWalkins] = useState<Walkin[]>([]);
  // Starts true so the dashboard tile shows "…" from the very first paint
  // (never a "0 drives" flash) until the live search completes.
  const [walkinsRefreshing, setWalkinsRefreshing] = useState<boolean>(true);
  // Live-search status (real-time): the last successful live fetch, kept as
  // structured fields so the Walk-ins view can show "Live · updated HH:MM"
  // (or "just now") + feed health. `walkinsRefreshSeq` guards against a
  // stale reply (e.g. the sign-in preload, or a slow earlier fetch)
  // overwriting a fresher one — only the latest refresh may set state.
  const [walkinsLiveAtMs, setWalkinsLiveAtMs] = useState<number | null>(null);
  const [walkinsKeptFromEarlier, setWalkinsKeptFromEarlier] = useState(0); // drives kept from earlier refreshes (server payload)
  const [walkinsFeedsOk, setWalkinsFeedsOk] = useState<number>(0);
  const [walkinsFeedsChecked, setWalkinsFeedsChecked] = useState<number>(0);
  const walkinsRefreshSeq = useRef<number>(0);
  const [walkinsRefreshError, setWalkinsRefreshError] = useState<string>('');
  // Data-load failure banner: set when the live fetch fails (server down,
  // timeout) so the page shows a visible retry entry at the top instead of
  // failing silently on stale or empty data.
  const [dataLoadError, setDataLoadError] = useState<boolean>(false);
  // Per-drive walk-in status (Upcoming / Attended / Skipped / Missed),
  // stored per user in localStorage — the walk-ins list itself is shared.
  const [walkinStatuses, setWalkinStatuses] = useState<Record<string, WalkinStatus>>({});
  const [walkinCityFilter, setWalkinCityFilter] = useState<'ALL' | 'Chennai' | 'Bengaluru'>('ALL');
  const [walkinDateFilter, setWalkinDateFilter] = useState<'TODAY' | 'THIS_WEEK' | 'ALL'>('THIS_WEEK');
  // Companies near me: location-based search (GET /api/companies/near).
  // Takes the user's location, finds companies near them, checks each for
  // openings (ATS board + feed mentions), and shows near ones on top.
  const [userLoc, setUserLoc] = useState<{ lat: number; lng: number; city: string } | null>(null);
  const [nearCompanies, setNearCompanies] = useState<CompanyNear[]>([]);
  const [nearLoading, setNearLoading] = useState<boolean>(false);
  const [nearError, setNearError] = useState<string>('');
  const [nearFetched, setNearFetched] = useState<boolean>(false);
  // Collapsible: the near-me list opens as a bar below the header when the
  // user taps "Near me" (or the arrow), and only the nearby companies show
  // — the farther ones are not useful here, so they are not listed.
  const [nearExpanded, setNearExpanded] = useState<boolean>(false);

  // Referral Filters
  const [referralSearch, setReferralSearch] = useState<string>('');
  const [referralStageFilter, setReferralStageFilter] = useState<string>('ALL');
  const [referralSort, setReferralSort] = useState<'nudge-first' | 'recent' | 'company'>(
    'nudge-first'
  );

  // Recent-first lists: each list shows the last 7 days by default, with
  // the rest hidden behind a "Show all" expander (arrow). The collapse does
  // not apply to the follow-up / nudge filters, whose items are old by
  // definition.
  const [showAllApplications, setShowAllApplications] = useState<boolean>(false);
  const [showAllReferrals, setShowAllReferrals] = useState<boolean>(false);
  const [showAllDeadlines, setShowAllDeadlines] = useState<boolean>(false);
  const [showAllRadar, setShowAllRadar] = useState<boolean>(false);
  // Deadlines panel type filter, set by the In-Assessment / Interviews stat
  // cards so the click lands on exactly what the card counts (deadline
  // items, not applications — the old click filtered the applications list
  // by status and showed 0 of 666). 'Assessment' covers Assessment +
  // Take-home, matching the In-Assessment card's count.
  const [deadlineTypeFilter, setDeadlineTypeFilter] = useState<'ALL' | 'Assessment' | 'Interview'>('ALL');
  // Load-more in 60s (reference pattern): once expanded, older items
  // appear 60 at a time instead of rendering a 600-row list at once.
  const [appExpandedCount, setAppExpandedCount] = useState<number>(60);
  const [refExpandedCount, setRefExpandedCount] = useState<number>(60);

  // Collapse back to the last 7 days whenever the filters change.
  useEffect(() => {
    setShowAllApplications(false);
    setAppExpandedCount(60);
  }, [searchQuery, filterStatus, filterPlatform, filterWorkType, filterDateFrom, filterDateTo, sortOrder]);
  useEffect(() => {
    setShowAllReferrals(false);
    setRefExpandedCount(60);
  }, [referralSearch, referralStageFilter, referralSort]);

  // Modals State
  const [appModalOpen, setAppModalOpen] = useState<boolean>(false);
  const [editingAppId, setEditingAppId] = useState<string | null>(null);
  const [appForm, setAppForm] = useState({
    company: '',
    role: '',
    location: 'Bengaluru',
    workType: 'Hybrid' as WorkType,
    platform: 'Naukri' as PlatformType,
    status: 'Applied' as ApplicationStatus,
    dateApplied: getLocalDateString(0),
    salary: '',
    link: '',
    notes: '',
    prepNotes: '',
    nextStepType: '' as AssessmentType | '',
    nextStepDatetime: '',
    nextStepLink: '',
    nextStepDone: false,
  });

  const [referralModalOpen, setReferralModalOpen] = useState<boolean>(false);
  const [editingRefId, setEditingRefId] = useState<string | null>(null);
  const [refForm, setRefForm] = useState({
    name: '',
    company: '',
    role: '',
    stage: 'Invited' as ReferralStage,
    dateLastContact: getLocalDateString(0),
    contactLink: '',
    notes: '',
  });

  const [asmtModalOpen, setAsmtModalOpen] = useState<boolean>(false);
  const [editingAsmtId, setEditingAsmtId] = useState<string | null>(null);
  const [asmtForm, setAsmtForm] = useState({
    title: '',
    company: '',
    role: '',
    type: 'Assessment' as AssessmentType,
    deadline: '',
    link: '',
    done: false,
    notes: '',
  });

  const [importModalOpen, setImportModalOpen] = useState<boolean>(false);
  const [importMode, setImportMode] = useState<'import' | 'export'>('import');
  const [importJsonText, setImportJsonText] = useState<string>('');
  const [lastImportReport, setLastImportReport] = useState<ImportReport | null>(null);

  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
  }, []);

  useEffect(() => {
    if (!toastMsg) return;
    const t = setTimeout(() => setToastMsg(null), 4500);
    return () => clearTimeout(t);
  }, [toastMsg]);

  // Live countdown ticker every 15 seconds
  useEffect(() => {
    const id = setInterval(() => setNowTick(Date.now()), 15000);
    return () => clearInterval(id);
  }, []);

  // Write read-through cache to localStorage (only as offline/preview cache; backend is primary store)
  const syncCache = useCallback(
    (
      nextApps: JobApplication[],
      nextRefs: ReferralContact[],
      nextAsmts: AssessmentItem[]
    ) => {
      try {
        localStorage.setItem(
          cacheKeyFor(),
          JSON.stringify({
            applications: nextApps,
            referrals: nextRefs,
            assessments: nextAsmts,
          })
        );
      } catch {
        // Ignore storage errors in sandboxed iframes
      }
    },
    []
  );

  // Offline cache is keyed per account so one browser never shows another user's data.
  const cacheKeyFor = () => {
    const uid = localStorage.getItem('jobradar_user_id') || 'anon';
    return `${CACHE_KEY}_${uid}`;
  };

  // Authenticated API calls: attach the session token; a 401 ends the session.
  // Every call carries an AbortController timeout (default 15s) — a hung
  // request aborts instead of hanging the page forever; callers fall back
  // to cache / empty state / an error message on abort.
  const apiFetch = useCallback(async (url: string, init: RequestInit = {}, timeoutMs: number = API_TIMEOUT_MS) => {
    const token = localStorage.getItem('jobradar_token') || '';
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        ...init,
        signal: init.signal ?? ctrl.signal,
        headers: {
          ...(init.headers || {}),
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });
      if (res.status === 401) {
        localStorage.removeItem('jobradar_token');
        localStorage.removeItem('jobradar_user_id');
        setCurrentUser(null);
      }
      return res;
    } finally {
      clearTimeout(timer);
    }
  }, []);

  // Initial fetch from Express REST API (with fallback to empty/cached state when previewed standalone)
  // v5 render-early: each list loads on its own and paints the moment it
  // arrives — a slow or failed list never holds the other two hostage, and
  // a failed list falls back to its own cached copy (never a blank page).
  // A failure anywhere sets dataLoadError, which shows the retry banner.
  const fetchFromBackend = useCallback(async () => {
    // Walk-ins are a shared list (not per-user); fetch them separately so a
    // missing endpoint never blocks the applications/referrals/assessments load.
    apiFetch(`${API_BASE}/walkins`)
      .then(async (r) => {
        if (r.ok) {
          const d = await r.json();
          if (Array.isArray(d)) setWalkins(d);
        }
      })
      .catch(() => {
        // Leave walk-ins empty; the empty state covers it.
      });

    const loadList = (
      endpoint: 'applications' | 'referrals' | 'assessments',
      setter: (items: any[]) => void
    ): Promise<'ok' | 'error' | 'unauthorized'> =>
      apiFetch(`${API_BASE}/${endpoint}`)
        .then(async (res) => {
          if (res.status === 401) return 'unauthorized' as const;
          if (!res.ok) return 'error' as const;
          const data = await res.json();
          setter(Array.isArray(data) ? data : []);
          return 'ok' as const;
        })
        .catch(() => {
          // Backend not reachable (or timed out): fall back to this list's
          // cached copy so the page still shows data instead of empty.
          try {
            const raw = localStorage.getItem(cacheKeyFor());
            if (raw) {
              const parsed = JSON.parse(raw);
              const cached = parsed[endpoint];
              if (Array.isArray(cached)) setter(cached);
            }
          } catch {
            // Start with a clean empty list
          }
          return 'error' as const;
        });

    const results = await Promise.all([
      loadList('applications', setApplications),
      loadList('referrals', setReferrals),
      loadList('assessments', setAssessments),
    ]);

    if (results.includes('unauthorized')) {
      // Session ended: never fall back to cached data for a signed-out user.
      setApplications([]);
      setReferrals([]);
      setAssessments([]);
      setApiConnected(false);
      setDataLoadError(false);
      return;
    }
    if (results.every((r) => r === 'ok')) {
      setApiConnected(true);
      setDataLoadError(false);
    } else {
      // At least one list failed: show the data we have (live + cached)
      // and the retry banner at the top instead of failing silently.
      setApiConnected(false);
      setDataLoadError(true);
    }
  }, [apiFetch]);

  // Keep the offline cache fresh from COMPLETE live loads only
  // (apiConnected): writing on every change would overwrite good cache
  // with partial data while a reload is still in flight (e.g. one list
  // hanging on its timeout) — exactly the stale-cache loss this guards.
  // Guarded to a signed-in user so a sign-out never overwrites good cache
  // with empty lists.
  useEffect(() => {
    if (!currentUser || !apiConnected) return;
    syncCache(applications, referrals, assessments);
  }, [applications, referrals, assessments, currentUser, apiConnected, syncCache]);

  const retryLoad = useCallback(() => {
    setDataLoadError(false);
    fetchFromBackend();
  }, [fetchFromBackend]);

  // Validate a saved session on load, then load data only for a signed-in user.
  // The check carries a 10s timeout: a hung auth call must never leave the
  // app stuck on the loading screen — on timeout the sign-in screen renders
  // and the user can retry once the server is warm.
  useEffect(() => {
    const token = localStorage.getItem('jobradar_token');
    if (!token) {
      setAuthChecked(true);
      return;
    }
    apiFetch(`${API_BASE}/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    }, AUTH_TIMEOUT_MS)
      .then(async (res) => {
        if (res.ok) {
          const me = await res.json();
          setCurrentUser(me);
          localStorage.setItem('jobradar_user_id', me.id);
        } else {
          localStorage.removeItem('jobradar_token');
          localStorage.removeItem('jobradar_user_id');
        }
      })
      .catch(() => {})
      .finally(() => setAuthChecked(true));
  }, []);

  useEffect(() => {
    if (currentUser) {
      fetchFromBackend();
    } else if (authChecked) {
      setApplications([]);
      setReferrals([]);
      setAssessments([]);
      setApiConnected(false);
    }
  }, [fetchFromBackend, currentUser, authChecked]);

  // Keep the tracker fresh every day: re-fetch in the background while the
  // tab is open (every 10 minutes) and whenever the tab regains focus, so
  // the nightly refresh shows up without a manual reload or re-sign-in.
  useEffect(() => {
    if (!currentUser) return;
    const refresh = () => {
      fetchFromBackend();
    };
    const id = window.setInterval(refresh, 10 * 60 * 1000);
    const onFocus = () => refresh();
    const onVisibility = () => {
      if (!document.hidden) refresh();
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [fetchFromBackend, currentUser]);

  // ==================== COMPUTED DASHBOARD & WEEKLY STATS ====================
  const stats = useMemo(() => {
    const total = applications.length;
    const isThisWeek = (d: string) => {
      const days = getDaysSince(d);
      return days >= 0 && days < 7;
    };
    const isLastWeek = (d: string) => {
      const days = getDaysSince(d);
      return days >= 7 && days < 14;
    };
    const isTsThisWeek = (ts?: number | null) => {
      if (!ts) return false;
      const now = new Date();
      const todayMid = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate()
      ).getTime();
      return ts >= todayMid - 6 * 86400000 && ts <= now.getTime() + 86400000;
    };

    const appliedThisWeek = applications.filter((a) => isThisWeek(a.dateApplied)).length;
    const appliedLastWeek = applications.filter((a) => isLastWeek(a.dateApplied)).length;

    // Stage counts are derived from ALL underlying stage evidence, not only
    // from the manually flipped status field: an open next step, a linked
    // standalone assessment, or a completed step all count, so the top cards
    // move the moment the underlying data does.
    const linkedAsmtsByApp = new Map<string, AssessmentItem[]>();
    assessments.forEach((s) => {
      if (!s.applicationId) return;
      const arr = linkedAsmtsByApp.get(s.applicationId) || [];
      arr.push(s);
      linkedAsmtsByApp.set(s.applicationId, arr);
    });
    const hasOpenStage = (a: JobApplication, types: AssessmentType[]) => {
      if (a.nextStepType && types.includes(a.nextStepType) && !a.nextStepDone) {
        return true;
      }
      const linked = linkedAsmtsByApp.get(a.id) || [];
      return linked.some((s) => types.includes(s.type) && !s.done);
    };
    const hasAnyStage = (a: JobApplication, types: AssessmentType[]) => {
      if (hasOpenStage(a, types)) return true;
      if (a.nextStepDone && a.nextStepType && types.includes(a.nextStepType)) {
        return true;
      }
      if (
        Array.isArray(a.completedSteps) &&
        a.completedSteps.some((s) => types.includes(s.type))
      ) {
        return true;
      }
      const linked = linkedAsmtsByApp.get(a.id) || [];
      return linked.some((s) => types.includes(s.type));
    };
    const ASSESS_STAGE: AssessmentType[] = ['Assessment', 'Take-home'];
    const inAssessment =
      applications.filter(
        (a) => a.status === 'Assessment' || hasOpenStage(a, ASSESS_STAGE)
      ).length +
      assessments.filter(
        (s) => !s.done && ASSESS_STAGE.includes(s.type) && !s.applicationId
      ).length;
    const interviews =
      applications.filter(
        (a) => a.status === 'Interview' || hasOpenStage(a, ['Interview'])
      ).length +
      assessments.filter(
        (s) => !s.done && s.type === 'Interview' && !s.applicationId
      ).length;
    const offers = applications.filter((a) => a.status === 'Offer').length;

    const isProgressed = (a: JobApplication) =>
      a.status === 'Assessment' ||
      a.status === 'Interview' ||
      a.status === 'Offer' ||
      hasAnyStage(a, ['Assessment', 'Take-home', 'Interview']);

    const movedPastApplied = applications.filter(isProgressed).length;
    const responseRate =
      total > 0 ? Math.round((movedPastApplied / total) * 1000) / 10 : 0;

    const priorWeekApps = applications.filter((a) => getDaysSince(a.dateApplied) >= 7);
    const priorProgressed = priorWeekApps.filter(isProgressed).length;
    const lastWeekRate =
      priorWeekApps.length > 0
        ? Math.round((priorProgressed / priorWeekApps.length) * 1000) / 10
        : 0;
    const responseDelta = Math.round((responseRate - lastWeekRate) * 10) / 10;

    // Assessments completed this week. An item only counts when it carries a
    // completion timestamp inside this week — a done item with no timestamp
    // must not inflate "this week" forever.
    const standaloneAsmtsDone = assessments.filter(
      (s) =>
        s.done &&
        (s.type === 'Assessment' || s.type === 'Take-home') &&
        !!s.completedAt &&
        isTsThisWeek(s.completedAt)
    ).length;

    const appAsmtsDone = applications.filter((a) => {
      if (
        a.nextStepDone &&
        (a.nextStepType === 'Assessment' || a.nextStepType === 'Take-home') &&
        !!a.nextStepCompletedAt &&
        isTsThisWeek(a.nextStepCompletedAt)
      ) {
        return true;
      }
      return (
        Array.isArray(a.completedSteps) &&
        a.completedSteps.some(
          (s) =>
            (s.type === 'Assessment' || s.type === 'Take-home') &&
            isTsThisWeek(s.completedAt)
        )
      );
    }).length;

    // Interviews attended this week. Same timestamp rule as above, and an
    // application merely applied this week with Interview status does not
    // count as an attended interview — only a recorded interview does.
    const standaloneInterviewsDone = assessments.filter(
      (s) =>
        s.done &&
        s.type === 'Interview' &&
        !!s.completedAt &&
        isTsThisWeek(s.completedAt)
    ).length;

    const appInterviewsDone = applications.filter((a) => {
      if (
        a.nextStepDone &&
        a.nextStepType === 'Interview' &&
        !!a.nextStepCompletedAt &&
        isTsThisWeek(a.nextStepCompletedAt)
      ) {
        return true;
      }
      if (
        Array.isArray(a.completedSteps) &&
        a.completedSteps.some(
          (s) => s.type === 'Interview' && isTsThisWeek(s.completedAt)
        )
      ) {
        return true;
      }
      return false;
    }).length;

    return {
      total,
      appliedThisWeek,
      appliedLastWeek,
      inAssessment,
      interviews,
      offers,
      movedPastApplied,
      responseRate,
      lastWeekRate,
      responseDelta,
      assessmentsCompletedThisWeek: standaloneAsmtsDone + appAsmtsDone,
      interviewsAttendedThisWeek: standaloneInterviewsDone + appInterviewsDone,
    };
  }, [applications, assessments]);

  // Combined Timed Deadlines (Standalone Assessments + Application Next-Steps)
  const combinedDeadlines = useMemo(() => {
    interface UnifiedDeadline {
      uid: string;
      sourceKind: 'standalone' | 'application';
      sourceId: string;
      title: string;
      company: string;
      role: string;
      type: AssessmentType;
      deadline: string;
      link: string;
      done: boolean;
      eval: DeadlineEval;
    }

    const active: UnifiedDeadline[] = [];
    const completed: UnifiedDeadline[] = [];
    // No deadline set (the mail carried no date/link yet — e.g. the IBM
    // invite, the HireX scheduling note): real records all the same. They
    // live in their own group so the panel total agrees with the data
    // instead of silently dropping them; they are never overdue/today.
    const noDeadline: UnifiedDeadline[] = [];
    const NO_DEADLINE_EVAL: DeadlineEval = {
      deadlineMs: Number.POSITIVE_INFINITY,
      isOverdue: false,
      isToday: false,
      badgeText: 'NO DEADLINE',
      readableDateTime: '',
    };

    assessments.forEach((asmt) => {
      if (!asmt.deadline) {
        const item: UnifiedDeadline = {
          uid: `asmt-${asmt.id}`,
          sourceKind: 'standalone',
          sourceId: asmt.id,
          title: asmt.title,
          company: asmt.company,
          role: asmt.role || '',
          type: asmt.type,
          deadline: '',
          link: asmt.link || '',
          done: asmt.done,
          eval: NO_DEADLINE_EVAL,
        };
        if (asmt.done) completed.push(item);
        else noDeadline.push(item);
        return;
      }
      const ev = evaluateDeadline(asmt.deadline, nowTick);
      if (!ev) return;
      const item: UnifiedDeadline = {
        uid: `asmt-${asmt.id}`,
        sourceKind: 'standalone',
        sourceId: asmt.id,
        title: asmt.title,
        company: asmt.company,
        role: asmt.role || '',
        type: asmt.type,
        deadline: asmt.deadline,
        link: asmt.link || '',
        done: asmt.done,
        eval: ev,
      };
      if (asmt.done) completed.push(item);
      else active.push(item);
    });

    applications.forEach((app) => {
      if (!app.nextStepType) return;
      if (!app.nextStepDatetime) {
        const item: UnifiedDeadline = {
          uid: `appstep-${app.id}`,
          sourceKind: 'application',
          sourceId: app.id,
          title: `${app.nextStepType} — ${app.role}`,
          company: app.company,
          role: app.role,
          type: app.nextStepType as AssessmentType,
          deadline: '',
          link: app.nextStepLink || app.link || '',
          done: Boolean(app.nextStepDone),
          eval: NO_DEADLINE_EVAL,
        };
        if (item.done) completed.push(item);
        else noDeadline.push(item);
        return;
      }
      const ev = evaluateDeadline(app.nextStepDatetime, nowTick);
      if (!ev) return;
      const item: UnifiedDeadline = {
        uid: `appstep-${app.id}`,
        sourceKind: 'application',
        sourceId: app.id,
        title: `${app.nextStepType} — ${app.role}`,
        company: app.company,
        role: app.role,
        type: app.nextStepType as AssessmentType,
        deadline: app.nextStepDatetime,
        link: app.nextStepLink || app.link || '',
        done: Boolean(app.nextStepDone),
        eval: ev,
      };
      if (item.done) completed.push(item);
      else active.push(item);
    });

    // Pin overdue items at the top, then sort by exact deadline timestamp ascending
    active.sort((a, b) => {
      if (a.eval.isOverdue !== b.eval.isOverdue) {
        return a.eval.isOverdue ? -1 : 1;
      }
      return a.eval.deadlineMs - b.eval.deadlineMs;
    });

    return {
      active,
      completed,
      noDeadline,
      overdueCount: active.filter((x) => x.eval.isOverdue).length,
    };
  }, [assessments, applications, nowTick]);

  // Follow-up Radar: applications stuck in "Applied" for 7+ days, oldest first
  const followUpRadarApps = useMemo(() => {
    return applications
      .filter((a) => a.status === 'Applied' && getDaysSince(a.dateApplied) >= 7)
      .slice()
      .sort((a, b) => {
        const msA = parseLocalDateMidnight(a.dateApplied) || 0;
        const msB = parseLocalDateMidnight(b.dateApplied) || 0;
        return msA !== msB ? msA - msB : a.createdAt - b.createdAt;
      });
  }, [applications]);

  // Today-first deadlines: due today or overdue. Future deadlines hide
  // behind the expander. (Empty-deadline items are not in this list at all.)
  const todayDeadlines = useMemo(
    () =>
      combinedDeadlines.active.filter(
        (item) => item.eval.isToday || item.eval.isOverdue
      ),
    [combinedDeadlines]
  );
  // All not-done deadlines: dated ones + the no-deadline group (which can
  // never be today/overdue, so it hides behind "Show all" with the future
  // ones — and appears when a stat card deep-links here with showAll on).
  const allActiveDeadlines = useMemo(
    () => [...combinedDeadlines.active, ...combinedDeadlines.noDeadline],
    [combinedDeadlines]
  );
  const visibleDeadlines = showAllDeadlines
    ? allActiveDeadlines
    : todayDeadlines;
  const hiddenDeadlinesCount =
    allActiveDeadlines.length - visibleDeadlines.length;
  // Type-filtered deadline lists (driven by the stat cards). 'Assessment'
  // matches Assessment + Take-home, exactly what the In-Assessment card
  // counts; 'Interview' matches Interview only.
  const filteredVisibleDeadlines = useMemo(() => {
    if (deadlineTypeFilter === 'ALL') return visibleDeadlines;
    return visibleDeadlines.filter((d) =>
      deadlineTypeFilter === 'Assessment'
        ? d.type === 'Assessment' || d.type === 'Take-home'
        : d.type === 'Interview'
    );
  }, [visibleDeadlines, deadlineTypeFilter]);
  const filteredCompletedDeadlines = useMemo(() => {
    if (deadlineTypeFilter === 'ALL') return combinedDeadlines.completed;
    return combinedDeadlines.completed.filter((d) =>
      deadlineTypeFilter === 'Assessment'
        ? d.type === 'Assessment' || d.type === 'Take-home'
        : d.type === 'Interview'
    );
  }, [combinedDeadlines.completed, deadlineTypeFilter]);

  // Follow-up Radar: action items, all old by definition, so the list is
  // capped at the 6 oldest with the rest behind the expander.
  const visibleRadarApps = showAllRadar
    ? followUpRadarApps
    : followUpRadarApps.slice(0, 6);

  // Filtered & Sorted Applications (Search + Platform + Status + WorkType + Date Range)
  const filteredApplications = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const fromMs = filterDateFrom ? parseLocalDateMidnight(filterDateFrom) : null;
    const toMs = filterDateTo ? parseLocalDateMidnight(filterDateTo) : null;

    const list = applications.filter((app) => {
      if (filterStatus === 'FOLLOWUP') {
        if (!(app.status === 'Applied' && getDaysSince(app.dateApplied) >= 7)) {
          return false;
        }
      } else if (filterStatus !== 'ALL' && app.status !== filterStatus) {
        return false;
      }

      // Default "All Statuses" view hides Rejected — rejected records only
      // appear when the user explicitly picks the Rejected filter.
      if (filterStatus === 'ALL' && app.status === 'Rejected') {
        return false;
      }

      const appPlatform = app.platform || app.source;
      if (filterPlatform !== 'ALL' && appPlatform !== filterPlatform) {
        return false;
      }

      if (filterWorkType !== 'ALL' && app.workType !== filterWorkType) {
        return false;
      }

      if (fromMs !== null) {
        const appMs = parseLocalDateMidnight(app.dateApplied);
        if (appMs === null || appMs < fromMs) return false;
      }

      if (toMs !== null) {
        const appMs = parseLocalDateMidnight(app.dateApplied);
        if (appMs === null || appMs > toMs) return false;
      }

      if (q) {
        const hay = [
          app.company,
          app.role,
          app.location,
          appPlatform,
          app.workType,
          app.salary,
          app.notes,
          app.prepNotes,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    });

    list.sort((a, b) => {
      if (sortOrder === 'company') {
        return a.company.localeCompare(b.company);
      }
      const msA = parseLocalDateMidnight(a.dateApplied) || 0;
      const msB = parseLocalDateMidnight(b.dateApplied) || 0;
      if (sortOrder === 'oldest') {
        return msA !== msB ? msA - msB : a.createdAt - b.createdAt;
      }
      return msB !== msA ? msB - msA : b.createdAt - a.createdAt;
    });

    return list;
  }, [
    applications,
    searchQuery,
    filterStatus,
    filterPlatform,
    filterWorkType,
    filterDateFrom,
    filterDateTo,
    sortOrder,
  ]);

  // Referral Nudge helper: contact stuck 3+ days in active stage (Invited / Accepted / Referred)
  const isReferralNudgeDue = useCallback((ref: ReferralContact) => {
    const stage = ref.stage || ref.status;
    if (stage === 'Closed' || stage === 'HR Contacted') return false;
    return getDaysSince(ref.dateLastContact) >= 3;
  }, []);

  const filteredReferrals = useMemo(() => {
    const q = referralSearch.trim().toLowerCase();
    const list = referrals.filter((ref) => {
      const stage = ref.stage || ref.status;
      if (referralStageFilter === 'NUDGE') {
        if (!isReferralNudgeDue(ref)) return false;
      } else if (referralStageFilter !== 'ALL' && stage !== referralStageFilter) {
        return false;
      }
      if (q) {
        const hay = [ref.name, ref.company, ref.role, stage, ref.notes]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      if (referralSort === 'company') return a.company.localeCompare(b.company);
      const msA = parseLocalDateMidnight(a.dateLastContact) || 0;
      const msB = parseLocalDateMidnight(b.dateLastContact) || 0;
      if (referralSort === 'recent') return msB - msA;
      const nudgeA = isReferralNudgeDue(a);
      const nudgeB = isReferralNudgeDue(b);
      if (nudgeA !== nudgeB) return nudgeA ? -1 : 1;
      return msA - msB;
    });

    return list;
  }, [referrals, referralSearch, referralStageFilter, referralSort, isReferralNudgeDue]);

  // Recent-first applications: the last 7 days show by default (today +
  // the previous 6 days), so the list is never empty while today's data is
  // still being entered after the day's work completes. Older items hide
  // behind the "Show all" expander. The follow-up filter is exempt —
  // its items are old by definition.
  const applicationsCollapseApplies = filterStatus !== 'FOLLOWUP';
  const recentApplications = useMemo(
    () =>
      filteredApplications.filter((a) => {
        const days = getDaysSince(a.dateApplied);
        return days >= 0 && days < 7;
      }),
    [filteredApplications]
  );
  // Older applications (7+ days) — shown in 60s behind the "Show all"
  // expander (reference load-more pattern), so a 600-row list never
  // renders at once.
  const olderApplications = useMemo(
    () =>
      filteredApplications.filter((a) => getDaysSince(a.dateApplied) >= 7),
    [filteredApplications]
  );
  const visibleApplications = !applicationsCollapseApplies
    ? filteredApplications
    : showAllApplications
      ? [...recentApplications, ...olderApplications.slice(0, appExpandedCount)]
      : recentApplications;
  const hiddenApplicationsCount =
    filteredApplications.length - visibleApplications.length;
  const rejectedCount = useMemo(
    () => applications.filter((a) => a.status === 'Rejected').length,
    [applications]
  );

  // Recent-first referrals: contacts touched in the last 7 days show by
  // default, so the list is never empty while today's data is still being
  // entered. The nudge filter is exempt — its items are 3+ days old.
  const referralsCollapseApplies = referralStageFilter !== 'NUDGE';
  const recentReferrals = useMemo(
    () =>
      filteredReferrals.filter((ref) => {
        const days = getDaysSince(ref.dateLastContact);
        return days >= 0 && days < 7;
      }),
    [filteredReferrals]
  );
  // Walk-ins Reload: live search. Tapping Reload in the Walk-ins view calls
  // POST /api/walkins/refresh, which fetches the walk-in RSS feeds right now
  // (the Feed Radar idea) and returns fresh posts. Live results are shown
  // alongside the curated list, marked Live; a failed search leaves the
  // saved list untouched.
  const refreshWalkins = useCallback(async (force = false) => {
    // Real-time: a forced call fetches the 11 RSS feeds right now from the
    // server (bypassing its 30-min cache); a cached call is only used for
    // the sign-in preload that fills the dashboard tile cheaply.
    const seq = ++walkinsRefreshSeq.current;
    setWalkinsRefreshing(true);
    setWalkinsRefreshError('');
    try {
      // 45s timeout: the server fans out to 11 feeds — a hung feed must
      // end in the empty-state error below, never in a forever spinner.
      const r = await apiFetch(`${API_BASE}/walkins/refresh${force ? '?force=true' : ''}`, { method: 'POST' }, LIVE_FETCH_TIMEOUT_MS);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const d = await r.json();
      // A newer refresh started while this one was in flight — drop these
      // results; the newer call owns the status line.
      if (seq !== walkinsRefreshSeq.current) return;
      const live: Walkin[] = Array.isArray(d?.results) ? d.results : [];
      setLiveWalkins(live);
      const atMs = d?.refreshedAt ? Date.parse(d.refreshedAt) : Date.now();
      setWalkinsLiveAtMs(Number.isNaN(atMs) ? Date.now() : atMs);
      setWalkinsFeedsOk(typeof d?.feedsOk === 'number' ? d.feedsOk : 0);
      setWalkinsFeedsChecked(typeof d?.feedsChecked === 'number' ? d.feedsChecked : 0);
      setWalkinsKeptFromEarlier(Number(d?.keptFromEarlier ?? 0));
    } catch {
      if (seq !== walkinsRefreshSeq.current) return;
      setWalkinsRefreshError('Live search failed — showing the saved list. Tap Reload to try again.');
    } finally {
      if (seq === walkinsRefreshSeq.current) setWalkinsRefreshing(false);
    }
  }, [apiFetch]);

  // Real-time walk-ins: EVERY time the Walk-ins view opens, fetch the 11
  // feeds live from the internet right now (forced — bypasses the server's
  // 30-min cache), so the user sees fresh drives at that moment, not only
  // the nightly-saved ones. The saved drives render immediately and the
  // live results merge in as they arrive (sortedWalkins below); a failed
  // fetch leaves the saved list untouched.
  useEffect(() => {
    if (showWalkins) {
      refreshWalkins(true);
    }
  }, [showWalkins, refreshWalkins]);

  // Preload the live walk-in search once on sign-in so the dashboard
  // "Walk-ins near me" tile shows the real drive count (not 0) before the
  // Walk-ins view is ever opened. Server caches for 30 min, so this is cheap.
  const walkinsPreloaded = useRef(false);
  useEffect(() => {
    if (apiConnected && currentUser && !walkinsPreloaded.current) {
      walkinsPreloaded.current = true;
      refreshWalkins(false);
    }
  }, [apiConnected, currentUser, refreshWalkins]);

  // Companies near me: take the user's location, find companies near them,
  // and check each for openings (ATS board + feed mentions). Near companies
  // with openings come first; the rest go below. If the browser blocks
  // location, fall back to his known stay (Bengaluru, Marathahalli).
  const fetchCompaniesNear = useCallback(async (lat: number, lng: number) => {
    setNearLoading(true);
    setNearError('');
    setNearExpanded(true); // open the bar at once so the search animation shows
    try {
      // 45s timeout: the server reverse-geocodes and fans out to ATS boards
      // and feeds — a hung call must end in the error state, never spin forever.
      const r = await apiFetch(`${API_BASE}/companies/near?lat=${lat}&lng=${lng}&radiusKm=30`, {}, LIVE_FETCH_TIMEOUT_MS);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const d = await r.json();
      setUserLoc({ lat, lng, city: d?.city || '' });
      setNearCompanies(Array.isArray(d?.near) ? d.near : []);
      setNearFetched(true);
      setNearExpanded(true); // open the bar below to show the nearby companies
    } catch {
      setNearError('Could not load companies near you — check your connection and try again.');
    } finally {
      setNearLoading(false);
    }
  }, [apiFetch]);

  const findCompaniesNearMe = useCallback(() => {
    setNearError('');
    if (!('geolocation' in navigator)) {
      setNearError('Location is not available in this browser. Use Bengaluru instead.');
      return;
    }
    setNearLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => { fetchCompaniesNear(pos.coords.latitude, pos.coords.longitude); },
      () => {
        setNearLoading(false);
        setNearError('Location was blocked. Tap "Use Bengaluru" to search from Marathahalli instead.');
      },
      { timeout: 15000, maximumAge: 60000 }
    );
  }, [fetchCompaniesNear]);

  // Fallback: his known stay in Bengaluru (Marathahalli) when location is blocked.
  const useBengaluruForNear = useCallback(() => {
    fetchCompaniesNear(12.9506, 77.7020);
  }, [fetchCompaniesNear]);

  // Walk-ins near me: Bengaluru first (he is in Bengaluru, Marathahalli),
  // then soonest date first. Walk-ins are in-person, so a non-Bengaluru
  // city means travel is his decision — never booked. Live feed results are
  // merged in and marked Live; a live result that duplicates a curated drive
  // (same company + role + date) is dropped — the curated entry is the verified one.
  const sortedWalkins = useMemo(() => {
    // Only drives that have not happened yet: the server keeps upcoming drives
    // across refreshes, and a stale saved entry must not outlive its date.
    const todayStr = getLocalDateString(0);
    const upcoming = (w: Walkin) => !w.date || w.date >= todayStr;
    const curated = walkins.filter(upcoming);
    const curatedKeys = new Set(curated.map((w) => `${w.company.trim().toLowerCase()}|${w.date}`));
    const live = liveWalkins.filter(
      (w) => upcoming(w) && !curatedKeys.has(`${w.company.trim().toLowerCase()}|${w.date}`)
    );
    const merged = [...curated, ...live];
    return merged.sort((a, b) => {
      const aBlr = a.city.trim().toLowerCase() === 'bengaluru' ? 0 : 1;
      const bBlr = b.city.trim().toLowerCase() === 'bengaluru' ? 0 : 1;
      if (aBlr !== bBlr) return aBlr - bBlr;
      return a.date.localeCompare(b.date);
    });
  }, [walkins, liveWalkins]);

  // Walk-in attendance status: keyed per drive (company + date), stored per
  // user in localStorage. A drive whose date has passed defaults to Missed,
  // anything else defaults to Upcoming; one tap on a status pill overrides.
  const walkinStatusKey = (w: Walkin) =>
    `${w.company.trim().toLowerCase()}|${w.date}`;
  const walkinStatusStorageKey = () => {
    const uid = localStorage.getItem('jobradar_user_id') || 'anon';
    return `jobradar_walkin_status_${uid}`;
  };
  const getWalkinStatus = useCallback(
    (w: Walkin): WalkinStatus => {
      const saved = walkinStatuses[walkinStatusKey(w)];
      if (saved) return saved;
      return getDaysSince(w.date) > 0 ? 'Missed' : 'Upcoming';
    },
    [walkinStatuses]
  );
  const setWalkinStatus = useCallback((w: Walkin, status: WalkinStatus) => {
    setWalkinStatuses((prev) => ({ ...prev, [walkinStatusKey(w)]: status }));
  }, []);

  useEffect(() => {
    if (!currentUser) {
      setWalkinStatuses({});
      return;
    }
    try {
      const raw = localStorage.getItem(walkinStatusStorageKey());
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') setWalkinStatuses(parsed);
      }
    } catch {
      // Start with no saved statuses; defaults apply
    }
  }, [currentUser]);

  useEffect(() => {
    if (!currentUser) return;
    try {
      localStorage.setItem(walkinStatusStorageKey(), JSON.stringify(walkinStatuses));
    } catch {
      // Ignore storage errors in sandboxed iframes
    }
  }, [walkinStatuses, currentUser]);

  // "Walk-ins this week" — derived from the merged drive list (curated +
  // live), today through the next 6 days. The dashboard stat card reads
  // this, never a hand-updated number.
  const walkinsThisWeek = useMemo(() => {
    return sortedWalkins.filter((w) => {
      const daysTo = -getDaysSince(w.date);
      return daysTo >= 0 && daysTo < 7;
    }).length;
  }, [sortedWalkins]);

  // Walk-ins view filters: city (Chennai / Bengaluru / All) and date
  // (Today / This Week / All). Counts on the pills are derived from the
  // merged list, so they always match what the list can show.
  const walkinCityCounts = useMemo(() => {
    const counts = { ALL: sortedWalkins.length, Chennai: 0, Bengaluru: 0 };
    sortedWalkins.forEach((w) => {
      const city = w.city.trim().toLowerCase();
      if (city.includes('chennai')) counts.Chennai += 1;
      if (city.includes('bengaluru')) counts.Bengaluru += 1;
    });
    return counts;
  }, [sortedWalkins]);
  const walkinDateCounts = useMemo(() => {
    const counts = { TODAY: 0, THIS_WEEK: 0, ALL: sortedWalkins.length };
    sortedWalkins.forEach((w) => {
      const daysTo = -getDaysSince(w.date);
      if (daysTo === 0) counts.TODAY += 1;
      if (daysTo >= 0 && daysTo < 7) counts.THIS_WEEK += 1;
    });
    return counts;
  }, [sortedWalkins]);
  const filteredWalkins = useMemo(() => {
    return sortedWalkins.filter((w) => {
      if (walkinCityFilter !== 'ALL') {
        const city = w.city.trim().toLowerCase();
        if (!city.includes(walkinCityFilter.toLowerCase())) return false;
      }
      const daysTo = -getDaysSince(w.date);
      if (walkinDateFilter === 'TODAY' && daysTo !== 0) return false;
      if (walkinDateFilter === 'THIS_WEEK' && !(daysTo >= 0 && daysTo < 7)) return false;
      return true;
    });
  }, [sortedWalkins, walkinCityFilter, walkinDateFilter]);
  const olderReferrals = useMemo(
    () =>
      filteredReferrals.filter((ref) => getDaysSince(ref.dateLastContact) >= 7),
    [filteredReferrals]
  );
  const visibleReferrals = !referralsCollapseApplies
    ? filteredReferrals
    : showAllReferrals
      ? [...recentReferrals, ...olderReferrals.slice(0, refExpandedCount)]
      : recentReferrals;
  const hiddenReferralsCount =
    filteredReferrals.length - visibleReferrals.length;

  // ==================== MUTATION HANDLERS (API + STATE) ====================
  const openAddApplicationModal = () => {
    setEditingAppId(null);
    setAppForm({
      company: '',
      role: '',
      location: 'Bengaluru',
      workType: 'Hybrid',
      platform: 'Naukri',
      status: 'Applied',
      dateApplied: getLocalDateString(0),
      salary: '',
      link: '',
      notes: '',
      prepNotes: '',
      nextStepType: '',
      nextStepDatetime: '',
      nextStepLink: '',
      nextStepDone: false,
    });
    setAppModalOpen(true);
  };

  const openEditApplicationModal = (app: JobApplication) => {
    setEditingAppId(app.id);
    setAppForm({
      company: app.company,
      role: app.role,
      location: app.location,
      workType: app.workType,
      platform: (app.platform || app.source || 'Naukri') as PlatformType,
      status: app.status,
      dateApplied: app.dateApplied,
      salary: app.salary || '',
      link: app.link || app.applicationLink || '',
      notes: app.notes || '',
      prepNotes: app.prepNotes || '',
      nextStepType: (app.nextStepType || '') as AssessmentType | '',
      nextStepDatetime: app.nextStepDatetime || '',
      nextStepLink: app.nextStepLink || '',
      nextStepDone: Boolean(app.nextStepDone),
    });
    setAppModalOpen(true);
  };

  const handleSaveApplication = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!appForm.company.trim() || !appForm.role.trim()) {
      showToast('Company and Role are required.');
      return;
    }

    const payload = {
      ...appForm,
      source: appForm.platform,
      applicationLink: appForm.link,
    };

    if (editingAppId) {
      try {
        const res = await apiFetch(`${API_BASE}/applications/${editingAppId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (res.ok) {
          const updated = await res.json();
          const next = applications.map((a) => (a.id === editingAppId ? updated : a));
          setApplications(next);
          syncCache(next, referrals, assessments);
          setAppModalOpen(false);
          showToast(`Updated ${updated.company} application.`);
          return;
        }
      } catch {
        // Fallback when running offline
      }
      const next = applications.map((a) =>
        a.id === editingAppId
          ? {
              ...a,
              ...payload,
              nextStepCompletedAt:
                payload.nextStepDone && !a.nextStepDone
                  ? Date.now()
                  : a.nextStepCompletedAt,
            }
          : a
      );
      setApplications(next);
      syncCache(next, referrals, assessments);
      setAppModalOpen(false);
      showToast(`Updated ${payload.company} application.`);
      return;
    }

    // Create new application
    try {
      const res = await apiFetch(`${API_BASE}/applications`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        const created = await res.json();
        const next = [created, ...applications];
        setApplications(next);
        syncCache(next, referrals, assessments);
        setAppModalOpen(false);
        showToast(`Added ${created.company} (${created.role}).`);
        return;
      }
    } catch {
      // Offline fallback
    }

    const newApp: JobApplication = {
      id: `app-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      ...payload,
      completedSteps:
        payload.nextStepDone && payload.nextStepType
          ? [{ type: payload.nextStepType as AssessmentType, completedAt: Date.now() }]
          : [],
      createdAt: Date.now(),
    };
    const next = [newApp, ...applications];
    setApplications(next);
    syncCache(next, referrals, assessments);
    setAppModalOpen(false);
    showToast(`Added ${newApp.company} (${newApp.role}).`);
  };

  const handleQuickStatusChange = async (
    appId: string,
    newStatus: ApplicationStatus
  ) => {
    const target = applications.find((a) => a.id === appId);
    if (!target || target.status === newStatus) return;

    try {
      const res = await apiFetch(`${API_BASE}/applications/${appId}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: newStatus }),
      });
      if (res.ok) {
        const updated = await res.json();
        const next = applications.map((a) => (a.id === appId ? updated : a));
        setApplications(next);
        syncCache(next, referrals, assessments);
        showToast(`${target.company}: ${target.status} → ${newStatus}`);
        return;
      }
    } catch {
      // Offline fallback
    }

    const next = applications.map((a) => {
      if (a.id !== appId) return a;
      const steps = [...(a.completedSteps || [])];
      if (newStatus === 'Interview' && a.status === 'Assessment') {
        steps.push({ type: 'Assessment', completedAt: Date.now() });
      } else if (newStatus === 'Offer' && a.status === 'Interview') {
        steps.push({ type: 'Interview', completedAt: Date.now() });
      }
      return { ...a, status: newStatus, completedSteps: steps };
    });
    setApplications(next);
    syncCache(next, referrals, assessments);
    showToast(`${target.company}: ${target.status} → ${newStatus}`);
  };

  const handleDeleteApplication = async (appId: string) => {
    const target = applications.find((a) => a.id === appId);
    if (!target) return;
    try {
      await apiFetch(`${API_BASE}/applications/${appId}`, { method: 'DELETE' });
    } catch {
      // Offline fallback
    }
    const next = applications.filter((a) => a.id !== appId);
    setApplications(next);
    syncCache(next, referrals, assessments);
    setAppModalOpen(false);
    showToast(`Deleted ${target.company} application.`);
  };

  // Standalone Assessment CRUD
  const openAddAssessmentModal = () => {
    setEditingAsmtId(null);
    setAsmtForm({
      title: '',
      company: '',
      role: '',
      type: 'Assessment',
      deadline: '',
      link: '',
      done: false,
      notes: '',
    });
    setAsmtModalOpen(true);
  };

  const openEditAssessmentModal = (asmt: AssessmentItem) => {
    setEditingAsmtId(asmt.id);
    setAsmtForm({
      title: asmt.title,
      company: asmt.company,
      role: asmt.role || '',
      type: asmt.type,
      deadline: asmt.deadline,
      link: asmt.link || '',
      done: asmt.done,
      notes: asmt.notes || '',
    });
    setAsmtModalOpen(true);
  };

  const handleSaveAssessment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!asmtForm.title.trim() || !asmtForm.company.trim() || !asmtForm.deadline) {
      showToast('Title, Company, and Deadline are required.');
      return;
    }

    if (editingAsmtId) {
      try {
        const res = await apiFetch(`${API_BASE}/assessments/${editingAsmtId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(asmtForm),
        });
        if (res.ok) {
          const updated = await res.json();
          const next = assessments.map((s) => (s.id === editingAsmtId ? updated : s));
          setAssessments(next);
          syncCache(applications, referrals, next);
          setAsmtModalOpen(false);
          showToast(`Updated deadline for ${updated.company}.`);
          return;
        }
      } catch {
        // Offline fallback
      }
      const next = assessments.map((s) =>
        s.id === editingAsmtId
          ? {
              ...s,
              ...asmtForm,
              completedAt: asmtForm.done ? Date.now() : null,
            }
          : s
      );
      setAssessments(next);
      syncCache(applications, referrals, next);
      setAsmtModalOpen(false);
      showToast(`Updated deadline for ${asmtForm.company}.`);
      return;
    }

    try {
      const res = await apiFetch(`${API_BASE}/assessments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(asmtForm),
      });
      if (res.ok) {
        const created = await res.json();
        const next = [created, ...assessments];
        setAssessments(next);
        syncCache(applications, referrals, next);
        setAsmtModalOpen(false);
        showToast(`Added ${created.title} (${created.company}).`);
        return;
      }
    } catch {
      // Offline fallback
    }

    const newAsmt: AssessmentItem = {
      id: `asmt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      ...asmtForm,
      completedAt: asmtForm.done ? Date.now() : null,
      createdAt: Date.now(),
    };
    const next = [newAsmt, ...assessments];
    setAssessments(next);
    syncCache(applications, referrals, next);
    setAsmtModalOpen(false);
    showToast(`Added ${newAsmt.title} (${newAsmt.company}).`);
  };

  const handleToggleUnifiedDeadlineDone = async (
    sourceKind: 'standalone' | 'application',
    sourceId: string
  ) => {
    if (sourceKind === 'standalone') {
      const target = assessments.find((s) => s.id === sourceId);
      if (!target) return;
      const nextDone = !target.done;
      try {
        const res = await apiFetch(`${API_BASE}/assessments/${sourceId}/done`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ done: nextDone }),
        });
        if (res.ok) {
          const updated = await res.json();
          const next = assessments.map((s) => (s.id === sourceId ? updated : s));
          setAssessments(next);
          syncCache(applications, referrals, next);
          showToast(
            nextDone
              ? `Marked ${target.title} (${target.company}) Done.`
              : `Reopened ${target.title}.`
          );
          return;
        }
      } catch {
        // Offline fallback
      }
      const next = assessments.map((s) =>
        s.id === sourceId
          ? { ...s, done: nextDone, completedAt: nextDone ? Date.now() : null }
          : s
      );
      setAssessments(next);
      syncCache(applications, referrals, next);
      showToast(
        nextDone
          ? `Marked ${target.title} (${target.company}) Done.`
          : `Reopened ${target.title}.`
      );
    } else {
      const target = applications.find((a) => a.id === sourceId);
      if (!target) return;
      const nextDone = !target.nextStepDone;
      const payload = {
        ...target,
        nextStepDone: nextDone,
        nextStepCompletedAt: nextDone ? Date.now() : null,
      };
      try {
        const res = await apiFetch(`${API_BASE}/applications/${sourceId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (res.ok) {
          const updated = await res.json();
          const next = applications.map((a) => (a.id === sourceId ? updated : a));
          setApplications(next);
          syncCache(next, referrals, assessments);
          showToast(
            nextDone
              ? `Marked ${target.company} ${target.nextStepType} Done.`
              : `Reopened ${target.company} ${target.nextStepType}.`
          );
          return;
        }
      } catch {
        // Offline fallback
      }
      const next = applications.map((a) => (a.id === sourceId ? payload : a));
      setApplications(next);
      syncCache(next, referrals, assessments);
      showToast(
        nextDone
          ? `Marked ${target.company} ${target.nextStepType} Done.`
          : `Reopened ${target.company} ${target.nextStepType}.`
      );
    }
  };

  const handleDeleteAssessment = async (asmtId: string) => {
    try {
      await apiFetch(`${API_BASE}/assessments/${asmtId}`, { method: 'DELETE' });
    } catch {
      // Offline fallback
    }
    const next = assessments.filter((s) => s.id !== asmtId);
    setAssessments(next);
    syncCache(applications, referrals, next);
    setAsmtModalOpen(false);
    showToast('Deleted assessment item.');
  };

  // Referral Contacts CRUD
  const openAddReferralModal = () => {
    setEditingRefId(null);
    setRefForm({
      name: '',
      company: '',
      role: '',
      stage: 'Invited',
      dateLastContact: getLocalDateString(0),
      contactLink: '',
      notes: '',
    });
    setReferralModalOpen(true);
  };

  const openEditReferralModal = (ref: ReferralContact) => {
    setEditingRefId(ref.id);
    setRefForm({
      name: ref.name,
      company: ref.company,
      role: ref.role,
      stage: (ref.stage || ref.status || 'Invited') as ReferralStage,
      dateLastContact: ref.dateLastContact,
      contactLink: ref.contactLink || '',
      notes: ref.notes || '',
    });
    setReferralModalOpen(true);
  };

  const handleSaveReferral = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refForm.name.trim() || !refForm.company.trim() || !refForm.role.trim()) {
      showToast('Name, Company, and Role are required.');
      return;
    }

    const payload = {
      ...refForm,
      status: refForm.stage,
    };

    if (editingRefId) {
      try {
        const res = await apiFetch(`${API_BASE}/referrals/${editingRefId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (res.ok) {
          const updated = await res.json();
          const next = referrals.map((r) => (r.id === editingRefId ? updated : r));
          setReferrals(next);
          syncCache(applications, next, assessments);
          setReferralModalOpen(false);
          showToast(`Updated referral contact ${updated.name}.`);
          return;
        }
      } catch {
        // Offline fallback
      }
      const next = referrals.map((r) =>
        r.id === editingRefId ? { ...r, ...payload } : r
      );
      setReferrals(next);
      syncCache(applications, next, assessments);
      setReferralModalOpen(false);
      showToast(`Updated referral contact ${payload.name}.`);
      return;
    }

    try {
      const res = await apiFetch(`${API_BASE}/referrals`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        const created = await res.json();
        const next = [created, ...referrals];
        setReferrals(next);
        syncCache(applications, next, assessments);
        setReferralModalOpen(false);
        setActiveTab('referrals');
        showToast(`Added referral contact ${created.name}.`);
        return;
      }
    } catch {
      // Offline fallback
    }

    const newRef: ReferralContact = {
      id: `ref-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      ...payload,
      createdAt: Date.now(),
    };
    const next = [newRef, ...referrals];
    setReferrals(next);
    syncCache(applications, next, assessments);
    setReferralModalOpen(false);
    setActiveTab('referrals');
    showToast(`Added referral contact ${newRef.name}.`);
  };

  const handleQuickReferralStage = async (
    refId: string,
    newStage: ReferralStage,
    touchDate = false
  ) => {
    const target = referrals.find((r) => r.id === refId);
    if (!target) return;
    const dateLastContact = touchDate
      ? getLocalDateString(0)
      : target.dateLastContact;

    try {
      const res = await apiFetch(`${API_BASE}/referrals/${refId}/stage`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ stage: newStage, status: newStage, dateLastContact }),
      });
      if (res.ok) {
        const updated = await res.json();
        const next = referrals.map((r) => (r.id === refId ? updated : r));
        setReferrals(next);
        syncCache(applications, next, assessments);
        showToast(`${target.name}: ${newStage}`);
        return;
      }
    } catch {
      // Offline fallback
    }

    const next = referrals.map((r) =>
      r.id === refId
        ? { ...r, stage: newStage, status: newStage, dateLastContact }
        : r
    );
    setReferrals(next);
    syncCache(applications, next, assessments);
    showToast(`${target.name}: ${newStage}`);
  };

  const handleDeleteReferral = async (refId: string) => {
    try {
      await apiFetch(`${API_BASE}/referrals/${refId}`, { method: 'DELETE' });
    } catch {
      // Offline fallback
    }
    const next = referrals.filter((r) => r.id !== refId);
    setReferrals(next);
    syncCache(applications, next, assessments);
    setReferralModalOpen(false);
    showToast('Deleted referral contact.');
  };

  // ==================== BULK IMPORT & EXPORT ====================
  const handleBulkImportJson = async () => {
    const raw = importJsonText.trim();
    if (!raw) {
      showToast('Paste your JSON export or choose a .json file first.');
      return;
    }

    let parsed: any;
    try {
      parsed = JSON.parse(raw);
    } catch {
      showToast('Invalid JSON syntax. Please check your JSON and try again.');
      return;
    }

    // Try server-side bulk import endpoint first
    try {
      const res = await apiFetch(`${API_BASE}/import`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed),
      });
      if (res.ok) {
        const data = await res.json();
        setApplications(data.applications || []);
        setReferrals(data.referrals || []);
        setAssessments(data.assessments || []);
        syncCache(
          data.applications || [],
          data.referrals || [],
          data.assessments || []
        );
        setLastImportReport(data.report);
        showToast(data.report.message);
        return;
      }
    } catch {
      // Fallback to identical client-side merge when backend isn't running in static preview
    }

    const incomingApps: any[] = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.applications)
      ? parsed.applications
      : [];
    const incomingRefs: any[] = Array.isArray(parsed?.referrals)
      ? parsed.referrals
      : [];
    const incomingAsmts: any[] = Array.isArray(parsed?.assessments)
      ? parsed.assessments
      : [];

    if (
      !Array.isArray(parsed) &&
      !Array.isArray(parsed?.applications) &&
      !Array.isArray(parsed?.referrals) &&
      !Array.isArray(parsed?.assessments)
    ) {
      showToast(
        'Expected a JSON array of applications or an object with { applications, referrals, assessments }.'
      );
      return;
    }

    const existingAppKeys = new Set(applications.map(getAppDupKey));
    let applicationsAdded = 0;
    let applicationsSkippedDuplicates = 0;
    const newApps: JobApplication[] = [];

    incomingApps.forEach((item, idx) => {
      if (!item || typeof item !== 'object') return;
      const platform = (item.platform || item.source || 'Other') as PlatformType;
      const dateApplied = String(
        item.dateApplied || item.date || getLocalDateString(0)
      ).trim();
      const link = String(item.link || item.applicationLink || '').trim();
      const norm: JobApplication = {
        id: String(item.id || `app-${Date.now()}-${idx}`),
        company: String(item.company || 'Unnamed Company').trim(),
        role: String(item.role || 'Full-Stack Developer').trim(),
        location: String(item.location || 'Bengaluru').trim(),
        workType: (item.workType || 'On-site') as WorkType,
        platform,
        source: platform,
        dateApplied,
        status: (item.status || 'Applied') as ApplicationStatus,
        link,
        applicationLink: link,
        salary: String(item.salary || '').trim(),
        notes: String(item.notes || '').trim(),
        prepNotes: String(item.prepNotes || '').trim(),
        nextStepType: (item.nextStepType || '') as AssessmentType | '',
        nextStepDatetime: String(item.nextStepDatetime || '').trim(),
        nextStepLink: String(item.nextStepLink || '').trim(),
        nextStepDone: Boolean(item.nextStepDone),
        completedSteps: Array.isArray(item.completedSteps) ? item.completedSteps : [],
        createdAt: Number(item.createdAt) || Date.now(),
      };
      const key = getAppDupKey(norm);
      if (existingAppKeys.has(key)) {
        applicationsSkippedDuplicates += 1;
      } else {
        existingAppKeys.add(key);
        newApps.push(norm);
        applicationsAdded += 1;
      }
    });

    const existingRefKeys = new Set(referrals.map(getRefDupKey));
    let referralsAdded = 0;
    let referralsSkippedDuplicates = 0;
    const newRefs: ReferralContact[] = [];

    incomingRefs.forEach((item, idx) => {
      if (!item || typeof item !== 'object') return;
      const stage = (item.stage || item.status || 'Invited') as ReferralStage;
      const norm: ReferralContact = {
        id: String(item.id || `ref-${Date.now()}-${idx}`),
        name: String(item.name || 'Unnamed Contact').trim(),
        company: String(item.company || 'Unnamed Company').trim(),
        role: String(item.role || 'Full-Stack Developer').trim(),
        stage,
        status: stage,
        dateLastContact: String(
          item.dateLastContact || item.date || getLocalDateString(0)
        ).trim(),
        contactLink: String(item.contactLink || item.link || '').trim(),
        notes: String(item.notes || '').trim(),
        createdAt: Number(item.createdAt) || Date.now(),
      };
      const key = getRefDupKey(norm);
      if (existingRefKeys.has(key)) {
        referralsSkippedDuplicates += 1;
      } else {
        existingRefKeys.add(key);
        newRefs.push(norm);
        referralsAdded += 1;
      }
    });

    const existingAsmtKeys = new Set(assessments.map(getAsmtDupKey));
    let assessmentsAdded = 0;
    let assessmentsSkippedDuplicates = 0;
    const newAsmts: AssessmentItem[] = [];

    incomingAsmts.forEach((item, idx) => {
      if (!item || typeof item !== 'object') return;
      const norm: AssessmentItem = {
        id: String(item.id || `asmt-${Date.now()}-${idx}`),
        title: String(item.title || 'Assessment').trim(),
        company: String(item.company || 'Unnamed Company').trim(),
        role: String(item.role || '').trim(),
        deadline: String(item.deadline || '').trim(),
        type: (item.type || 'Assessment') as AssessmentType,
        link: String(item.link || '').trim(),
        done: Boolean(item.done),
        completedAt: item.completedAt || null,
        notes: String(item.notes || '').trim(),
        createdAt: Number(item.createdAt) || Date.now(),
      };
      const key = getAsmtDupKey(norm);
      if (existingAsmtKeys.has(key)) {
        assessmentsSkippedDuplicates += 1;
      } else {
        existingAsmtKeys.add(key);
        newAsmts.push(norm);
        assessmentsAdded += 1;
      }
    });

    const mergedApps = [...newApps, ...applications];
    const mergedRefs = [...newRefs, ...referrals];
    const mergedAsmts = [...newAsmts, ...assessments];

    setApplications(mergedApps);
    setReferrals(mergedRefs);
    setAssessments(mergedAsmts);
    syncCache(mergedApps, mergedRefs, mergedAsmts);

    const report: ImportReport = {
      applicationsAdded,
      applicationsSkippedDuplicates,
      referralsAdded,
      referralsSkippedDuplicates,
      assessmentsAdded,
      assessmentsSkippedDuplicates,
      message: `Import complete: ${applicationsAdded} application(s) added (${applicationsSkippedDuplicates} duplicate(s) skipped), ${referralsAdded} referral(s) added, ${assessmentsAdded} assessment(s) added.`,
    };
    setLastImportReport(report);
    showToast(report.message);
  };

  const handleExportJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      candidate: currentUser ? currentUser.name : '',
      applications,
      referrals,
      assessments,
    };
    const jsonStr = JSON.stringify(payload, null, 2);
    try {
      const blob = new Blob([jsonStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `jobradar-export-${getLocalDateString(0)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast('Exported JSON backup.');
    } catch {
      setImportMode('export');
      setImportJsonText(jsonStr);
      setImportModalOpen(true);
    }
  };

  const resetAllFilters = () => {
    setSearchQuery('');
    setFilterStatus('ALL');
    setFilterPlatform('ALL');
    setFilterWorkType('ALL');
    setFilterDateFrom('');
    setFilterDateTo('');
    setSortOrder('newest');
  };

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    filterStatus !== 'ALL' ||
    filterPlatform !== 'ALL' ||
    filterWorkType !== 'ALL' ||
    filterDateFrom !== '' ||
    filterDateTo !== '';

  const referralNudgeCount = useMemo(
    () => referrals.filter(isReferralNudgeDue).length,
    [referrals, isReferralNudgeDue]
  );

  // ---- Design-reference panels: 7-day bar chart + "Needs you" ----
  // Every count derives from the record arrays (never typed by hand).
  const weeklyBars = useMemo(() => {
    const days: { date: string; label: string; count: number; isToday: boolean }[] = [];
    for (let d = 6; d >= 0; d--) {
      const dateStr = getLocalDateString(d);
      const count = applications.filter(
        (a) => String(a.dateApplied).slice(0, 10) === dateStr
      ).length;
      const dt = new Date();
      dt.setDate(dt.getDate() - d);
      days.push({
        date: dateStr,
        label: d === 0 ? 'Today' : dt.toLocaleDateString('en-IN', { weekday: 'short' }),
        count,
        isToday: d === 0,
      });
    }
    return days;
  }, [applications]);
  const weeklyBarsMax = Math.max(...weeklyBars.map((b) => b.count), 1);

  // Deep-link helpers for the clickable stat cards and the "Needs you" rows.
  const scrollToApplicationsList = useCallback(() => {
    document.getElementById('applications-list')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);
  const scrollToDeadlines = useCallback(() => {
    const el =
      document.getElementById('deadlines-panel') ||
      document.getElementById('deadlines-panel-mobile');
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);
  const goToApplicationsFilter = useCallback((status: string) => {
    setFilterStatus(status);
    setActiveTab('applications');
    setTimeout(scrollToApplicationsList, 60);
  }, [scrollToApplicationsList]);
  // Stat-card deep-link for In-Assessment / Interviews: the cards count
  // deadline items, so the click opens the Assessments & Deadlines panel
  // filtered to that type (with "Show all" on, so filtered items never
  // hide behind today-only) instead of the applications list.
  const goToDeadlinesFilter = useCallback((type: 'Assessment' | 'Interview') => {
    setDeadlineTypeFilter(type);
    setShowAllDeadlines(true);
    setShowWalkins(false);
    setActiveTab('applications');
    setTimeout(scrollToDeadlines, 60);
  }, [scrollToDeadlines]);
  const goToReferralsNudge = useCallback(() => {
    setReferralStageFilter('NUDGE');
    setActiveTab('referrals');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const needsYou = useMemo(() => {
    const rows: { key: string; count: number; text: string; warn: boolean; onClick: () => void }[] = [
      {
        key: 'overdue',
        count: combinedDeadlines.overdueCount,
        text: combinedDeadlines.overdueCount === 1 ? 'assessment is past its deadline' : 'assessments are past their deadline',
        warn: true,
        onClick: scrollToDeadlines,
      },
      {
        key: 'nudge',
        count: referralNudgeCount,
        text: referralNudgeCount === 1 ? 'referral needs a nudge' : 'referrals need a nudge',
        warn: false,
        onClick: goToReferralsNudge,
      },
      {
        key: 'stuck',
        count: followUpRadarApps.length,
        text: followUpRadarApps.length === 1 ? 'open application is 7+ days old' : 'open applications are 7+ days old',
        warn: true,
        onClick: () => goToApplicationsFilter('FOLLOWUP'),
      },
    ];
    return rows;
  }, [combinedDeadlines.overdueCount, referralNudgeCount, followUpRadarApps.length, scrollToDeadlines, goToReferralsNudge, goToApplicationsFilter]);

  const needsYouTotal = needsYou.reduce((sum, r) => sum + r.count, 0);

  // Hash routing (reference): #applications / #referrals / #schema / #walkins.
  // On load the hash picks the initial tab; afterwards the hash follows the
  // current tab so a refresh or a shared link lands on the same screen.
  // The hashchange listener covers same-document hash changes (pasted link,
  // back/forward) without a reload.
  useEffect(() => {
    const readHash = () => {
      const hash = (window.location.hash || '').replace('#', '');
      if (hash === 'applications' || hash === 'referrals' || hash === 'schema') {
        setActiveTab(hash);
      } else if (hash === 'walkins') {
        setShowWalkins(true);
      }
    };
    readHash();
    window.addEventListener('hashchange', readHash);
    return () => window.removeEventListener('hashchange', readHash);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    try {
      history.replaceState(null, '', showWalkins ? '#walkins' : `#${activeTab}`);
    } catch {
      // History unavailable (embedded webview) — the tab state still works.
    }
  }, [activeTab, showWalkins]);

  // Arrow-key tab navigation (reference): Left/Right cycles the three tabs.
  const TAB_ORDER: Array<'applications' | 'referrals' | 'schema'> = ['applications', 'referrals', 'schema'];
  const onTabKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const buttons = Array.from(
      e.currentTarget.querySelectorAll<HTMLButtonElement>('[data-tab]')
    ).filter((b) => TAB_ORDER.includes(b.getAttribute('data-tab') as 'applications' | 'referrals' | 'schema'));
    if (buttons.length === 0) return;
    const currentIdx = buttons.findIndex((b) => b.getAttribute('data-tab') === activeTab);
    const nextIdx = e.key === 'ArrowRight'
      ? (currentIdx + 1) % buttons.length
      : (currentIdx - 1 + buttons.length) % buttons.length;
    const nextTab = buttons[nextIdx].getAttribute('data-tab') as 'applications' | 'referrals' | 'schema';
    setActiveTab(nextTab);
    buttons[nextIdx].focus();
  };

  // The Walk-ins view is an overlay, not one of the three tabs: while it is
  // open the underlying tab must NOT also carry the selected marker (a fresh
  // #walkins load used to mark both Applications and Walk-ins selected).
  const selectedTab = showWalkins ? 'walkins' : activeTab;

  // ==================== RENDER ====================
  // ==================== AUTH: SIGN UP / SIGN IN ====================
  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthBusy(true);
    try {
      const endpoint =
        authMode === 'signup' ? '/auth/signup' : '/auth/signin';
      const body =
        authMode === 'signup'
          ? {
              name: authName,
              email: authEmail,
              headline: authHeadline,
              password: authPassword,
            }
          : { email: authEmail, password: authPassword };
      // Sign-in/sign-up also times out (20s) instead of hanging forever on
      // a cold server — the error below tells the user to retry.
      const authCtrl = new AbortController();
      const authTimer = setTimeout(() => authCtrl.abort(), 20000);
      let res: Response;
      try {
        res = await fetch(`${API_BASE}${endpoint}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal: authCtrl.signal,
        });
      } finally {
        clearTimeout(authTimer);
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setAuthError(data.error || 'Something went wrong. Try again.');
        return;
      }
      localStorage.setItem('jobradar_token', data.token);
      localStorage.setItem('jobradar_user_id', data.user.id);
      setCurrentUser(data.user);
      if (data.claimedLegacy) {
        showToast('Welcome — the existing tracker data is now on this account.');
      }
    } catch {
      setAuthError('Could not reach the server. Try again.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = () => {
    localStorage.removeItem('jobradar_token');
    localStorage.removeItem('jobradar_user_id');
    setCurrentUser(null);
    setApplications([]);
    setReferrals([]);
    setAssessments([]);
    setApiConnected(false);
  };

  if (!authChecked) {
    return (
      <div className="min-h-screen bg-stone-50 flex items-center justify-center">
        <p className="text-sm text-stone-500">Loading JobRadar…</p>
      </div>
    );
  }

  if (!currentUser) {
    return (
      <div className="min-h-screen bg-stone-50 text-stone-900 flex items-center justify-center px-4">
        <div className="w-full max-w-md bg-white border border-stone-200 rounded-xl shadow-sm p-6 sm:p-8">
          <div className="text-[11px] font-mono uppercase tracking-[0.2em] text-stone-500">
            JobRadar — Job Hunt Command Center
          </div>
          <h1 className="font-display text-3xl font-semibold tracking-tight mt-1">
            {authMode === 'signup' ? 'Create your account' : 'Welcome back'}
          </h1>
          <p className="text-sm text-stone-600 mt-2">
            {authMode === 'signup'
              ? 'Your applications, referrals and deadlines stay private to your account.'
              : 'Sign in to see your own tracker.'}
          </p>
          <form onSubmit={handleAuthSubmit} className="mt-6 space-y-4">
            {authMode === 'signup' && (
              <>
                <div>
                  <label className="block text-xs font-semibold text-stone-600 mb-1">
                    Name
                  </label>
                  <input
                    type="text"
                    value={authName}
                    onChange={(e) => setAuthName(e.target.value)}
                    placeholder="Your full name"
                    className="w-full px-3 py-2 rounded-lg bg-stone-50 border border-stone-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-800/30"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-600 mb-1">
                    Headline (optional)
                  </label>
                  <input
                    type="text"
                    value={authHeadline}
                    onChange={(e) => setAuthHeadline(e.target.value)}
                    placeholder="e.g. Full-Stack Developer, B.Tech CSE — Class of 2026"
                    className="w-full px-3 py-2 rounded-lg bg-stone-50 border border-stone-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-800/30"
                  />
                </div>
              </>
            )}
            <div>
              <label className="block text-xs font-semibold text-stone-600 mb-1">
                Email
              </label>
              <input
                type="email"
                value={authEmail}
                onChange={(e) => setAuthEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full px-3 py-2 rounded-lg bg-stone-50 border border-stone-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-800/30"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-600 mb-1">
                Password
              </label>
              <input
                type="password"
                value={authPassword}
                onChange={(e) => setAuthPassword(e.target.value)}
                placeholder="At least 8 characters"
                className="w-full px-3 py-2 rounded-lg bg-stone-50 border border-stone-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-800/30"
              />
            </div>
            {authError && (
              <p className="text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                {authError}
              </p>
            )}
            <button
              type="submit"
              disabled={authBusy}
              className="w-full px-4 py-2.5 rounded-lg text-sm font-bold bg-emerald-800 text-white disabled:opacity-60"
            >
              {authBusy
                ? 'Please wait…'
                : authMode === 'signup'
                  ? 'Sign up'
                  : 'Sign in'}
            </button>
          </form>
          {authMode === 'signup' && (
            <p className="text-xs text-stone-500 mt-4">
              The first account created here takes over the existing tracker
              data; every later account starts empty.
            </p>
          )}
          <p className="text-sm text-stone-600 mt-4 text-center">
            {authMode === 'signup' ? (
              <>
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('signin');
                    setAuthError(null);
                  }}
                  className="font-semibold text-emerald-800 underline"
                >
                  Sign in
                </button>
              </>
            ) : (
              <>
                New here?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('signup');
                    setAuthError(null);
                  }}
                  className="font-semibold text-emerald-800 underline"
                >
                  Create an account
                </button>
              </>
            )}
          </p>
        </div>
      </div>
    );
  }

  // ---------- Mobile-only presentation helpers ----------
  // Status chip colors for the phone layout (desktop keeps its own styling).
  const STATUS_CHIP: Record<ApplicationStatus, string> = {
    Applied: 'bg-sky-100 text-sky-700 border-sky-200',
    Assessment: 'bg-amber-100 text-amber-700 border-amber-200',
    Interview: 'bg-violet-100 text-violet-700 border-violet-200',
    Offer: 'bg-emerald-100 text-emerald-700 border-emerald-200',
    Rejected: 'bg-rose-100 text-rose-700 border-rose-200',
    Withdrawn: 'bg-slate-100 text-slate-600 border-slate-200',
  };
  const METHOD_CHIP: Record<string, string> = {
    GET: 'bg-emerald-100 text-emerald-700',
    POST: 'bg-sky-100 text-sky-700',
    PUT: 'bg-amber-100 text-amber-700',
    PATCH: 'bg-violet-100 text-violet-700',
    DELETE: 'bg-rose-100 text-rose-700',
  };
  // API reference rows for the mobile API tab (same endpoints as the desktop table).
  const MOBILE_API_ROWS: Array<{ method: string; endpoint: string; desc: string }> = [
    { method: 'GET', endpoint: '/api/applications', desc: 'List applications (search, status, platform, workType, date, sort)' },
    { method: 'POST', endpoint: '/api/applications', desc: 'Create a new job application' },
    { method: 'PUT', endpoint: '/api/applications/:id', desc: 'Update application details, prep notes, next-step deadline' },
    { method: 'PATCH', endpoint: '/api/applications/:id/status', desc: 'One-click pipeline status update' },
    { method: 'DELETE', endpoint: '/api/applications/:id', desc: 'Delete an application' },
    { method: 'GET', endpoint: '/api/referrals', desc: 'List all referral contacts' },
    { method: 'POST', endpoint: '/api/referrals', desc: 'Create a new referral contact' },
    { method: 'PUT', endpoint: '/api/referrals/:id', desc: 'Update a referral contact' },
    { method: 'PATCH', endpoint: '/api/referrals/:id/stage', desc: 'Advance referral stage or log a follow-up nudge' },
    { method: 'DELETE', endpoint: '/api/referrals/:id', desc: 'Delete a referral contact' },
    { method: 'GET', endpoint: '/api/assessments', desc: 'List assessments, take-homes, interview deadlines' },
    { method: 'POST', endpoint: '/api/assessments', desc: 'Create a timed assessment or interview deadline' },
    { method: 'PUT', endpoint: '/api/assessments/:id', desc: 'Update assessment details or deadline' },
    { method: 'PATCH', endpoint: '/api/assessments/:id/done', desc: 'Toggle assessment Done / Reopen' },
    { method: 'DELETE', endpoint: '/api/assessments/:id', desc: 'Delete an assessment' },
    { method: 'GET', endpoint: '/api/stats/summary', desc: 'KPI counts, response rate, This Week summary' },
    { method: 'POST', endpoint: '/api/import', desc: 'Bulk merge with duplicate detection' },
    { method: 'GET', endpoint: '/api/export', desc: 'Export full database as JSON' },
  ];

  // ---- Design-reference panels (shared by the desktop + mobile trees) ----
  // "Last seven days" bar chart — applications per day, derived from the
  // records; today is the solid teal bar. "Needs you" — the three things
  // that need clearing, each deep-linking into the filtered view.
  const renderWeeklyBarsPanel = () => (
    <section
      aria-label="Last seven days"
      className="bg-white border border-stone-200 rounded-2xl p-5 shadow-sm"
    >
      <div className="flex items-baseline justify-between gap-2 mb-3">
        <h2 className="font-display text-base font-semibold text-stone-900">Last seven days</h2>
        <span className="text-xs text-stone-500">{stats.appliedThisWeek} applications</span>
      </div>
      <div className="flex items-stretch gap-1.5">
        {weeklyBars.map((b) => (
          <div key={b.date} className="flex-1 flex flex-col items-center gap-1">
            <span className={`text-xs font-mono ${b.isToday ? 'text-emerald-700 font-bold' : 'text-stone-500'}`}>{b.count}</span>
            <div className="h-20 w-full flex items-end justify-center">
              <div
                className={`w-full max-w-[30px] rounded-t-md ${b.isToday ? 'bg-emerald-600' : 'bg-emerald-600/40'}`}
                style={{ height: `${Math.max(4, Math.round((b.count / weeklyBarsMax) * 100))}%` }}
              />
            </div>
            <span className={`text-[11px] uppercase tracking-wide ${b.isToday ? 'text-emerald-700 font-bold' : 'text-stone-500'}`}>{b.label}</span>
          </div>
        ))}
      </div>
    </section>
  );

  const renderNeedsYouPanel = () => (
    <section
      aria-label="Needs you"
      className="bg-white border border-stone-200 rounded-2xl p-5 shadow-sm"
    >
      <div className="flex items-baseline justify-between gap-2 mb-1">
        <h2 className="font-display text-base font-semibold text-stone-900">Needs you</h2>
        <span className="text-xs text-stone-500">
          {needsYouTotal === 0 ? 'All clear' : `${needsYouTotal} ${needsYouTotal === 1 ? 'thing' : 'things'} to clear`}
        </span>
      </div>
      {needsYouTotal === 0 ? (
        <p className="text-sm text-stone-500 py-2">All clear — nothing needs you right now.</p>
      ) : (
        <div className="divide-y divide-stone-200">
          {needsYou.map((n) => (
            <button
              key={n.key}
              type="button"
              onClick={n.onClick}
              className="w-full flex items-center gap-3 py-2.5 text-left group"
            >
              <span className={`font-display text-lg font-semibold tabular-nums ${n.warn ? 'text-rose-700' : 'text-emerald-700'}`}>{n.count}</span>
              <span className="flex-1 text-sm text-stone-700 group-hover:underline underline-offset-2">{n.text}</span>
              <ChevronRight className="w-4 h-4 text-stone-400 group-hover:text-emerald-700 shrink-0" />
            </button>
          ))}
        </div>
      )}
    </section>
  );

  return (
    <div className="min-h-screen bg-stone-50 text-stone-900 pb-16">
      {/* Data-load failure banner: when the live fetch fails (server down or
          timed out), the page still renders from cache / empty state — and
          this retry entry sits at the top instead of failing silently. */}
      {dataLoadError && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-amber-50 border-b border-amber-200 text-amber-900 text-sm">
          <span className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            Couldn&apos;t reach the server — showing saved data. Tap Retry to reload.
          </span>
          <button
            type="button"
            onClick={retryLoad}
            className="px-3 py-1.5 rounded-lg text-xs font-bold bg-amber-600 text-white min-h-[36px]"
          >
            Retry
          </button>
        </div>
      )}
      {/* ==================== DESKTOP — UNCHANGED, md AND UP ONLY ==================== */}
      <div className="hidden md:block">
      <div className="max-w-[1340px] mx-auto px-4 sm:px-6 pt-6 pb-8">
        {/* Top Command Header */}
        <header className="flex flex-wrap items-start justify-between gap-4 p-5 sm:p-6 rounded-xl bg-white border border-stone-200 shadow-sm mb-5">
          <div className="space-y-2">
            <div className="flex items-center gap-3 flex-wrap">
              <div className="w-10 h-10 rounded-lg bg-emerald-800 flex items-center justify-center">
                <JobRadarMark className="w-5 h-5 text-white" />
              </div>
              <div>
                <div className="text-[11px] font-mono uppercase tracking-[0.2em] text-stone-500">
                  JobRadar — Job Hunt Command Center
                </div>
                <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-stone-900 leading-tight">
                  {currentUser.name}
                </h1>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                  apiConnected
                    ? 'bg-emerald-500/10 text-emerald-700 border-emerald-500/30'
                    : 'bg-emerald-800/10 text-emerald-700 border-emerald-800/30'
                }`}
              >
                <Server className="w-3 h-3" />
                {apiConnected ? 'REST API Connected' : 'Ready for Seed / Import'}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-sm text-stone-600">
              <span>{currentUser.headline || 'Job Hunt'}</span>
              <span className="text-stone-400">·</span>
              <span className="text-stone-500 break-all">{currentUser.email}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={openAddApplicationModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-semibold bg-emerald-800 hover:bg-emerald-800 text-white shadow-md shadow-stone-300/25 transition"
            >
              <Plus className="w-4 h-4" />
              Add Application
            </button>
            <button
              type="button"
              onClick={openAddAssessmentModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-semibold bg-stone-200 hover:bg-stone-300 text-sky-700 border border-sky-600/30 transition"
            >
              <Clock className="w-4 h-4" />
              Add Deadline
            </button>
            <button
              type="button"
              onClick={openAddReferralModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-semibold bg-stone-200 hover:bg-stone-300 text-stone-800 border border-stone-300 transition"
            >
              <Users className="w-4 h-4" />
              Add Referral
            </button>
            <button
              type="button"
              onClick={() => {
                setImportMode('import');
                setImportJsonText('');
                setImportModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-semibold bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-700 border border-emerald-500/40 transition"
            >
              <Upload className="w-4 h-4" />
              Import JSON
            </button>
            <button
              type="button"
              onClick={handleExportJson}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-semibold bg-stone-200 hover:bg-stone-300 text-stone-800 border border-stone-300 transition"
            >
              <Download className="w-4 h-4" />
              Export JSON
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-semibold bg-white hover:bg-stone-100 text-stone-700 border border-stone-300 transition"
            >
              <LogOut className="w-4 h-4" />
              Sign out
            </button>
          </div>
        </header>

        {/* Primary Navigation Tabs — sticky blurred topbar (reference);
            role="tablist" + aria-selected + arrow-key cycling. */}
        <nav
          className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-3 border-b border-stone-200 pb-3 pt-2 mb-5 bg-stone-50/85 backdrop-blur-md"
          onKeyDown={onTabKeyDown}
        >
          <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Screens">
            <button
              type="button"
              role="tab"
              data-tab="applications"
              aria-selected={selectedTab === 'applications'}
              onClick={() => setActiveTab('applications')}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold border transition ${
                selectedTab === 'applications'
                  ? 'bg-emerald-800/25 text-emerald-900 border-emerald-800 shadow-md shadow-stone-300/15'
                  : 'bg-white text-stone-600 border-stone-200 hover:bg-stone-200'
              }`}
            >
              <Briefcase className="w-4 h-4" />
              Applications &amp; Deadlines
              <span className="px-2 py-0.5 rounded-full text-xs font-mono bg-stone-200 text-stone-800">
                {applications.length}
              </span>
            </button>

            <button
              type="button"
              role="tab"
              data-tab="referrals"
              aria-selected={selectedTab === 'referrals'}
              onClick={() => setActiveTab('referrals')}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold border transition ${
                selectedTab === 'referrals'
                  ? 'bg-emerald-800/25 text-emerald-900 border-emerald-800 shadow-md shadow-stone-300/15'
                  : 'bg-white text-stone-600 border-stone-200 hover:bg-stone-200'
              }`}
            >
              <Users className="w-4 h-4" />
              Referral Tracker
              <span className="px-2 py-0.5 rounded-full text-xs font-mono bg-stone-200 text-stone-800">
                {referrals.length}
              </span>
              {referralNudgeCount > 0 && (
                <span className="px-2 py-0.5 rounded-full text-xs font-mono bg-amber-500/20 text-amber-700 border border-amber-500/40">
                  {referralNudgeCount} nudge due
                </span>
              )}
            </button>

            <button
              type="button"
              role="tab"
              data-tab="walkins"
              aria-selected={selectedTab === 'walkins'}
              onClick={() => setShowWalkins(true)}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold border transition ${
                selectedTab === 'walkins'
                  ? 'bg-emerald-800/25 text-emerald-900 border-emerald-800 shadow-md shadow-stone-300/15'
                  : 'bg-white text-stone-600 border-stone-200 hover:bg-stone-200'
              }`}
            >
              <MapPin className="w-4 h-4" />
              Walk-ins
              <span className="px-2 py-0.5 rounded-full text-xs font-mono bg-stone-200 text-stone-800">
                {sortedWalkins.length}
              </span>
            </button>

            <button
              type="button"
              role="tab"
              data-tab="schema"
              aria-selected={selectedTab === 'schema'}
              onClick={() => setActiveTab('schema')}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold border transition ${
                selectedTab === 'schema'
                  ? 'bg-emerald-800/25 text-emerald-900 border-emerald-800 shadow-md shadow-stone-300/15'
                  : 'bg-white text-stone-600 border-stone-200 hover:bg-stone-200'
              }`}
            >
              <Server className="w-4 h-4" />
              REST API &amp; Seed JSON Schema
            </button>
          </div>

          <div className="text-xs font-mono text-stone-500">
            Live Clock:{' '}
            {new Date(nowTick).toLocaleDateString('en-IN', {
              day: 'numeric',
              month: 'short',
              year: 'numeric',
            })}{' '}
            · {formatTime12Hour(nowTick)}
          </div>
        </nav>

        {/* Last Import Report Banner */}
        {lastImportReport && (
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 mb-5 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-800 text-sm">
            <span>{lastImportReport.message}</span>
            <button
              type="button"
              onClick={() => setLastImportReport(null)}
              className="px-2.5 py-1 rounded-md text-xs font-semibold bg-white/70 hover:bg-white text-stone-800"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* ==================== TAB 1: APPLICATIONS & DASHBOARD ==================== */}
        {activeTab === 'applications' && (
          <div>
            {/* Walk-ins near me — main feature: tap to see walk-in drives near Bengaluru */}
            <button
              type="button"
              onClick={() => setShowWalkins(true)}
              className="w-full flex items-center justify-between gap-3 px-5 py-4 rounded-xl bg-emerald-600 text-white shadow-sm mb-5 min-h-[56px]"
            >
              <span className="flex items-center gap-3 min-w-0">
                <MapPin className="w-5 h-5 shrink-0" />
                <span className="text-left min-w-0">
                  <span className="block font-bold leading-tight">Walk-ins near me</span>
                  <span className="block text-xs text-emerald-100 leading-tight">In-person drives near Bengaluru, found company by company</span>
                </span>
              </span>
              <span className="shrink-0 px-2.5 py-0.5 rounded-full bg-white/20 text-sm font-bold">
                {walkinsRefreshing && sortedWalkins.length === 0 ? '…' : `${sortedWalkins.length} ${sortedWalkins.length === 1 ? 'drive' : 'drives'}`}
              </span>
            </button>

            {/* Top 6 KPI Stats Cards */}
            <section
              aria-label="Application Statistics"
              className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-7 gap-3.5 mb-5"
            >
              <div className="bg-white border border-stone-200 rounded-xl p-4 border-t-2 border-t-emerald-800">
                <div className="text-xs font-semibold uppercase tracking-wider text-stone-500">
                  Total Applications
                </div>
                <div className="text-2xl sm:text-3xl font-extrabold font-mono text-stone-900 mt-1">
                  {stats.total}
                </div>
                <div className="text-xs text-stone-500 mt-1">
                  Real persistent records
                </div>
              </div>

              <div className="bg-white border border-stone-200 rounded-xl p-4 border-t-2 border-t-sky-700">
                <div className="text-xs font-semibold uppercase tracking-wider text-stone-500">
                  Applied This Week
                </div>
                <div className="text-2xl sm:text-3xl font-extrabold font-mono text-stone-900 mt-1">
                  {stats.appliedThisWeek}
                </div>
                <div className="text-xs text-stone-500 mt-1">Last 7 days velocity</div>
              </div>

              <button
                type="button"
                onClick={() => goToDeadlinesFilter('Assessment')}
                aria-label="Show assessments in the deadlines panel"
                className="relative bg-white border border-stone-200 rounded-xl p-4 border-t-2 border-t-amber-700 text-left cursor-pointer transition hover:-translate-y-0.5 hover:shadow-md"
              >
                <ChevronRight className="absolute top-3 right-3 w-4 h-4 text-stone-300" />
                <div className="text-xs font-semibold uppercase tracking-wider text-stone-500">
                  In-Assessment
                </div>
                <div className="text-2xl sm:text-3xl font-extrabold font-mono text-stone-900 mt-1">
                  {stats.inAssessment}
                </div>
                <div className="text-xs text-stone-500 mt-1">OA / Coding / Take-home</div>
              </button>

              <button
                type="button"
                onClick={() => goToDeadlinesFilter('Interview')}
                aria-label="Show interviews in the deadlines panel"
                className="relative bg-white border border-stone-200 rounded-xl p-4 border-t-2 border-t-purple-700 text-left cursor-pointer transition hover:-translate-y-0.5 hover:shadow-md"
              >
                <ChevronRight className="absolute top-3 right-3 w-4 h-4 text-stone-300" />
                <div className="text-xs font-semibold uppercase tracking-wider text-stone-500">
                  Interviews
                </div>
                <div className="text-2xl sm:text-3xl font-extrabold font-mono text-stone-900 mt-1">
                  {stats.interviews}
                </div>
                <div className="text-xs text-stone-500 mt-1">Tech &amp; HR rounds</div>
              </button>

              <button
                type="button"
                onClick={() => goToApplicationsFilter('Offer')}
                aria-label="Show applications with offers"
                className="relative bg-white border border-stone-200 rounded-xl p-4 border-t-2 border-t-emerald-700 text-left cursor-pointer transition hover:-translate-y-0.5 hover:shadow-md"
              >
                <ChevronRight className="absolute top-3 right-3 w-4 h-4 text-stone-300" />
                <div className="text-xs font-semibold uppercase tracking-wider text-stone-500">
                  Offers
                </div>
                <div className="text-2xl sm:text-3xl font-extrabold font-mono text-stone-900 mt-1">
                  {stats.offers}
                </div>
                <div className="text-xs text-stone-500 mt-1">Full-time IT offers</div>
              </button>

              <div className="bg-white border border-stone-200 rounded-xl p-4 border-t-2 border-t-pink-500">
                <div className="text-xs font-semibold uppercase tracking-wider text-stone-500">
                  Response Rate
                </div>
                <div className="text-2xl sm:text-3xl font-extrabold font-mono text-stone-900 mt-1">
                  {stats.responseRate}%
                </div>
                <div className="text-xs text-stone-500 mt-1">
                  {stats.movedPastApplied} of {stats.total} moved past Applied
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setWalkinDateFilter('THIS_WEEK');
                  setShowWalkins(true);
                }}
                aria-label="Show walk-in drives this week"
                className="relative bg-white border border-stone-200 rounded-xl p-4 border-t-2 border-t-indigo-600 text-left cursor-pointer transition hover:-translate-y-0.5 hover:shadow-md"
              >
                <ChevronRight className="absolute top-3 right-3 w-4 h-4 text-stone-300" />
                <div className="text-xs font-semibold uppercase tracking-wider text-stone-500">
                  Walk-ins this week
                </div>
                <div className="text-2xl sm:text-3xl font-extrabold font-mono text-stone-900 mt-1">
                  {walkinsThisWeek}
                </div>
                <div className="text-xs text-stone-500 mt-1">
                  In-person drives · next 7 days
                </div>
              </button>
            </section>

            {/* Weekly Summary Card ("This Week") */}
            <section
              aria-label="This Week Summary"
              className="rounded-2xl bg-gradient-to-br from-white via-white to-emerald-50/30 border border-emerald-800/30 p-5 mb-5 shadow-lg"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3.5">
                <div className="flex items-center gap-2.5">
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider bg-emerald-800/20 text-emerald-700 border border-emerald-800/40">
                    This Week
                  </span>
                  <h2 className="text-base font-bold text-stone-900">
                    7-Day Momentum &amp; Conversion Summary
                  </h2>
                </div>
                <span className="text-xs font-mono text-stone-500">
                  {formatReadableDate(getLocalDateString(6))} –{' '}
                  {formatReadableDate(getLocalDateString(0))}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="bg-stone-50/70 border border-stone-200 rounded-xl p-3.5">
                  <div className="text-xs font-semibold text-stone-500">
                    Applications Added This Week
                  </div>
                  <div className="text-2xl font-extrabold font-mono text-stone-900 mt-1">
                    {stats.appliedThisWeek}
                  </div>
                  <div className="text-xs text-stone-500 mt-0.5">
                    vs {stats.appliedLastWeek} added last week
                  </div>
                </div>

                <div className="bg-stone-50/70 border border-stone-200 rounded-xl p-3.5">
                  <div className="text-xs font-semibold text-stone-500">
                    Assessments Completed
                  </div>
                  <div className="text-2xl font-extrabold font-mono text-stone-900 mt-1">
                    {stats.assessmentsCompletedThisWeek}
                  </div>
                  <div className="text-xs text-stone-500 mt-0.5">
                    OAs &amp; take-homes finished this week
                  </div>
                </div>

                <div className="bg-stone-50/70 border border-stone-200 rounded-xl p-3.5">
                  <div className="text-xs font-semibold text-stone-500">
                    Interviews Attended
                  </div>
                  <div className="text-2xl font-extrabold font-mono text-stone-900 mt-1">
                    {stats.interviewsAttendedThisWeek}
                  </div>
                  <div className="text-xs text-stone-500 mt-0.5">
                    Rounds attended or active this week
                  </div>
                </div>

                <div className="bg-stone-50/70 border border-stone-200 rounded-xl p-3.5">
                  <div className="text-xs font-semibold text-stone-500">
                    Response Rate Change vs Last Week
                  </div>
                  <div
                    className={`text-2xl font-extrabold font-mono mt-1 ${
                      stats.responseDelta > 0
                        ? 'text-emerald-700'
                        : stats.responseDelta < 0
                        ? 'text-rose-700'
                        : 'text-stone-600'
                    }`}
                  >
                    {stats.responseDelta > 0 ? '+' : ''}
                    {stats.responseDelta}%
                  </div>
                  <div className="text-xs text-stone-500 mt-0.5">
                    Now {stats.responseRate}% vs {stats.lastWeekRate}% last week
                  </div>
                </div>
              </div>
            </section>

            {/* Last seven days + Needs you (design reference) */}
            <div className="grid grid-cols-1 lg:grid-cols-[1.1fr_.9fr] gap-3.5 mb-5">
              {renderWeeklyBarsPanel()}
              {renderNeedsYouPanel()}
            </div>

            {/* Assessments & Deadlines Panel */}
            <section
              id="deadlines-panel"
              aria-label="Assessments and Deadlines Panel"
              className={`rounded-2xl p-5 mb-5 border shadow-lg ${
                combinedDeadlines.overdueCount > 0
                  ? 'bg-gradient-to-br from-rose-50/35 to-white border-rose-600/50'
                  : 'bg-white/95 border-sky-600/30'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-3 mb-3.5">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <Clock className="w-5 h-5 text-sky-700" />
                  <h2 className="text-base font-bold text-stone-900">
                    Assessments &amp; Deadlines
                  </h2>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-xs font-mono font-bold border ${
                      combinedDeadlines.overdueCount > 0
                        ? 'bg-rose-600/20 text-rose-700 border-rose-600/50'
                        : 'bg-sky-600/15 text-sky-700 border-sky-600/30'
                    }`}
                  >
                    {combinedDeadlines.active.length + combinedDeadlines.noDeadline.length} active · {combinedDeadlines.active.length + combinedDeadlines.completed.length + combinedDeadlines.noDeadline.length} total
                    {combinedDeadlines.overdueCount > 0
                      ? ` · ${combinedDeadlines.overdueCount} OVERDUE`
                      : ''}
                  </span>
                </div>

                <div className="flex items-center gap-2.5 flex-wrap">
                  {combinedDeadlines.completed.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowCompletedDeadlines((prev) => !prev)}
                      className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-stone-200 hover:bg-stone-300 text-stone-600 border border-stone-300"
                    >
                      {showCompletedDeadlines
                        ? `Hide Completed (${combinedDeadlines.completed.length})`
                        : `Show Completed (${combinedDeadlines.completed.length})`}
                    </button>
                  )}
                  {deadlineTypeFilter !== 'ALL' && (
                    <button
                      type="button"
                      onClick={() => setDeadlineTypeFilter('ALL')}
                      className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-amber-500/20 hover:bg-amber-500/30 text-amber-800 border border-amber-500/40"
                    >
                      Showing: {deadlineTypeFilter === 'Assessment' ? 'Assessment / Take-home' : 'Interview'} ×
                    </button>
                  )}
                  {(hiddenDeadlinesCount > 0 || showAllDeadlines) && (
                    <button
                      type="button"
                      onClick={() => setShowAllDeadlines((prev) => !prev)}
                      className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-stone-200 hover:bg-stone-300 text-stone-600 border border-stone-300"
                    >
                      {showAllDeadlines ? (
                        <span className="inline-flex items-center gap-1">
                          Today &amp; overdue only <ChevronUp className="w-3.5 h-3.5" />
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1">
                          Show all {hiddenDeadlinesCount} future <ChevronDown className="w-3.5 h-3.5" />
                        </span>
                      )}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={openAddAssessmentModal}
                    className="inline-flex items-center gap-1 px-3 py-1 rounded-lg text-xs font-semibold bg-sky-600/20 hover:bg-sky-600/30 text-sky-700 border border-sky-600/40"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Assessment / Deadline
                  </button>
                </div>
              </div>

              {filteredVisibleDeadlines.length === 0 &&
              (!showCompletedDeadlines || filteredCompletedDeadlines.length === 0) ? (
                deadlineTypeFilter !== 'ALL' ? (
                  <div className="text-center py-6 px-4 rounded-xl border border-dashed border-stone-200 text-stone-500 text-sm">
                    No {deadlineTypeFilter === 'Assessment' ? 'assessment / take-home' : 'interview'} deadlines.{' '}
                    <button
                      type="button"
                      onClick={() => setDeadlineTypeFilter('ALL')}
                      className="font-bold text-sky-700 hover:underline"
                    >
                      Show all deadlines
                    </button>
                  </div>
                ) : allActiveDeadlines.length === 0 ? (
                  <div className="text-center py-6 px-4 rounded-xl border border-dashed border-stone-200 text-stone-500 text-sm">
                    No active assessments or interview deadlines yet. Click{' '}
                    <strong className="text-stone-800">+ Add Assessment / Deadline</strong>{' '}
                    or import your seed JSON to see live countdowns here.
                  </div>
                ) : (
                  <div className="text-center py-6 px-4 rounded-xl border border-dashed border-stone-200 text-stone-500 text-sm">
                    No deadlines due today or overdue. {hiddenDeadlinesCount}{' '}
                    future deadline(s) hidden —{' '}
                    <button
                      type="button"
                      onClick={() => setShowAllDeadlines(true)}
                      className="font-bold text-sky-700 hover:underline"
                    >
                      Show all {hiddenDeadlinesCount} future ↓
                    </button>
                  </div>
                )
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {[
                    ...filteredVisibleDeadlines,
                    ...(showCompletedDeadlines ? filteredCompletedDeadlines : []),
                  ].map((item) => (
                    <div
                      key={item.uid}
                      className={`rounded-xl p-3.5 border flex flex-col justify-between gap-3 ${
                        item.done
                          ? 'bg-stone-50/50 border-stone-200 border-dashed opacity-70'
                          : item.eval.isOverdue
                          ? 'bg-rose-50/40 border-rose-600/60'
                          : 'bg-stone-50/80 border-stone-200'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="px-2 py-0.5 rounded text-[11px] font-bold uppercase bg-emerald-800/20 text-emerald-700 border border-emerald-800/30">
                              {item.type}
                            </span>
                            <span className="font-bold text-stone-900 text-sm">
                              {item.company}
                            </span>
                          </div>
                          <div className="text-xs text-stone-600 mt-1 font-medium">
                            {item.title}
                          </div>
                        </div>

                        {item.done ? (
                          <span className="px-2.5 py-0.5 rounded-full text-xs font-mono font-bold bg-emerald-500/15 text-emerald-700 border border-emerald-500/30">
                            ✓ DONE
                          </span>
                        ) : (
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-xs font-mono font-bold border ${
                              item.eval.isOverdue
                                ? 'bg-rose-600/20 text-rose-700 border-rose-600/50'
                                : item.eval.isToday
                                ? 'bg-amber-500/20 text-amber-800 border-amber-500/40'
                                : 'bg-sky-600/15 text-sky-700 border-sky-600/30'
                            }`}
                          >
                            {item.eval.badgeText}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-stone-200/80 text-xs text-stone-500">
                        <span>{item.eval.readableDateTime ? `Due: ${item.eval.readableDateTime}` : 'No deadline set'}</span>
                        <div className="flex items-center gap-1.5">
                          {item.link && (
                            <a
                              href={item.link}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-2 py-1 rounded bg-stone-200 hover:bg-stone-300 text-emerald-700 font-semibold"
                            >
                              Link ↗
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              handleToggleUnifiedDeadlineDone(
                                item.sourceKind,
                                item.sourceId
                              )
                            }
                            className={`px-2.5 py-1 rounded font-semibold ${
                              item.done
                                ? 'bg-stone-200 text-stone-600'
                                : 'bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-700 border border-emerald-500/40'
                            }`}
                          >
                            {item.done ? 'Reopen' : '✓ Done'}
                          </button>
                          {item.sourceKind === 'standalone' && (
                            <button
                              type="button"
                              onClick={() => {
                                const found = assessments.find(
                                  (s) => s.id === item.sourceId
                                );
                                if (found) openEditAssessmentModal(found);
                              }}
                              className="px-2 py-1 rounded bg-stone-200 hover:bg-stone-300 text-stone-800"
                            >
                              Edit
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Follow-up Radar Panel */}
            <section
              aria-label="Follow-up Radar"
              className={`rounded-2xl p-4 sm:p-5 mb-5 border ${
                followUpRadarApps.length > 0
                  ? 'bg-gradient-to-br from-amber-50/30 to-white border-amber-500/40'
                  : 'bg-white border-stone-200'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <AlertTriangle
                    className={`w-4 h-4 ${
                      followUpRadarApps.length > 0
                        ? 'text-amber-700'
                        : 'text-emerald-700'
                    }`}
                  />
                  <h2 className="text-sm sm:text-base font-bold text-stone-900">
                    Follow-up Radar
                  </h2>
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-mono font-bold bg-amber-500/15 text-amber-700 border border-amber-500/30">
                    {followUpRadarApps.length} stuck 7+ days
                  </span>
                </div>
                <span className="text-xs text-stone-500">
                  {followUpRadarApps.length === 0
                    ? 'Zero applications stuck in Applied for 7+ days.'
                    : 'Applications stuck in Applied for 7+ days, sorted oldest first:'}
                </span>
                {followUpRadarApps.length > 6 && (
                  <button
                    type="button"
                    onClick={() => setShowAllRadar((prev) => !prev)}
                    className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-stone-200 hover:bg-stone-300 text-stone-600 border border-stone-300"
                  >
                    {showAllRadar ? (
                      <span className="inline-flex items-center gap-1">
                        Show less <ChevronUp className="w-3.5 h-3.5" />
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1">
                        Show all {followUpRadarApps.length} <ChevronDown className="w-3.5 h-3.5" />
                      </span>
                    )}
                  </button>
                )}
              </div>

              {followUpRadarApps.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 mt-3.5">
                  {visibleRadarApps.map((app) => {
                    const days = getDaysSince(app.dateApplied);
                    return (
                      <div
                        key={app.id}
                        className="rounded-xl p-3.5 bg-stone-50/80 border border-amber-500/30 flex flex-col justify-between gap-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="font-bold text-stone-900 text-sm">
                              {app.company}
                            </div>
                            <div className="text-xs text-stone-600">
                              {app.role} · {app.platform || app.source}
                            </div>
                          </div>
                          <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-amber-500/20 text-amber-700 border border-amber-500/40">
                            Follow up · {days}d
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-xs text-stone-500 pt-2 border-t border-stone-200">
                          <span>Applied {formatReadableDate(app.dateApplied)}</span>
                          <div className="flex gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                handleQuickStatusChange(app.id, 'Assessment')
                              }
                              className="px-2 py-1 rounded bg-stone-200 hover:bg-stone-300 text-stone-800 font-semibold"
                            >
                              → Assessment
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditApplicationModal(app)}
                              className="px-2 py-1 rounded bg-stone-200 hover:bg-stone-300 text-stone-800 font-semibold"
                            >
                              Edit
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Search + Platform + Status + WorkType + Date Range Filter Bar */}
            <section
              id="applications-list"
              aria-label="Search and Filters"
              className="rounded-2xl bg-white border border-stone-200 p-4 sm:p-5 mb-5 space-y-3.5"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
                <div className="sm:col-span-2 relative flex items-center">
                  <Search className="w-4 h-4 text-stone-500 absolute left-3 pointer-events-none" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search company, role, location, notes..."
                    className="w-full pl-9 pr-3 py-2 rounded-lg bg-stone-50 border border-stone-200 text-sm text-stone-900 focus:outline-none focus:border-emerald-800"
                  />
                </div>

                <select
                  aria-label="Filter by status"
                  value={filterStatus}
                  onChange={(e) => setFilterStatus(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-stone-50 border border-stone-200 text-sm text-stone-900"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="FOLLOWUP">Needs Follow-up (7+ days)</option>
                  {ALL_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Filter by platform"
                  value={filterPlatform}
                  onChange={(e) => setFilterPlatform(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-stone-50 border border-stone-200 text-sm text-stone-900"
                >
                  <option value="ALL">All Platforms</option>
                  {PLATFORMS.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Filter by work type"
                  value={filterWorkType}
                  onChange={(e) => setFilterWorkType(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-stone-50 border border-stone-200 text-sm text-stone-900"
                >
                  <option value="ALL">All Work Types</option>
                  {WORK_TYPES.map((w) => (
                    <option key={w} value={w}>
                      {w}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Sort order"
                  value={sortOrder}
                  onChange={(e) =>
                    setSortOrder(e.target.value as 'newest' | 'oldest' | 'company')
                  }
                  className="w-full px-3 py-2 rounded-lg bg-stone-50 border border-stone-200 text-sm text-stone-900"
                >
                  <option value="newest">Sort: Newest First</option>
                  <option value="oldest">Sort: Oldest First</option>
                  <option value="company">Sort: Company (A–Z)</option>
                </select>
              </div>

              {/* Date Range Filter Row + Quick Status Pills */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-stone-200/80 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-stone-500 font-semibold flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5" />
                    Date Applied Range:
                  </span>
                  <input
                    type="date"
                    aria-label="Date applied from"
                    value={filterDateFrom}
                    onChange={(e) => setFilterDateFrom(e.target.value)}
                    className="px-2.5 py-1 rounded bg-stone-50 border border-stone-200 text-stone-800"
                  />
                  <span className="text-stone-400">to</span>
                  <input
                    type="date"
                    aria-label="Date applied to"
                    value={filterDateTo}
                    onChange={(e) => setFilterDateTo(e.target.value)}
                    className="px-2.5 py-1 rounded bg-stone-50 border border-stone-200 text-stone-800"
                  />
                </div>

                <div className="flex items-center gap-3 flex-wrap">
                  <span className="text-stone-500">
                    Showing {visibleApplications.length} of {applications.length}{' '}
                    application(s)
                    {applicationsCollapseApplies &&
                    !showAllApplications &&
                    filteredApplications.length > visibleApplications.length
                      ? " — last 7 days"
                      : ''}
                    {filterStatus === 'ALL' && rejectedCount > 0
                      ? ` · ${rejectedCount} rejected hidden`
                      : ''}
                  </span>
                  {applicationsCollapseApplies &&
                    filteredApplications.length > recentApplications.length && (
                      <button
                        type="button"
                        onClick={() => {
                          if (showAllApplications) setAppExpandedCount(60);
                          setShowAllApplications((prev) => !prev);
                        }}
                        className="px-2.5 py-1 rounded bg-emerald-800/15 hover:bg-emerald-800/25 text-emerald-800 font-semibold"
                      >
                        {showAllApplications ? (
                          <span className="inline-flex items-center gap-1">
                            Show last 7 days <ChevronUp className="w-3.5 h-3.5" />
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1">
                            Show all {filteredApplications.length - recentApplications.length} <ChevronDown className="w-3.5 h-3.5" />
                          </span>
                        )}
                      </button>
                    )}
                  {hasActiveFilters && (
                    <button
                      type="button"
                      onClick={resetAllFilters}
                      className="px-2.5 py-1 rounded bg-stone-200 hover:bg-stone-300 text-stone-800 font-semibold"
                    >
                      Reset Filters
                    </button>
                  )}
                </div>
              </div>
            </section>

            {/* Applications Grid or Clean Empty State (Zero Samples) */}
            {filteredApplications.length === 0 ? (
              <div className="rounded-2xl bg-white border border-dashed border-stone-300 p-6 sm:p-10 text-center max-w-2xl mx-auto my-4">
                <Briefcase className="w-10 h-10 text-emerald-700 mx-auto mb-3 opacity-80" />
                <h3 className="text-lg font-bold text-stone-900">
                  {applications.length === 0
                    ? 'Ready for Your Real Job-Hunt Data (Zero Sample Entries)'
                    : 'No Applications Match Current Filters'}
                </h3>
                <p className="text-sm text-stone-500 mt-1.5 mb-5">
                  {applications.length === 0
                    ? 'All fictional sample records (Cred, Infosys, Razorpay, Postman, Swiggy, Zerodha) have been permanently removed. Paste your real JSON export via Import JSON or add your first real application.'
                    : 'Try clearing your search query, platform filter, or date range.'}
                </p>
                <div className="flex flex-wrap justify-center gap-3">
                  {applications.length === 0 ? (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setImportMode('import');
                          setImportJsonText('');
                          setImportModalOpen(true);
                        }}
                        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold bg-emerald-800 hover:bg-emerald-800 text-white shadow-lg shadow-stone-300/25"
                      >
                        <Upload className="w-4 h-4" />
                        Import Real JSON Data
                      </button>
                      <button
                        type="button"
                        onClick={openAddApplicationModal}
                        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold bg-stone-200 hover:bg-stone-300 text-stone-800 border border-stone-300"
                      >
                        <Plus className="w-4 h-4" />
                        Add First Application
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveTab('schema')}
                        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold bg-stone-200 hover:bg-stone-300 text-emerald-700 border border-emerald-800/30"
                      >
                        <Server className="w-4 h-4" />
                        View Seed JSON Schema
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={resetAllFilters}
                      className="px-4 py-2 rounded-lg text-sm font-semibold bg-stone-200 hover:bg-stone-300 text-stone-900"
                    >
                      Reset Search &amp; Filters
                    </button>
                  )}
                </div>
              </div>
            ) : visibleApplications.length === 0 ? (
              <div className="rounded-2xl bg-white border border-dashed border-stone-300 p-6 text-center max-w-2xl mx-auto my-4">
                <p className="text-sm text-stone-600">
                  No applications in the last 7 days. {hiddenApplicationsCount} older
                  application(s) are hidden below.
                </p>
                <button
                  type="button"
                  onClick={() => setShowAllApplications(true)}
                  className="mt-3 inline-flex items-center gap-1 px-4 py-2 rounded-lg text-sm font-semibold bg-emerald-800 text-white"
                >
                  Show all {hiddenApplicationsCount} <ChevronDown className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {visibleApplications.map((app) => {
                  const days = getDaysSince(app.dateApplied);
                  const needsFollowUp = app.status === 'Applied' && days >= 7;
                  const stageIdx = PIPELINE_STAGES.indexOf(app.status);
                  const progressWidth =
                    app.status === 'Applied'
                      ? '25%'
                      : app.status === 'Assessment'
                      ? '50%'
                      : app.status === 'Interview'
                      ? '75%'
                      : '100%';

                  return (
                    <article
                      key={app.id}
                      className={`rounded-2xl bg-white border p-5 flex flex-col justify-between gap-4 shadow-lg ${
                        needsFollowUp ? 'border-amber-500/50' : 'border-stone-200'
                      }`}
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <h3 className="text-base font-bold text-stone-900 break-words">
                                {app.company}
                              </h3>
                              {needsFollowUp && (
                                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/20 text-amber-700 border border-amber-500/40">
                                  Follow up ({days}d)
                                </span>
                              )}
                            </div>
                            <div className="text-sm text-stone-600 mt-0.5">
                              {app.role}
                            </div>
                          </div>
                          <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-800/15 text-emerald-700 border border-emerald-800/30 shrink-0">
                            {app.status}
                          </span>
                        </div>

                        <div className="flex flex-wrap gap-1.5 mt-3 text-xs text-stone-600">
                          <span className="px-2 py-0.5 rounded bg-stone-200 border border-stone-300">
                            {app.location}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-stone-200 border border-stone-300">
                            {app.workType}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-stone-200 border border-stone-300">
                            Platform: {app.platform || app.source}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-stone-200 border border-stone-300">
                            {formatReadableDate(app.dateApplied)}
                          </span>
                          {app.salary && (
                            <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-700 border border-emerald-500/30 font-mono font-semibold">
                              {app.salary}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* 1-Click Pipeline Switcher */}
                      <div className="bg-stone-50/80 border border-stone-200 rounded-xl p-3 space-y-2">
                        <div className="w-full h-1.5 bg-stone-200 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-emerald-800 rounded-full transition-all"
                            style={{ width: progressWidth }}
                          />
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1">
                          {PIPELINE_STAGES.map((st, idx) => (
                            <button
                              key={st}
                              type="button"
                              onClick={() => handleQuickStatusChange(app.id, st)}
                              className={`py-1 px-1 rounded text-[11px] font-semibold truncate border ${
                                app.status === st
                                  ? 'bg-emerald-800/30 text-emerald-900 border-emerald-700'
                                  : stageIdx > idx
                                  ? 'bg-emerald-800/10 text-stone-600 border-emerald-800/20'
                                  : 'bg-white text-stone-500 border-transparent hover:bg-stone-200'
                              }`}
                            >
                              {st}
                            </button>
                          ))}
                        </div>
                        <div className="grid grid-cols-2 gap-1.5 pt-1">
                          {(['Rejected', 'Withdrawn'] as ApplicationStatus[]).map(
                            (term) => (
                              <button
                                key={term}
                                type="button"
                                onClick={() => handleQuickStatusChange(app.id, term)}
                                className={`py-1 rounded text-[11px] font-semibold border ${
                                  app.status === term
                                    ? 'bg-rose-600/20 text-rose-700 border-rose-600/40'
                                    : 'border-dashed border-stone-200 text-stone-500 hover:text-stone-800'
                                }`}
                              >
                                {term}
                              </button>
                            )
                          )}
                        </div>
                      </div>

                      {app.notes && (
                        <p className="text-xs text-stone-600 bg-stone-50/60 border-l-2 border-emerald-800 pl-2.5 py-1.5 line-clamp-2">
                          {app.notes}
                        </p>
                      )}

                      <div className="flex items-center justify-between pt-2 border-t border-stone-200 text-xs">
                        {app.link || app.applicationLink ? (
                          <a
                            href={app.link || app.applicationLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-emerald-700 hover:underline font-semibold"
                          >
                            Posting <ExternalLink className="w-3 h-3" />
                          </a>
                        ) : (
                          <span className="text-stone-400">No link</span>
                        )}

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditApplicationModal(app)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-stone-200 hover:bg-stone-300 text-stone-800 font-semibold"
                          >
                            <Edit3 className="w-3 h-3" />
                            Edit / Prep
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteApplication(app.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-rose-600/15 hover:bg-rose-600/25 text-rose-700 font-semibold"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
            {showAllApplications &&
              applicationsCollapseApplies &&
              olderApplications.length > appExpandedCount && (
                <button
                  type="button"
                  onClick={() => setAppExpandedCount((c) => c + 60)}
                  className="mt-4 w-full py-3 rounded-xl bg-stone-100 hover:bg-emerald-800/15 text-emerald-800 text-sm font-semibold border border-stone-200"
                >
                  Show 60 more · {olderApplications.length - appExpandedCount} left
                </button>
              )}
          </div>
        )}

        {/* ==================== TAB 2: REFERRAL TRACKER ==================== */}
        {activeTab === 'referrals' && (
          <div className="space-y-5">
            <div className="rounded-2xl bg-white border border-stone-200 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3 flex-1">
                <div className="relative flex-1 min-w-[220px]">
                  <Search className="w-4 h-4 text-stone-500 absolute left-3 top-2.5 pointer-events-none" />
                  <input
                    type="search"
                    value={referralSearch}
                    onChange={(e) => setReferralSearch(e.target.value)}
                    placeholder="Search contact name, company, role..."
                    className="w-full pl-9 pr-3 py-2 rounded-lg bg-stone-50 border border-stone-200 text-sm text-stone-900"
                  />
                </div>
                <select
                  aria-label="Filter referrals by stage"
                  value={referralStageFilter}
                  onChange={(e) => setReferralStageFilter(e.target.value)}
                  className="px-3 py-2 rounded-lg bg-stone-50 border border-stone-200 text-sm text-stone-900"
                >
                  <option value="ALL">All Stages</option>
                  <option value="NUDGE">Nudge Due (3+ days)</option>
                  {REFERRAL_STAGES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Sort referrals"
                  value={referralSort}
                  onChange={(e) =>
                    setReferralSort(
                      e.target.value as 'nudge-first' | 'recent' | 'company'
                    )
                  }
                  className="px-3 py-2 rounded-lg bg-stone-50 border border-stone-200 text-sm text-stone-900"
                >
                  <option value="nudge-first">Sort: Nudge Due First</option>
                  <option value="recent">Sort: Recent Contact</option>
                  <option value="company">Sort: Company (A–Z)</option>
                </select>
              </div>
              {referralsCollapseApplies &&
                filteredReferrals.length > recentReferrals.length && (
                  <button
                    type="button"
                    onClick={() => {
                      if (showAllReferrals) setRefExpandedCount(60);
                      setShowAllReferrals((prev) => !prev);
                    }}
                    className="px-3 py-2 rounded-lg text-sm font-semibold bg-emerald-800/15 hover:bg-emerald-800/25 text-emerald-800"
                  >
                    {showAllReferrals ? (
                      <span className="inline-flex items-center gap-1">
                        Show last 7 days <ChevronUp className="w-3.5 h-3.5" />
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1">
                        Show all {filteredReferrals.length - recentReferrals.length} <ChevronDown className="w-3.5 h-3.5" />
                      </span>
                    )}
                  </button>
                )}
              <button
                type="button"
                onClick={openAddReferralModal}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold bg-emerald-800 hover:bg-emerald-800 text-white"
              >
                <Plus className="w-4 h-4" />
                Add Referral Contact
              </button>
            </div>

            {filteredReferrals.length === 0 ? (
              <div className="rounded-2xl bg-white border border-dashed border-stone-300 p-6 sm:p-10 text-center max-w-xl mx-auto">
                <Users className="w-10 h-10 text-emerald-700 mx-auto mb-3 opacity-80" />
                <h3 className="text-lg font-bold text-stone-900">
                  No Referral Contacts Yet
                </h3>
                <p className="text-sm text-stone-500 mt-1 mb-4">
                  Add engineers or recruiters who can refer you, or import your seed JSON. Contacts stuck 3+ days automatically trigger a Nudge-due alert.
                </p>
                <button
                  type="button"
                  onClick={openAddReferralModal}
                  className="px-4 py-2 rounded-xl text-sm font-bold bg-emerald-800 hover:bg-emerald-800 text-white"
                >
                  + Add Referral Contact
                </button>
              </div>
            ) : visibleReferrals.length === 0 ? (
              <div className="rounded-2xl bg-white border border-dashed border-stone-300 p-6 text-center max-w-xl mx-auto">
                <p className="text-sm text-stone-600">
                  No referral contacts touched in the last 7 days. {hiddenReferralsCount} older
                  contact(s) are hidden below.
                </p>
                <button
                  type="button"
                  onClick={() => setShowAllReferrals(true)}
                  className="mt-3 inline-flex items-center gap-1 px-4 py-2 rounded-lg text-sm font-semibold bg-emerald-800 text-white"
                >
                  Show all {hiddenReferralsCount} <ChevronDown className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {visibleReferrals.map((ref) => {
                  const stage = ref.stage || ref.status;
                  const days = getDaysSince(ref.dateLastContact);
                  const nudge = isReferralNudgeDue(ref);

                  return (
                    <article
                      key={ref.id}
                      className={`rounded-2xl bg-white border p-5 flex flex-col justify-between gap-4 ${
                        nudge ? 'border-amber-500/50' : 'border-stone-200'
                      }`}
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <h3 className="text-base font-bold text-stone-900 break-words">
                                {ref.name}
                              </h3>
                              {nudge && (
                                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/20 text-amber-700 border border-amber-500/40">
                                  🔔 Nudge due ({days}d)
                                </span>
                              )}
                            </div>
                            <div className="text-sm text-stone-600 mt-0.5">
                              <strong className="text-emerald-900">{ref.company}</strong>{' '}
                              · {ref.role}
                            </div>
                          </div>
                          <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-800/15 text-emerald-700 border border-emerald-800/30 shrink-0">
                            {stage}
                          </span>
                        </div>

                        <div className="text-xs text-stone-500 mt-2">
                          Last contact: {formatReadableDate(ref.dateLastContact)} ({days}d
                          ago)
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-1 bg-stone-50 p-2 rounded-xl border border-stone-200">
                        {REFERRAL_STAGES.map((st) => (
                          <button
                            key={st}
                            type="button"
                            onClick={() => handleQuickReferralStage(ref.id, st, false)}
                            className={`py-1 px-1 rounded text-[10px] font-semibold truncate ${
                              stage === st
                                ? 'bg-emerald-800 text-white'
                                : 'bg-white text-stone-500 hover:bg-stone-200'
                            }`}
                          >
                            {st}
                          </button>
                        ))}
                      </div>

                      {ref.notes && (
                        <p className="text-xs text-stone-600 bg-stone-50/60 border-l-2 border-emerald-800 pl-2.5 py-1.5">
                          {ref.notes}
                        </p>
                      )}

                      <div className="flex items-center justify-between pt-2 border-t border-stone-200 text-xs">
                        {ref.contactLink ? (
                          <a
                            href={ref.contactLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-emerald-700 hover:underline font-semibold"
                          >
                            Profile ↗
                          </a>
                        ) : (
                          <span className="text-stone-400">No link</span>
                        )}
                        <div className="flex items-center gap-1.5">
                          {nudge && (
                            <button
                              type="button"
                              onClick={() =>
                                handleQuickReferralStage(ref.id, stage, true)
                              }
                              className="px-2 py-1 rounded bg-amber-500/20 text-amber-700 font-semibold"
                            >
                              Log Nudge Today
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openEditReferralModal(ref)}
                            className="px-2.5 py-1 rounded bg-stone-200 hover:bg-stone-300 text-stone-800 font-semibold"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteReferral(ref.id)}
                            className="px-2 py-1 rounded bg-rose-600/15 text-rose-700"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
            {showAllReferrals &&
              referralsCollapseApplies &&
              olderReferrals.length > refExpandedCount && (
                <button
                  type="button"
                  onClick={() => setRefExpandedCount((c) => c + 60)}
                  className="mt-4 w-full py-3 rounded-xl bg-stone-100 hover:bg-emerald-800/15 text-emerald-800 text-sm font-semibold border border-stone-200"
                >
                  Show 60 more · {olderReferrals.length - refExpandedCount} left
                </button>
              )}
          </div>
        )}

        {/* ==================== TAB 3: REST API & SEED JSON SCHEMA ==================== */}
        {activeTab === 'schema' && (
          <div className="space-y-6">
            <div className="rounded-2xl bg-white border border-stone-200 p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-bold text-stone-900">
                  Seed &amp; Import JSON Schema (Paste Your Real Data in This Exact Shape)
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setImportMode('import');
                    setImportJsonText('');
                    setImportModalOpen(true);
                  }}
                  className="px-3.5 py-1.5 rounded-lg text-xs font-bold bg-emerald-800 hover:bg-emerald-800 text-white"
                >
                  Open Import JSON Modal
                </button>
              </div>
              <p className="text-sm text-stone-600">
                You can pass either a top-level array of <code className="text-emerald-700">applications</code> OR a full seed object containing <code className="text-emerald-700">applications</code>, <code className="text-emerald-700">referrals</code>, and <code className="text-emerald-700">assessments</code> to <code className="text-emerald-700">POST /api/import</code> or the <strong>Import JSON</strong> button:
              </p>
              <pre className="p-4 rounded-xl bg-stone-50 border border-stone-200 text-xs font-mono text-stone-800 overflow-x-auto">
{`{
  "applications": [
    {
      "company": "string (required)",
      "role": "string (required)",
      "location": "string (default: 'Bengaluru')",
      "workType": "'On-site' | 'Hybrid' | 'Remote'",
      "platform": "'Naukri' | 'Indeed' | 'LinkedIn' | 'Referral' | 'Company site' | 'Instahyre' | 'Wellfound' | 'Other'",
      "dateApplied": "YYYY-MM-DD (required)",
      "status": "'Applied' | 'Assessment' | 'Interview' | 'Offer' | 'Rejected' | 'Withdrawn'",
      "link": "https://... (optional)",
      "salary": "string (optional)",
      "notes": "string (optional)",
      "prepNotes": "string (optional)"
    }
  ],
  "referrals": [
    {
      "name": "string (required)",
      "company": "string (required)",
      "role": "string (required)",
      "stage": "'Invited' | 'Accepted' | 'Referred' | 'HR Contacted' | 'Closed'",
      "dateLastContact": "YYYY-MM-DD (optional, defaults to today)",
      "contactLink": "https://... (optional)",
      "notes": "string (optional)"
    }
  ],
  "assessments": [
    {
      "title": "string (required)",
      "company": "string (required)",
      "deadline": "YYYY-MM-DDTHH:mm (required, local time)",
      "type": "'Assessment' | 'Take-home' | 'Interview' | 'Follow-up'",
      "link": "https://... (optional)",
      "done": false
    }
  ]
}`}
              </pre>
            </div>

            <div className="rounded-2xl bg-white border border-stone-200 p-6 space-y-3">
              <h2 className="text-lg font-bold text-stone-900">
                Defined Node.js + Express REST API Endpoints
              </h2>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-stone-200 text-stone-500">
                      <th className="py-2 pr-4">Method</th>
                      <th className="py-2 pr-4">Endpoint</th>
                      <th className="py-2">Description</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-200/70 font-mono text-stone-800">
                    <tr>
                      <td className="py-2 pr-4 text-emerald-700">GET</td>
                      <td className="py-2 pr-4">/api/applications</td>
                      <td className="py-2 font-sans text-stone-600">
                        List applications with optional query filters (?search, ?status, ?platform, ?workType, ?dateFrom, ?dateTo, ?sort)
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2 pr-4 text-sky-700">POST</td>
                      <td className="py-2 pr-4">/api/applications</td>
                      <td className="py-2 font-sans text-stone-600">Create a new real job application in server DB</td>
                    </tr>
                    <tr>
                      <td className="py-2 pr-4 text-amber-700">PUT</td>
                      <td className="py-2 pr-4">/api/applications/:id</td>
                      <td className="py-2 font-sans text-stone-600">Update application details, prep notes, and next-step deadline</td>
                    </tr>
                    <tr>
                      <td className="py-2 pr-4 text-purple-700">PATCH</td>
                      <td className="py-2 pr-4">/api/applications/:id/status</td>
                      <td className="py-2 font-sans text-stone-600">One-click pipeline status update</td>
                    </tr>
                    <tr>
                      <td className="py-2 pr-4 text-rose-700">DELETE</td>
                      <td className="py-2 pr-4">/api/applications/:id</td>
                      <td className="py-2 font-sans text-stone-600">Delete an application</td>
                    </tr>
                    <tr>
                      <td className="py-2 pr-4 text-emerald-700">GET</td>
                      <td className="py-2 pr-4">/api/referrals</td>
                      <td className="py-2 font-sans text-stone-600">List all referral contacts</td>
                    </tr>
                    <tr>
                      <td className="py-2 pr-4 text-sky-700">POST</td>
                      <td className="py-2 pr-4">/api/referrals</td>
                      <td className="py-2 font-sans text-stone-600">Create a new referral contact</td>
                    </tr>
                    <tr>
                      <td className="py-2 pr-4 text-amber-700">PUT</td>
                      <td className="py-2 pr-4">/api/referrals/:id</td>
                      <td className="py-2 font-sans text-stone-600">Update a referral contact</td>
                    </tr>
                    <tr>
                      <td className="py-2 pr-4 text-purple-700">PATCH</td>
                      <td className="py-2 pr-4">/api/referrals/:id/stage</td>
                      <td className="py-2 font-sans text-stone-600">Advance referral stage or log a follow-up nudge</td>
                    </tr>
                    <tr>
                      <td className="py-2 pr-4 text-rose-700">DELETE</td>
                      <td className="py-2 pr-4">/api/referrals/:id</td>
                      <td className="py-2 font-sans text-stone-600">Delete a referral contact</td>
                    </tr>
                    <tr>
                      <td className="py-2 pr-4 text-emerald-700">GET</td>
                      <td className="py-2 pr-4">/api/assessments</td>
                      <td className="py-2 font-sans text-stone-600">List standalone assessments, take-homes, and interview deadlines</td>
                    </tr>
                    <tr>
                      <td className="py-2 pr-4 text-sky-700">POST</td>
                      <td className="py-2 pr-4">/api/assessments</td>
                      <td className="py-2 font-sans text-stone-600">Create a timed assessment or interview deadline</td>
                    </tr>
                    <tr>
                      <td className="py-2 pr-4 text-amber-700">PUT</td>
                      <td className="py-2 pr-4">/api/assessments/:id</td>
                      <td className="py-2 font-sans text-stone-600">Update assessment details or deadline</td>
                    </tr>
                    <tr>
                      <td className="py-2 pr-4 text-purple-700">PATCH</td>
                      <td className="py-2 pr-4">/api/assessments/:id/done</td>
                      <td className="py-2 font-sans text-stone-600">Toggle assessment Done / Reopen status</td>
                    </tr>
                    <tr>
                      <td className="py-2 pr-4 text-rose-700">DELETE</td>
                      <td className="py-2 pr-4">/api/assessments/:id</td>
                      <td className="py-2 font-sans text-stone-600">Delete an assessment</td>
                    </tr>
                    <tr>
                      <td className="py-2 pr-4 text-emerald-700">GET</td>
                      <td className="py-2 pr-4">/api/stats/summary</td>
                      <td className="py-2 font-sans text-stone-600">Compute KPI counts, response rate, and This Week summary from server DB</td>
                    </tr>
                    <tr>
                      <td className="py-2 pr-4 text-sky-700">POST</td>
                      <td className="py-2 pr-4">/api/import</td>
                      <td className="py-2 font-sans text-stone-600">Bulk merge applications, referrals, and assessments with duplicate detection</td>
                    </tr>
                    <tr>
                      <td className="py-2 pr-4 text-emerald-700">GET</td>
                      <td className="py-2 pr-4">/api/export</td>
                      <td className="py-2 font-sans text-stone-600">Export full persistent database as JSON</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>
      </div>
      {/* ==================== MOBILE — PHONE ONLY (below md) ==================== */}
      <div className="md:hidden bg-[#F1F3EF] min-h-screen pb-28">
        {/* Sticky slim top header */}
        <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-slate-200 px-4 py-2.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-indigo-600 flex items-center justify-center shrink-0">
              <JobRadarMark className="w-5 h-5 text-white" />
            </div>
            <div className="min-w-0">
              <div className="font-bold text-slate-900 leading-tight truncate">JobRadar</div>
              <div className="text-[11px] text-slate-500 leading-tight truncate">{currentUser.name}</div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${apiConnected ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-amber-50 text-amber-700 border-amber-200'}`}>
              <span className={`w-1.5 h-1.5 rounded-full ${apiConnected ? 'bg-emerald-500' : 'bg-amber-500'}`} />
              {apiConnected ? 'Live' : 'Offline'}
            </span>
            <button
              type="button"
              onClick={handleSignOut}
              aria-label="Sign out"
              className="w-9 h-9 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-600"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Import report banner (mobile) */}
        {lastImportReport && (
          <div className="mx-4 mt-3 flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm">
            <span className="min-w-0">{lastImportReport.message}</span>
            <button
              type="button"
              onClick={() => setLastImportReport(null)}
              className="shrink-0 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-white border border-emerald-200 text-slate-700 min-h-[36px]"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* ==================== MOBILE TAB: APPLICATIONS ==================== */}
        {activeTab === 'applications' && (
          <main className="px-4 pt-4 space-y-4">
            <div className="text-xs font-medium text-slate-500">
              {new Date(nowTick).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} · {formatTime12Hour(nowTick)}
            </div>

            {/* Walk-ins near me — main feature: tap to see walk-in drives near Bengaluru */}
            <button
              type="button"
              onClick={() => setShowWalkins(true)}
              className="w-full flex items-center justify-between gap-3 px-4 py-3.5 rounded-2xl bg-emerald-600 text-white shadow-sm min-h-[56px]"
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <MapPin className="w-5 h-5 shrink-0" />
                <span className="text-left min-w-0">
                  <span className="block font-bold leading-tight">Walk-ins near me</span>
                  <span className="block text-xs text-emerald-100 leading-tight">In-person drives near Bengaluru</span>
                </span>
              </span>
              <span className="shrink-0 px-2 py-0.5 rounded-full bg-white/20 text-sm font-bold">
                {walkinsRefreshing && sortedWalkins.length === 0 ? '…' : sortedWalkins.length}
              </span>
            </button>

            {/* Stats — compact 2-column grid */}
            <section aria-label="Application statistics">
              <div className="grid grid-cols-2 gap-3">
                <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Total</div>
                  <div className="text-3xl font-extrabold text-slate-900 mt-1">{stats.total}</div>
                  <div className="text-xs text-slate-500 mt-0.5">applications</div>
                </div>
                <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">This week</div>
                  <div className="text-3xl font-extrabold text-indigo-600 mt-1">{stats.appliedThisWeek}</div>
                  <div className="text-xs text-slate-500 mt-0.5">last 7 days</div>
                </div>
                <button
                  type="button"
                  onClick={() => goToApplicationsFilter('Offer')}
                  aria-label="Show applications with offers"
                  className="relative bg-white border border-slate-200 rounded-2xl p-4 shadow-sm text-left cursor-pointer transition hover:-translate-y-0.5 hover:shadow-md"
                >
                  <ChevronRight className="absolute top-3 right-3 w-4 h-4 text-slate-300" />
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Offers</div>
                  <div className="text-3xl font-extrabold text-emerald-600 mt-1">{stats.offers}</div>
                  <div className="text-xs text-slate-500 mt-0.5">full-time IT offers</div>
                </button>
                <button
                  type="button"
                  onClick={() => goToDeadlinesFilter('Interview')}
                  aria-label="Show interviews in the deadlines panel"
                  className="relative bg-white border border-slate-200 rounded-2xl p-4 shadow-sm text-left cursor-pointer transition hover:-translate-y-0.5 hover:shadow-md"
                >
                  <ChevronRight className="absolute top-3 right-3 w-4 h-4 text-slate-300" />
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Interviews</div>
                  <div className="text-3xl font-extrabold text-violet-600 mt-1">{stats.interviews}</div>
                  <div className="text-xs text-slate-500 mt-0.5">tech &amp; HR rounds</div>
                </button>
                <button
                  type="button"
                  onClick={() => goToDeadlinesFilter('Assessment')}
                  aria-label="Show assessments in the deadlines panel"
                  className="relative bg-white border border-slate-200 rounded-2xl p-4 shadow-sm text-left cursor-pointer transition hover:-translate-y-0.5 hover:shadow-md"
                >
                  <ChevronRight className="absolute top-3 right-3 w-4 h-4 text-slate-300" />
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">In assessment</div>
                  <div className="text-3xl font-extrabold text-amber-600 mt-1">{stats.inAssessment}</div>
                  <div className="text-xs text-slate-500 mt-0.5">OA / coding / take-home</div>
                </button>
                <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Response rate</div>
                  <div className="text-3xl font-extrabold text-slate-900 mt-1">{stats.responseRate}%</div>
                  <div className="text-xs text-slate-500 mt-0.5">{stats.movedPastApplied} of {stats.total} moved past Applied</div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setWalkinDateFilter('THIS_WEEK');
                    setShowWalkins(true);
                  }}
                  aria-label="Show walk-in drives this week"
                  className="relative bg-white border border-slate-200 rounded-2xl p-4 shadow-sm text-left cursor-pointer transition hover:-translate-y-0.5 hover:shadow-md"
                >
                  <ChevronRight className="absolute top-3 right-3 w-4 h-4 text-slate-300" />
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Walk-ins this week</div>
                  <div className="text-3xl font-extrabold text-emerald-600 mt-1">{walkinsThisWeek}</div>
                  <div className="text-xs text-slate-500 mt-0.5">in-person drives · next 7 days</div>
                </button>
              </div>
            </section>

            {/* This week momentum */}
            <section aria-label="This week summary" className="bg-indigo-600 rounded-2xl p-4 text-white shadow-sm">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-bold">This week</h2>
                <span className="text-xs text-indigo-100">
                  {formatReadableDate(getLocalDateString(6))} – {formatReadableDate(getLocalDateString(0))}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-3 mt-3">
                <div className="bg-white/10 rounded-xl p-3">
                  <div className="text-2xl font-extrabold">{stats.appliedThisWeek}</div>
                  <div className="text-xs text-indigo-100 mt-0.5">applied · vs {stats.appliedLastWeek} last week</div>
                </div>
                <div className="bg-white/10 rounded-xl p-3">
                  <div className="text-2xl font-extrabold">{stats.assessmentsCompletedThisWeek}</div>
                  <div className="text-xs text-indigo-100 mt-0.5">assessments done</div>
                </div>
                <div className="bg-white/10 rounded-xl p-3">
                  <div className="text-2xl font-extrabold">{stats.interviewsAttendedThisWeek}</div>
                  <div className="text-xs text-indigo-100 mt-0.5">interviews attended</div>
                </div>
                <div className="bg-white/10 rounded-xl p-3">
                  <div className={`text-2xl font-extrabold ${stats.responseDelta > 0 ? 'text-emerald-300' : stats.responseDelta < 0 ? 'text-rose-300' : ''}`}>
                    {stats.responseDelta > 0 ? '+' : ''}{stats.responseDelta}%
                  </div>
                  <div className="text-xs text-indigo-100 mt-0.5">response · now {stats.responseRate}% vs {stats.lastWeekRate}%</div>
                </div>
              </div>
            </section>

            {/* Last seven days + Needs you (design reference) */}
            {renderWeeklyBarsPanel()}
            {renderNeedsYouPanel()}

            {/* Deadlines */}
            <section id="deadlines-panel-mobile" aria-label="Assessments and deadlines" className={`bg-white border rounded-2xl p-4 shadow-sm ${combinedDeadlines.overdueCount > 0 ? 'border-rose-300' : 'border-slate-200'}`}>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Clock className="w-5 h-5 text-sky-600 shrink-0" />
                  <h2 className="font-bold text-slate-900">Deadlines</h2>
                  <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${combinedDeadlines.overdueCount > 0 ? 'bg-rose-100 text-rose-700 border-rose-200' : 'bg-sky-100 text-sky-700 border-sky-200'}`}>
                    {combinedDeadlines.active.length + combinedDeadlines.noDeadline.length} active · {combinedDeadlines.active.length + combinedDeadlines.completed.length + combinedDeadlines.noDeadline.length} total{combinedDeadlines.overdueCount > 0 ? ` · ${combinedDeadlines.overdueCount} overdue` : ''}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={openAddAssessmentModal}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-full text-xs font-bold bg-sky-100 text-sky-700 border border-sky-200 min-h-[40px] shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  Add
                </button>
              </div>
              <div className="flex flex-wrap gap-2 mt-3">
                {deadlineTypeFilter !== 'ALL' && (
                  <button
                    type="button"
                    onClick={() => setDeadlineTypeFilter('ALL')}
                    className="px-3 py-2 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 border border-amber-200 min-h-[40px]"
                  >
                    Showing: {deadlineTypeFilter === 'Assessment' ? 'Assessment / Take-home' : 'Interview'} ×
                  </button>
                )}
                {combinedDeadlines.completed.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowCompletedDeadlines((prev) => !prev)}
                    className="px-3 py-2 rounded-full text-xs font-semibold bg-slate-100 text-slate-600 border border-slate-200 min-h-[40px]"
                  >
                    {showCompletedDeadlines ? `Hide completed (${combinedDeadlines.completed.length})` : `Show completed (${combinedDeadlines.completed.length})`}
                  </button>
                )}
                {(hiddenDeadlinesCount > 0 || showAllDeadlines) && (
                  <button
                    type="button"
                    onClick={() => setShowAllDeadlines((prev) => !prev)}
                    className="px-3 py-2 rounded-full text-xs font-semibold bg-slate-100 text-slate-600 border border-slate-200 min-h-[40px]"
                  >
                    {showAllDeadlines ? 'Today & overdue only' : `Show all ${hiddenDeadlinesCount} future`}
                  </button>
                )}
              </div>
              {filteredVisibleDeadlines.length === 0 &&
              (!showCompletedDeadlines || filteredCompletedDeadlines.length === 0) ? (
                deadlineTypeFilter !== 'ALL' ? (
                  <p className="text-sm text-slate-500 text-center py-4">
                    No {deadlineTypeFilter === 'Assessment' ? 'assessment / take-home' : 'interview'} deadlines.{' '}
                    <button type="button" onClick={() => setDeadlineTypeFilter('ALL')} className="font-bold text-sky-700">
                      Show all
                    </button>
                  </p>
                ) : allActiveDeadlines.length === 0 ? (
                  <p className="text-sm text-slate-500 text-center py-4">
                    No active assessments or deadlines yet. Tap + Add to add one.
                  </p>
                ) : (
                  <p className="text-sm text-slate-500 text-center py-4">
                    No deadlines due today or overdue. {hiddenDeadlinesCount} future hidden —{' '}
                    <button type="button" onClick={() => setShowAllDeadlines(true)} className="font-bold text-sky-700">
                      show all
                    </button>
                  </p>
                )
              ) : (
                <div className="space-y-2.5 mt-3">
                  {[
                    ...filteredVisibleDeadlines,
                    ...(showCompletedDeadlines ? filteredCompletedDeadlines : []),
                  ].map((item) => (
                    <div
                      key={item.uid}
                      className={`rounded-xl p-3.5 border ${item.done ? 'bg-slate-50 border-slate-200 opacity-70' : item.eval.isOverdue ? 'bg-rose-50 border-rose-200' : 'bg-slate-50 border-slate-200'}`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="px-2 py-0.5 rounded text-[11px] font-bold uppercase bg-indigo-100 text-indigo-700">{item.type}</span>
                            <span className="font-bold text-slate-900 text-sm">{item.company}</span>
                          </div>
                          <div className="text-xs text-slate-600 mt-1">{item.title}</div>
                        </div>
                        {item.done ? (
                          <span className="shrink-0 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-700">✓ Done</span>
                        ) : (
                          <span className={`shrink-0 px-2 py-0.5 rounded-full text-[11px] font-bold border ${item.eval.isOverdue ? 'bg-rose-100 text-rose-700 border-rose-200' : item.eval.isToday ? 'bg-amber-100 text-amber-700 border-amber-200' : 'bg-sky-100 text-sky-700 border-sky-200'}`}>
                            {item.eval.badgeText}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center justify-between gap-2 pt-2.5 mt-2.5 border-t border-slate-200/70 text-xs text-slate-500">
                        <span>{item.eval.readableDateTime ? `Due: ${item.eval.readableDateTime}` : 'No deadline set'}</span>
                        <div className="flex items-center gap-1.5">
                          {item.link && (
                            <a href={item.link} target="_blank" rel="noopener noreferrer" className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-indigo-700 font-semibold min-h-[32px] inline-flex items-center">
                              Link ↗
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => handleToggleUnifiedDeadlineDone(item.sourceKind, item.sourceId)}
                            className={`px-2.5 py-1.5 rounded-lg font-semibold min-h-[32px] ${item.done ? 'bg-slate-200 text-slate-600' : 'bg-emerald-100 text-emerald-700 border border-emerald-200'}`}
                          >
                            {item.done ? 'Reopen' : '✓ Done'}
                          </button>
                          {item.sourceKind === 'standalone' && (
                            <button
                              type="button"
                              onClick={() => {
                                const found = assessments.find((s) => s.id === item.sourceId);
                                if (found) openEditAssessmentModal(found);
                              }}
                              className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 font-semibold min-h-[32px]"
                            >
                              Edit
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Follow-up radar — only when something is stuck */}
            {followUpRadarApps.length > 0 && (
              <section aria-label="Follow-up radar" className="bg-white border border-amber-200 rounded-2xl p-4 shadow-sm">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
                    <h2 className="font-bold text-slate-900">Follow-up radar</h2>
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-700 border border-amber-200">
                      {followUpRadarApps.length} stuck 7+ days
                    </span>
                  </div>
                  {followUpRadarApps.length > 6 && (
                    <button
                      type="button"
                      onClick={() => setShowAllRadar((prev) => !prev)}
                      className="px-3 py-2 rounded-full text-xs font-semibold bg-slate-100 text-slate-600 border border-slate-200 min-h-[40px] shrink-0"
                    >
                      {showAllRadar ? 'Show less' : `Show all ${followUpRadarApps.length}`}
                    </button>
                  )}
                </div>
                <div className="space-y-2.5 mt-3">
                  {visibleRadarApps.map((app) => {
                    const days = getDaysSince(app.dateApplied);
                    return (
                      <div key={app.id} className="rounded-xl p-3.5 bg-amber-50/60 border border-amber-200">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-bold text-slate-900 text-sm">{app.company}</div>
                            <div className="text-xs text-slate-600 mt-0.5">{app.role} · {app.platform || app.source}</div>
                          </div>
                          <span className="shrink-0 px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-700 border border-amber-200">
                            Follow up · {days}d
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2 pt-2.5 mt-2.5 border-t border-amber-200/60 text-xs text-slate-500">
                          <span>Applied {formatReadableDate(app.dateApplied)}</span>
                          <div className="flex gap-1.5">
                            <button type="button" onClick={() => handleQuickStatusChange(app.id, 'Assessment')} className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 font-semibold min-h-[32px]">
                              → Assessment
                            </button>
                            <button type="button" onClick={() => openEditApplicationModal(app)} className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 font-semibold min-h-[32px]">
                              Edit
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Search + Filters (collapsible on mobile) */}
            <section aria-label="Search and filters" className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-3">
              <div className="flex gap-2">
                <div className="relative flex-1 min-w-0">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search company, role, location..."
                    className="w-full min-h-[44px] pl-9 pr-3 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setShowFilters((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-3.5 rounded-xl text-sm font-bold border min-h-[44px] shrink-0 ${showFilters || hasActiveFilters ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-700 border-slate-200'}`}
                >
                  <Filter className="w-4 h-4" />
                  Filters
                  {showFilters ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </button>
              </div>
              {showFilters && (
                <div className="space-y-3 pt-1">
                  <select aria-label="Filter by status" value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} className="w-full min-h-[44px] px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900">
                    <option value="ALL">All Statuses</option>
                    <option value="FOLLOWUP">Needs Follow-up (7+ days)</option>
                    {ALL_STATUSES.map((st) => (
                      <option key={st} value={st}>{st}</option>
                    ))}
                  </select>
                  <select aria-label="Filter by platform" value={filterPlatform} onChange={(e) => setFilterPlatform(e.target.value)} className="w-full min-h-[44px] px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900">
                    <option value="ALL">All Platforms</option>
                    {PLATFORMS.map((p) => (
                      <option key={p} value={p}>{p}</option>
                    ))}
                  </select>
                  <select aria-label="Filter by work type" value={filterWorkType} onChange={(e) => setFilterWorkType(e.target.value)} className="w-full min-h-[44px] px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900">
                    <option value="ALL">All Work Types</option>
                    {WORK_TYPES.map((w) => (
                      <option key={w} value={w}>{w}</option>
                    ))}
                  </select>
                  <select aria-label="Sort order" value={sortOrder} onChange={(e) => setSortOrder(e.target.value as 'newest' | 'oldest' | 'company')} className="w-full min-h-[44px] px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900">
                    <option value="newest">Sort: Newest First</option>
                    <option value="oldest">Sort: Oldest First</option>
                    <option value="company">Sort: Company (A–Z)</option>
                  </select>
                  <div className="flex items-center gap-2">
                    <input type="date" aria-label="Date applied from" value={filterDateFrom} onChange={(e) => setFilterDateFrom(e.target.value)} className="flex-1 min-w-0 min-h-[44px] px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900" />
                    <span className="text-slate-400 text-xs shrink-0">to</span>
                    <input type="date" aria-label="Date applied to" value={filterDateTo} onChange={(e) => setFilterDateTo(e.target.value)} className="flex-1 min-w-0 min-h-[44px] px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900" />
                  </div>
                  {hasActiveFilters && (
                    <button type="button" onClick={resetAllFilters} className="w-full min-h-[44px] rounded-xl text-sm font-bold bg-slate-100 text-slate-700 border border-slate-200">
                      Reset filters
                    </button>
                  )}
                </div>
              )}
              <div className="flex items-center justify-between gap-2 pt-1 text-xs text-slate-500">
                <span>
                  Showing {visibleApplications.length} of {applications.length}
                  {applicationsCollapseApplies && !showAllApplications && filteredApplications.length > visibleApplications.length ? ' — last 7 days' : ''}
                  {filterStatus === 'ALL' && rejectedCount > 0 ? ` · ${rejectedCount} rejected hidden` : ''}
                </span>
                {applicationsCollapseApplies && filteredApplications.length > recentApplications.length && (
                  <button
                    type="button"
                    onClick={() => {
                      if (showAllApplications) setAppExpandedCount(60);
                      setShowAllApplications((prev) => !prev);
                    }}
                    className="shrink-0 inline-flex items-center gap-1 px-3 py-2 rounded-full text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 min-h-[36px]"
                  >
                    {showAllApplications ? (
                      <>Show last 7 days <ChevronUp className="w-3.5 h-3.5" /></>
                    ) : (
                      <>Show all {filteredApplications.length - recentApplications.length} <ChevronDown className="w-3.5 h-3.5" /></>
                    )}
                  </button>
                )}
              </div>
            </section>

            {/* Applications list */}
            {filteredApplications.length === 0 ? (
              <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-6 text-center">
                <Briefcase className="w-10 h-10 text-indigo-600 mx-auto mb-3 opacity-80" />
                <h3 className="text-base font-bold text-slate-900">
                  {applications.length === 0 ? 'Ready for your real job-hunt data' : 'No applications match these filters'}
                </h3>
                <p className="text-sm text-slate-500 mt-1.5 mb-5">
                  {applications.length === 0
                    ? 'Paste your real JSON export via Import, or add your first application.'
                    : 'Try clearing your search or filters.'}
                </p>
                {applications.length === 0 ? (
                  <div className="flex flex-col gap-2.5">
                    <button type="button" onClick={() => { setImportMode('import'); setImportJsonText(''); setImportModalOpen(true); }} className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-sm font-bold bg-indigo-600 text-white min-h-[48px]">
                      <Upload className="w-4 h-4" /> Import real JSON data
                    </button>
                    <button type="button" onClick={openAddApplicationModal} className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-sm font-bold bg-slate-100 text-slate-800 border border-slate-200 min-h-[48px]">
                      <Plus className="w-4 h-4" /> Add first application
                    </button>
                    <button type="button" onClick={() => setActiveTab('schema')} className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-sm font-bold bg-slate-100 text-indigo-700 border border-indigo-200 min-h-[48px]">
                      <Server className="w-4 h-4" /> View seed JSON schema
                    </button>
                  </div>
                ) : (
                  <button type="button" onClick={resetAllFilters} className="px-4 py-3 rounded-xl text-sm font-bold bg-slate-100 text-slate-800 border border-slate-200 min-h-[48px]">
                    Reset search &amp; filters
                  </button>
                )}
              </div>
            ) : visibleApplications.length === 0 ? (
              <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-6 text-center">
                <p className="text-sm text-slate-600">
                  No applications in the last 7 days. {hiddenApplicationsCount} older application(s) are hidden.
                </p>
                <button type="button" onClick={() => setShowAllApplications(true)} className="mt-3 inline-flex items-center gap-1 px-4 py-3 rounded-xl text-sm font-bold bg-indigo-600 text-white min-h-[48px]">
                  Show all {hiddenApplicationsCount} <ChevronDown className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {visibleApplications.map((app) => {
                  const days = getDaysSince(app.dateApplied);
                  const needsFollowUp = app.status === 'Applied' && days >= 7;
                  const nextEval = app.nextStepType && app.nextStepDatetime ? evaluateDeadline(app.nextStepDatetime) : null;
                  return (
                    <article key={app.id} className={`bg-white rounded-2xl border p-4 shadow-sm ${needsFollowUp ? 'border-amber-300' : 'border-slate-200'}`}>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="text-[17px] font-bold text-slate-900 leading-snug break-words">{app.company}</h3>
                            {needsFollowUp && (
                              <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-700 border border-amber-200">
                                Follow up ({days}d)
                              </span>
                            )}
                          </div>
                          <div className="text-sm text-slate-600 mt-0.5">{app.role}</div>
                        </div>
                        <span className={`shrink-0 px-2.5 py-1 rounded-full text-xs font-bold border ${STATUS_CHIP[app.status]}`}>
                          {app.status}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5 mt-2.5 text-xs text-slate-600">
                        <span className="px-2 py-1 rounded-lg bg-slate-100 border border-slate-200">{app.location}</span>
                        <span className="px-2 py-1 rounded-lg bg-slate-100 border border-slate-200">{app.workType}</span>
                        <span className="px-2 py-1 rounded-lg bg-slate-100 border border-slate-200">{app.platform || app.source}</span>
                        <span className="px-2 py-1 rounded-lg bg-slate-100 border border-slate-200">{formatReadableDate(app.dateApplied)}</span>
                        {app.salary && (
                          <span className="px-2 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold">{app.salary}</span>
                        )}
                      </div>
                      {nextEval && (
                        <div className="mt-2.5 flex items-center gap-1.5 text-xs text-slate-600 bg-sky-50 border border-sky-200 rounded-xl px-2.5 py-2">
                          <Clock className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                          <span className="min-w-0 truncate">Next: {app.nextStepType} · {nextEval.readableDateTime}</span>
                          <span className={`shrink-0 px-2 py-0.5 rounded-full text-[11px] font-bold ${nextEval.isOverdue ? 'bg-rose-100 text-rose-700' : nextEval.isToday ? 'bg-amber-100 text-amber-700' : 'bg-sky-100 text-sky-700'}`}>
                            {nextEval.badgeText}
                          </span>
                        </div>
                      )}
                      <div className="flex gap-1.5 overflow-x-auto no-scrollbar mt-3 -mx-1 px-1 pb-0.5">
                        {([...PIPELINE_STAGES, 'Rejected', 'Withdrawn'] as ApplicationStatus[]).map((st) => (
                          <button
                            key={st}
                            type="button"
                            onClick={() => handleQuickStatusChange(app.id, st)}
                            className={`shrink-0 min-h-[36px] px-3 rounded-full text-xs font-semibold border ${app.status === st ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-600 border-slate-200'}`}
                          >
                            {st}
                          </button>
                        ))}
                      </div>
                      {app.notes && (
                        <p className="text-xs text-slate-600 bg-slate-50 border-l-2 border-indigo-500 pl-2.5 py-1.5 mt-3 line-clamp-2">
                          {app.notes}
                        </p>
                      )}
                      <div className="flex items-center justify-between gap-2 pt-3 mt-3 border-t border-slate-100 text-xs">
                        {app.link || app.applicationLink ? (
                          <a href={app.link || app.applicationLink} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-indigo-700 font-semibold min-h-[36px]">
                            Posting <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        ) : (
                          <span className="text-slate-400">No link</span>
                        )}
                        <div className="flex items-center gap-1.5">
                          <button type="button" onClick={() => openEditApplicationModal(app)} className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-slate-100 text-slate-800 font-semibold min-h-[36px]">
                            <Edit3 className="w-3.5 h-3.5" /> Edit
                          </button>
                          <button type="button" onClick={() => handleDeleteApplication(app.id)} aria-label="Delete application" className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-rose-50 text-rose-700 border border-rose-200">
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
            {showAllApplications &&
              applicationsCollapseApplies &&
              olderApplications.length > appExpandedCount && (
                <button
                  type="button"
                  onClick={() => setAppExpandedCount((c) => c + 60)}
                  className="mt-4 w-full py-3 rounded-xl bg-slate-100 hover:bg-emerald-800/15 text-emerald-800 text-sm font-semibold border border-slate-200"
                >
                  Show 60 more · {olderApplications.length - appExpandedCount} left
                </button>
              )}
          </main>
        )}

        {/* ==================== MOBILE TAB: REFERRALS ==================== */}
        {activeTab === 'referrals' && (
          <main className="px-4 pt-4 space-y-4">
            <section aria-label="Search and filters" className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-3">
              <div className="flex gap-2">
                <div className="relative flex-1 min-w-0">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={referralSearch}
                    onChange={(e) => setReferralSearch(e.target.value)}
                    placeholder="Search name, company, role..."
                    className="w-full min-h-[44px] pl-9 pr-3 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setShowFilters((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-3.5 rounded-xl text-sm font-bold border min-h-[44px] shrink-0 ${showFilters ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-700 border-slate-200'}`}
                >
                  <Filter className="w-4 h-4" />
                  Filters
                  {showFilters ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </button>
              </div>
              {showFilters && (
                <div className="space-y-3 pt-1">
                  <select aria-label="Filter referrals by stage" value={referralStageFilter} onChange={(e) => setReferralStageFilter(e.target.value)} className="w-full min-h-[44px] px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900">
                    <option value="ALL">All Stages</option>
                    <option value="NUDGE">Nudge Due (3+ days)</option>
                    {REFERRAL_STAGES.map((st) => (
                      <option key={st} value={st}>{st}</option>
                    ))}
                  </select>
                  <select aria-label="Sort referrals" value={referralSort} onChange={(e) => setReferralSort(e.target.value as 'nudge-first' | 'recent' | 'company')} className="w-full min-h-[44px] px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900">
                    <option value="nudge-first">Sort: Nudge Due First</option>
                    <option value="recent">Sort: Recent Contact</option>
                    <option value="company">Sort: Company (A–Z)</option>
                  </select>
                </div>
              )}
              <div className="flex items-center justify-between gap-2 pt-1 text-xs text-slate-500">
                <span>
                  Showing {visibleReferrals.length} of {referrals.length}
                  {referralsCollapseApplies && !showAllReferrals && filteredReferrals.length > visibleReferrals.length ? ' — last 7 days' : ''}
                </span>
                {referralsCollapseApplies && filteredReferrals.length > recentReferrals.length && (
                  <button
                    type="button"
                    onClick={() => {
                      if (showAllReferrals) setRefExpandedCount(60);
                      setShowAllReferrals((prev) => !prev);
                    }}
                    className="shrink-0 inline-flex items-center gap-1 px-3 py-2 rounded-full text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 min-h-[36px]"
                  >
                    {showAllReferrals ? (
                      <>Show last 7 days <ChevronUp className="w-3.5 h-3.5" /></>
                    ) : (
                      <>Show all {filteredReferrals.length - recentReferrals.length} <ChevronDown className="w-3.5 h-3.5" /></>
                    )}
                  </button>
                )}
              </div>
            </section>

            {filteredReferrals.length === 0 ? (
              <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-6 text-center">
                <Users className="w-10 h-10 text-indigo-600 mx-auto mb-3 opacity-80" />
                <h3 className="text-base font-bold text-slate-900">No referral contacts yet</h3>
                <p className="text-sm text-slate-500 mt-1 mb-5">
                  Add engineers or recruiters who can refer you. Contacts stuck 3+ days trigger a nudge alert.
                </p>
                <button type="button" onClick={openAddReferralModal} className="px-4 py-3 rounded-xl text-sm font-bold bg-indigo-600 text-white min-h-[48px]">
                  + Add referral contact
                </button>
              </div>
            ) : visibleReferrals.length === 0 ? (
              <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-6 text-center">
                <p className="text-sm text-slate-600">
                  No referral contacts touched in the last 7 days. {hiddenReferralsCount} older contact(s) are hidden.
                </p>
                <button type="button" onClick={() => setShowAllReferrals(true)} className="mt-3 inline-flex items-center gap-1 px-4 py-3 rounded-xl text-sm font-bold bg-indigo-600 text-white min-h-[48px]">
                  Show all {hiddenReferralsCount} <ChevronDown className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {visibleReferrals.map((ref) => {
                  const stage = ref.stage || ref.status;
                  const days = getDaysSince(ref.dateLastContact);
                  const nudge = isReferralNudgeDue(ref);
                  return (
                    <article key={ref.id} className={`bg-white rounded-2xl border p-4 shadow-sm ${nudge ? 'border-amber-300' : 'border-slate-200'}`}>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="text-[17px] font-bold text-slate-900 leading-snug break-words">{ref.name}</h3>
                            {nudge && (
                              <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-700 border border-amber-200">
                                🔔 Nudge due ({days}d)
                              </span>
                            )}
                          </div>
                          <div className="text-sm text-slate-600 mt-0.5">
                            <strong className="text-indigo-700">{ref.company}</strong> · {ref.role}
                          </div>
                        </div>
                        <span className="shrink-0 px-2.5 py-1 rounded-full text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                          {stage}
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 mt-2">
                        Last contact: {formatReadableDate(ref.dateLastContact)} ({days}d ago)
                      </div>
                      <div className="flex gap-1.5 overflow-x-auto no-scrollbar mt-3 -mx-1 px-1 pb-0.5">
                        {REFERRAL_STAGES.map((st) => (
                          <button
                            key={st}
                            type="button"
                            onClick={() => handleQuickReferralStage(ref.id, st, false)}
                            className={`shrink-0 min-h-[36px] px-3 rounded-full text-xs font-semibold border ${stage === st ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-600 border-slate-200'}`}
                          >
                            {st}
                          </button>
                        ))}
                      </div>
                      {ref.notes && (
                        <p className="text-xs text-slate-600 bg-slate-50 border-l-2 border-indigo-500 pl-2.5 py-1.5 mt-3 line-clamp-2">
                          {ref.notes}
                        </p>
                      )}
                      <div className="flex items-center justify-between gap-2 pt-3 mt-3 border-t border-slate-100 text-xs">
                        {ref.contactLink ? (
                          <a href={ref.contactLink} target="_blank" rel="noopener noreferrer" className="text-indigo-700 font-semibold min-h-[36px] inline-flex items-center">
                            Profile ↗
                          </a>
                        ) : (
                          <span className="text-slate-400">No link</span>
                        )}
                        <div className="flex items-center gap-1.5">
                          {nudge && (
                            <button type="button" onClick={() => handleQuickReferralStage(ref.id, stage, true)} className="px-3 py-2 rounded-lg bg-amber-100 text-amber-700 font-semibold min-h-[36px]">
                              Log nudge today
                            </button>
                          )}
                          <button type="button" onClick={() => openEditReferralModal(ref)} className="px-3 py-2 rounded-lg bg-slate-100 text-slate-800 font-semibold min-h-[36px]">
                            Edit
                          </button>
                          <button type="button" onClick={() => handleDeleteReferral(ref.id)} aria-label="Delete referral" className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-rose-50 text-rose-700 border border-rose-200">
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
            {showAllReferrals &&
              referralsCollapseApplies &&
              olderReferrals.length > refExpandedCount && (
                <button
                  type="button"
                  onClick={() => setRefExpandedCount((c) => c + 60)}
                  className="mt-4 w-full py-3 rounded-xl bg-slate-100 hover:bg-emerald-800/15 text-emerald-800 text-sm font-semibold border border-slate-200"
                >
                  Show 60 more · {olderReferrals.length - refExpandedCount} left
                </button>
              )}
          </main>
        )}

        {/* ==================== MOBILE TAB: API / SCHEMA ==================== */}
        {activeTab === 'schema' && (
          <main className="px-4 pt-4 space-y-4">
            <section className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-bold text-slate-900">Import JSON schema</h2>
                <button
                  type="button"
                  onClick={() => { setImportMode('import'); setImportJsonText(''); setImportModalOpen(true); }}
                  className="shrink-0 px-3 py-2 rounded-full text-xs font-bold bg-indigo-600 text-white min-h-[40px]"
                >
                  Import
                </button>
              </div>
              <p className="text-sm text-slate-600">
                Paste either a top-level array of <code className="text-indigo-700">applications</code> OR a full object with <code className="text-indigo-700">applications</code>, <code className="text-indigo-700">referrals</code> and <code className="text-indigo-700">assessments</code>.
              </p>
              <pre className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-[11px] font-mono text-slate-800 overflow-x-auto">
{`{
  "applications": [
    {
      "company": "string (required)",
      "role": "string (required)",
      "location": "string (default: 'Bengaluru')",
      "workType": "'On-site' | 'Hybrid' | 'Remote'",
      "platform": "'Naukri' | 'Indeed' | 'LinkedIn' | 'Referral' | 'Company site' | 'Instahyre' | 'Wellfound' | 'Other'",
      "dateApplied": "YYYY-MM-DD (required)",
      "status": "'Applied' | 'Assessment' | 'Interview' | 'Offer' | 'Rejected' | 'Withdrawn'",
      "link": "https://... (optional)",
      "salary": "string (optional)",
      "notes": "string (optional)",
      "prepNotes": "string (optional)"
    }
  ],
  "referrals": [
    {
      "name": "string (required)",
      "company": "string (required)",
      "role": "string (required)",
      "stage": "'Invited' | 'Accepted' | 'Referred' | 'HR Contacted' | 'Closed'",
      "dateLastContact": "YYYY-MM-DD (optional, defaults to today)",
      "contactLink": "https://... (optional)",
      "notes": "string (optional)"
    }
  ],
  "assessments": [
    {
      "title": "string (required)",
      "company": "string (required)",
      "deadline": "YYYY-MM-DDTHH:mm (required, local time)",
      "type": "'Assessment' | 'Take-home' | 'Interview' | 'Follow-up'",
      "link": "https://... (optional)",
      "done": false
    }
  ]
}`}
              </pre>
            </section>
            <section className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-3">
              <h2 className="font-bold text-slate-900">REST API endpoints</h2>
              <div className="space-y-2">
                {MOBILE_API_ROWS.map((row) => (
                  <div key={`${row.method} ${row.endpoint}`} className="rounded-xl border border-slate-200 p-3">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={`px-2 py-0.5 rounded text-[11px] font-bold ${METHOD_CHIP[row.method]}`}>{row.method}</span>
                      <code className="text-xs font-mono text-slate-800 break-all">{row.endpoint}</code>
                    </div>
                    <p className="text-xs text-slate-500 mt-1.5">{row.desc}</p>
                  </div>
                ))}
              </div>
              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => { setImportMode('import'); setImportJsonText(''); setImportModalOpen(true); }}
                  className="flex-1 min-h-[44px] rounded-xl text-sm font-bold bg-indigo-600 text-white"
                >
                  Import JSON
                </button>
                <button
                  type="button"
                  onClick={handleExportJson}
                  className="flex-1 min-h-[44px] rounded-xl text-sm font-bold bg-slate-100 text-slate-800 border border-slate-200"
                >
                  Export JSON
                </button>
              </div>
            </section>
          </main>
        )}

        {/* Bottom navigation (mobile) — reference pattern: fixed bottom tab
            bar, aria-selected tabs, arrow-key cycling. */}
        <nav
          className="fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur border-t border-slate-200"
          style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
          onKeyDown={onTabKeyDown}
        >
          <div className="grid grid-cols-4" role="tablist" aria-label="Screens">
            <button
              type="button"
              role="tab"
              data-tab="applications"
              aria-selected={selectedTab === 'applications'}
              onClick={() => setActiveTab('applications')}
              className={`flex flex-col items-center justify-center gap-0.5 py-2 min-h-[56px] border-t-2 ${selectedTab === 'applications' ? 'text-emerald-600 border-emerald-600' : 'text-slate-500 border-transparent'}`}
            >
              <Briefcase className="w-5 h-5" />
              <span className="text-[11px] font-semibold flex items-center gap-1">
                Applications
                <span className="px-1.5 py-px rounded-full bg-slate-100 text-slate-600 text-[10px] font-bold">{applications.length}</span>
              </span>
            </button>
            <button
              type="button"
              role="tab"
              data-tab="referrals"
              aria-selected={selectedTab === 'referrals'}
              onClick={() => setActiveTab('referrals')}
              className={`flex flex-col items-center justify-center gap-0.5 py-2 min-h-[56px] border-t-2 ${selectedTab === 'referrals' ? 'text-emerald-600 border-emerald-600' : 'text-slate-500 border-transparent'}`}
            >
              <span className="relative">
                <Users className="w-5 h-5" />
                {referralNudgeCount > 0 && (
                  <span className="absolute -top-1.5 -right-2 min-w-[16px] h-4 px-1 rounded-full bg-amber-500 text-white text-[9px] font-bold flex items-center justify-center">{referralNudgeCount}</span>
                )}
              </span>
              <span className="text-[11px] font-semibold flex items-center gap-1">
                Referrals
                <span className="px-1.5 py-px rounded-full bg-slate-100 text-slate-600 text-[10px] font-bold">{referrals.length}</span>
              </span>
            </button>
            <button
              type="button"
              role="tab"
              data-tab="walkins"
              aria-selected={selectedTab === 'walkins'}
              onClick={() => setShowWalkins(true)}
              className={`flex flex-col items-center justify-center gap-0.5 py-2 min-h-[56px] border-t-2 ${selectedTab === 'walkins' ? 'text-emerald-600 border-emerald-600' : 'text-slate-500 border-transparent'}`}
            >
              <MapPin className="w-5 h-5" />
              <span className="text-[11px] font-semibold flex items-center gap-1">
                Walk-ins
                <span className="px-1.5 py-px rounded-full bg-slate-100 text-slate-600 text-[10px] font-bold">{sortedWalkins.length}</span>
              </span>
            </button>
            <button
              type="button"
              role="tab"
              data-tab="schema"
              aria-selected={selectedTab === 'schema'}
              onClick={() => setActiveTab('schema')}
              className={`flex flex-col items-center justify-center gap-0.5 py-2 min-h-[56px] border-t-2 ${selectedTab === 'schema' ? 'text-emerald-600 border-emerald-600' : 'text-slate-500 border-transparent'}`}
            >
              <Server className="w-5 h-5" />
              <span className="text-[11px] font-semibold">API</span>
            </button>
          </div>
        </nav>

        {/* Floating Add action (mobile, current tab) */}
        {activeTab !== 'schema' && (
          <button
            type="button"
            onClick={() => {
              if (activeTab === 'referrals') openAddReferralModal();
              else openAddApplicationModal();
            }}
            aria-label={activeTab === 'referrals' ? 'Add referral' : 'Add application'}
            className="fixed bottom-[76px] right-4 z-40 w-14 h-14 rounded-full bg-indigo-600 text-white shadow-lg shadow-indigo-600/30 flex items-center justify-center"
          >
            <Plus className="w-6 h-6" />
          </button>
        )}
      </div>
        {/* ==================== WALK-INS NEAR ME (full-screen view) ==================== */}
        {showWalkins && (
          <div className="fixed inset-0 z-50 overflow-y-auto bg-[#F1F3EF] md:bg-stone-50">
            <div className="max-w-3xl mx-auto px-4 pt-4 pb-28 md:pt-6 md:pb-8">
              <div className="flex items-center gap-3 mb-4">
                <button
                  type="button"
                  onClick={() => setShowWalkins(false)}
                  className="flex items-center gap-1 px-3 py-2 rounded-xl bg-white border border-slate-200 text-sm font-bold text-slate-700 min-h-[44px] shadow-sm"
                >
                  <ArrowLeft className="w-4 h-4" />
                  Back
                </button>
                <div className="min-w-0 flex-1">
                  <h2 className="font-bold text-slate-900 leading-tight">Walk-ins near me</h2>
                  <p className="text-xs text-slate-500 leading-tight">
                    Walk-in drives all over India · {sortedWalkins.length} {sortedWalkins.length === 1 ? 'drive' : 'drives'} · Bengaluru first
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => refreshWalkins(true)}
                  disabled={walkinsRefreshing}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 text-white text-sm font-bold min-h-[44px] shadow-sm disabled:opacity-60 shrink-0"
                >
                  <RefreshCw className={`w-4 h-4 ${walkinsRefreshing ? 'animate-spin' : ''}`} />
                  {walkinsRefreshing ? 'Searching…' : 'Reload'}
                </button>
              </div>
              {walkinsLiveAtMs !== null && (
                <p className="text-xs text-slate-500 mb-3">
                  <span className="inline-block w-2 h-2 rounded-full bg-emerald-500 mr-1.5 align-middle" aria-hidden="true" />
                  Live · updated {nowTick - walkinsLiveAtMs < 60000 ? 'just now' : formatTime12Hour(walkinsLiveAtMs)}
                  {walkinsRefreshing ? ' · updating…' : ''}
                  {walkinsFeedsChecked > 0 ? ` · ${walkinsFeedsOk}/${walkinsFeedsChecked} feeds ok` : ''}
                  {walkinsKeptFromEarlier > 0 ? ` · ${walkinsKeptFromEarlier} kept from earlier` : ''}
                  {liveWalkins.length > 0
                    ? ` · ${liveWalkins.length} new ${liveWalkins.length === 1 ? 'drive' : 'drives'} from the feeds`
                    : ' · no new drives from the feeds'}
                </p>
              )}
              {walkinsRefreshing && walkinsLiveAtMs === null && (
                <p className="text-xs text-slate-500 mb-3">Searching the feeds live…</p>
              )}
              {walkinsRefreshError && (
                <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-xl px-3 py-2 mb-3">{walkinsRefreshError}</p>
              )}

              {/* ==================== COMPANIES NEAR ME ==================== */}
              {/* Location-based: takes the user's location, finds companies near
                  them, checks each for openings (ATS board + feed mentions).
                  Collapsible bar: tap "Near me" (or the arrow) to open it;
                  it shows ONLY the nearby companies — the farther ones are
                  not useful here, so they are not listed. */}
              <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm mb-4">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => nearFetched && setNearExpanded(!nearExpanded)}
                    className="min-w-0 text-left flex items-center gap-2 flex-1"
                  >
                    <span className="min-w-0">
                      <h3 className="font-bold text-slate-900 leading-tight">Companies near me</h3>
                      <p className="text-xs text-slate-500 leading-tight">
                        {nearFetched && userLoc
                          ? `Around ${userLoc.city || 'your location'} · ${nearCompanies.length} near you`
                          : 'Find companies near you and check each for openings'}
                      </p>
                    </span>
                    {nearFetched && (
                      nearExpanded ? <ChevronUp className="w-5 h-5 text-slate-500 shrink-0" /> : <ChevronDown className="w-5 h-5 text-slate-500 shrink-0" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={findCompaniesNearMe}
                    disabled={nearLoading}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-600 text-white text-sm font-bold min-h-[44px] shadow-sm disabled:opacity-60 shrink-0"
                  >
                    <Navigation className="w-4 h-4" />
                    {nearLoading ? 'Locating…' : nearFetched ? 'Refresh' : 'Near me'}
                  </button>
                </div>
                {nearError && (
                  <div className="mt-3">
                    <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-xl px-3 py-2">{nearError}</p>
                    <button
                      type="button"
                      onClick={useBengaluruForNear}
                      disabled={nearLoading}
                      className="mt-2 px-3 py-2 rounded-xl bg-slate-900 text-white text-sm font-bold disabled:opacity-60"
                    >
                      Use Bengaluru (Marathahalli) instead
                    </button>
                  </div>
                )}
                {/* Search animation while the nearby-companies search runs. */}
                {nearLoading && nearExpanded && (
                  <div className="mt-4 flex flex-col items-center py-6">
                    <div className="relative w-16 h-16">
                      <span className="absolute inset-0 rounded-full bg-indigo-200 animate-ping" />
                      <span className="absolute inset-2 rounded-full bg-indigo-300 animate-ping" style={{ animationDelay: '0.4s' }} />
                      <span className="relative flex items-center justify-center w-16 h-16 rounded-full bg-indigo-600 text-white">
                        <Navigation className="w-7 h-7" />
                      </span>
                    </div>
                    <p className="text-sm font-bold text-slate-700 mt-4">Searching for companies near you…</p>
                    <p className="text-xs text-slate-500 mt-1">Checking each company for openings</p>
                  </div>
                )}
                {nearFetched && !nearLoading && nearExpanded && nearCompanies.length === 0 && (
                  <p className="text-sm text-slate-500 mt-3">No openings available near you right now — check back later.</p>
                )}
                {nearFetched && nearExpanded && nearCompanies.length > 0 && (
                  <div className="mt-3 space-y-2">
                    <p className="text-xs font-bold text-emerald-700 uppercase tracking-wide">Near you</p>
                    {nearCompanies.map((c) => (
                      <article key={c.name} className="border border-slate-200 rounded-xl p-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h4 className="font-bold text-slate-900 leading-tight">{c.name}</h4>
                            <p className="text-xs text-slate-500 mt-0.5">
                              {c.city || 'Location unknown'}{c.distanceKm != null ? ` · ${c.distanceKm} km away` : ''}
                            </p>
                          </div>
                          {c.hasOpenings && (
                            <span className="shrink-0 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-xs font-bold">
                              {c.openingCount > 0 ? `${c.openingCount} opening${c.openingCount === 1 ? '' : 's'}` : 'Hiring signal'}
                            </span>
                          )}
                        </div>
                        {c.openings.length > 0 ? (
                          <div className="mt-2 space-y-1">
                            {c.openings.map((o, oi) => (
                              <a key={oi} href={o.url} target="_blank" rel="noreferrer" className="flex items-center justify-between gap-2 text-sm text-slate-700 hover:text-slate-900">
                                <span className="min-w-0 truncate">{o.title}{o.fresherFriendly ? ' · Fresher-friendly' : ''}{o.inUserCity ? ' · In your city' : ''}</span>
                                <ExternalLink className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                              </a>
                            ))}
                          </div>
                        ) : c.feedMention ? (
                          <p className="text-sm text-slate-600 mt-2">Mentioned in a recent walk-in post: {c.feedMention.latest}</p>
                        ) : (
                          <p className="text-sm text-slate-500 mt-2">No openings found — check the careers page.</p>
                        )}
                        <a href={c.careersUrl} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-indigo-50 text-indigo-700 text-sm font-bold min-h-[44px]">
                          Careers page <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      </article>
                    ))}
                  </div>
                )}
              </div>

              {/* Paper-plane loading animation (built in-house): the plane
                  flies a straight rising route left-to-right (no circling)
                  while the live feed search runs. */}
              {walkinsRefreshing && (
                <div className="flex flex-col items-center py-8 bg-white border border-slate-200 rounded-2xl mb-4 shadow-sm overflow-hidden">
                  <div className="relative w-56 h-24">
                    <svg viewBox="0 0 210 90" className="w-full h-full" aria-hidden="true">
                      {/* Flight route — dotted, dashes flowing toward the destination */}
                      <path d="M 10 68 Q 105 22 200 46" fill="none" stroke="#c7d2fe" strokeWidth="2" strokeDasharray="1 9" strokeLinecap="round">
                        <animate attributeName="stroke-dashoffset" from="0" to="-10" dur="0.8s" repeatCount="indefinite" />
                      </path>
                      {/* Destination beacon */}
                      <circle cx="200" cy="46" r="9" fill="#e0e7ff" />
                      <circle cx="200" cy="46" r="3.5" fill="#4f46e5">
                        <animate attributeName="r" values="3;4.5;3" dur="1.6s" repeatCount="indefinite" />
                        <animate attributeName="opacity" values="1;0.55;1" dur="1.6s" repeatCount="indefinite" />
                      </circle>
                      {/* Drifting cloud dots */}
                      <circle cx="52" cy="26" r="3" fill="#a5b4fc">
                        <animate attributeName="opacity" values="0.3;0.85;0.3" dur="2.4s" repeatCount="indefinite" />
                      </circle>
                      <circle cx="150" cy="66" r="2.5" fill="#a5b4fc">
                        <animate attributeName="opacity" values="0.85;0.3;0.85" dur="2.4s" begin="0.8s" repeatCount="indefinite" />
                      </circle>
                      {/* Paper plane — flies the route left-to-right, nose first,
                          fading in at take-off and out at landing, then loops */}
                      <g opacity="0">
                        <animate attributeName="opacity" values="0;1;1;0" keyTimes="0;0.12;0.86;1" dur="2.8s" repeatCount="indefinite" />
                        <animateMotion dur="2.8s" repeatCount="indefinite" rotate="auto" path="M 10 68 Q 105 22 200 46" />
                        <g transform="translate(-22,-11)">
                          <path d="M 2 3 L 44 11 L 2 19 L 14 11 Z" fill="#ffffff" stroke="#6366f1" strokeWidth="1.2" strokeLinejoin="round" />
                          <path d="M 14 11 L 44 11 L 2 19 Z" fill="#e0e7ff" stroke="#6366f1" strokeWidth="1.2" strokeLinejoin="round" />
                        </g>
                      </g>
                    </svg>
                  </div>
                  <p className="text-sm font-bold text-slate-700 mt-4">Searching for walk-in drives across India…</p>
                  <p className="text-xs text-slate-500 mt-1">Checking Bengaluru, Hyderabad, Chennai and more</p>
                </div>
              )}

              {/* Walk-in filters: city (All / Chennai / Bengaluru) and date
                  (Today / This Week / All). Counts are derived from the
                  merged list, so they always match what the list can show. */}
              <div className="flex flex-wrap items-center gap-2 mb-4">
                {(['ALL', 'Chennai', 'Bengaluru'] as const).map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setWalkinCityFilter(c)}
                    className={`px-3 py-1.5 rounded-full text-xs font-bold min-h-[36px] ${
                      walkinCityFilter === c
                        ? 'bg-emerald-600 text-white'
                        : 'bg-white border border-slate-200 text-slate-700'
                    }`}
                  >
                    {c === 'ALL' ? 'All cities' : c} · {walkinCityCounts[c]}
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
                    {d === 'TODAY' ? 'Today' : d === 'THIS_WEEK' ? 'This Week' : 'All dates'} · {walkinDateCounts[d]}
                  </button>
                ))}
              </div>

              {sortedWalkins.length === 0 ? (
                <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-6 text-center">
                  <MapPin className="w-10 h-10 text-emerald-600 mx-auto mb-3 opacity-80" />
                  <h3 className="text-base font-bold text-slate-900">No walk-ins near you right now</h3>
                  <p className="text-sm text-slate-500 mt-1.5">
                    The engines scan companies daily — or tap Reload above to search the walk-in feeds live right now.
                  </p>
                </div>
              ) : filteredWalkins.length === 0 ? (
                <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-6 text-center">
                  <MapPin className="w-10 h-10 text-emerald-600 mx-auto mb-3 opacity-80" />
                  <h3 className="text-base font-bold text-slate-900">No drives match these filters</h3>
                  <p className="text-sm text-slate-500 mt-1.5">
                    {sortedWalkins.length} {sortedWalkins.length === 1 ? 'drive' : 'drives'} available — try a different city or date.
                  </p>
                  <button
                    type="button"
                    onClick={() => { setWalkinCityFilter('ALL'); setWalkinDateFilter('ALL'); }}
                    className="mt-3 px-3 py-2 rounded-xl bg-emerald-600 text-white text-sm font-bold"
                  >
                    Clear filters
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredWalkins.map((w, i) => (
                    <article key={`${w.company}-${w.date}-${i}`} className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="font-bold text-slate-900 leading-tight">{w.company}</h3>
                          <p className="text-sm text-slate-700 mt-0.5">{w.role}</p>
                        </div>
                        <div className="shrink-0 flex flex-col items-end gap-1">
                          {w.live && (
                            <span className="px-2 py-0.5 rounded-full bg-sky-100 text-sky-700 text-xs font-bold">Live</span>
                          )}
                          {w.seeded && (
                            <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 text-xs font-bold">Sample</span>
                          )}
                          {w.roundup && (
                            <span className="px-2 py-0.5 rounded-full bg-violet-100 text-violet-700 text-xs font-bold">Roundup</span>
                          )}
                          <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-xs font-bold">
                            {formatReadableDate(w.date)}
                          </span>
                        </div>
                      </div>
                      <div className="mt-3 space-y-1.5 text-sm text-slate-600">
                        <p className="flex items-start gap-2">
                          <Calendar className="w-4 h-4 shrink-0 mt-0.5 text-slate-400" />
                          <span>{formatReadableDate(w.date)}{w.time ? ` · ${w.time}` : ''}</span>
                        </p>
                        {w.venue && (
                          <p className="flex items-start gap-2">
                            <MapPin className="w-4 h-4 shrink-0 mt-0.5 text-slate-400" />
                            <span>{w.venue}{w.city ? `, ${w.city}` : ''}</span>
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
                            <span className="font-semibold text-slate-700">Eligibility: </span>
                            {w.eligibility}
                          </p>
                        )}
                        {w.mustBring && (
                          <p>
                            <span className="font-semibold text-slate-700">Bring: </span>
                            {w.mustBring}
                          </p>
                        )}
                        <p className="text-xs text-slate-400">Source: {w.source}</p>
                      </div>
                      {/* Attendance status — one tap sets it, saved per user. */}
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
                      {w.city.trim() && !['bengaluru', 'remote'].includes(w.city.trim().toLowerCase()) && (
                        <p className="mt-3 px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-sm font-semibold">
                          Travel needed — {w.city} is outside Bengaluru. In-person attendance is your decision; travel is never booked for you.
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
          </div>
        )}

      {/* ==================== MODAL 1: ADD / EDIT APPLICATION ==================== */}
      {appModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-stone-300 rounded-2xl w-full max-w-2xl my-auto overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between px-5 py-4 bg-stone-200/80 border-b border-stone-300">
              <h2 className="text-base font-bold text-stone-900">
                {editingAppId ? 'Edit Application & Prep Notes' : 'Add Real Application'}
              </h2>
              <button
                type="button"
                onClick={() => setAppModalOpen(false)}
                className="text-stone-500 hover:text-stone-900 p-2 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={handleSaveApplication}
              className="p-5 space-y-4 max-h-[82vh] overflow-y-auto"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-stone-600 mb-1">
                    Company Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={appForm.company}
                    onChange={(e) =>
                      setAppForm({ ...appForm, company: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg bg-stone-50 border border-stone-200 text-sm text-stone-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-600 mb-1">
                    Role Title *
                  </label>
                  <input
                    type="text"
                    required
                    value={appForm.role}
                    onChange={(e) => setAppForm({ ...appForm, role: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg bg-stone-50 border border-stone-200 text-sm text-stone-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-600 mb-1">
                    Location *
                  </label>
                  <input
                    type="text"
                    required
                    value={appForm.location}
                    onChange={(e) =>
                      setAppForm({ ...appForm, location: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg bg-stone-50 border border-stone-200 text-sm text-stone-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-600 mb-1">
                    Work Type *
                  </label>
                  <select
                    value={appForm.workType}
                    onChange={(e) =>
                      setAppForm({ ...appForm, workType: e.target.value as WorkType })
                    }
                    className="w-full px-3 py-2 rounded-lg bg-stone-50 border border-stone-200 text-sm text-stone-900"
                  >
                    {WORK_TYPES.map((w) => (
                      <option key={w} value={w}>
                        {w}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-600 mb-1">
                    Platform *
                  </label>
                  <select
                    value={appForm.platform}
                    onChange={(e) =>
                      setAppForm({
                        ...appForm,
                        platform: e.target.value as PlatformType,
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg bg-stone-50 border border-stone-200 text-sm text-stone-900"
                  >
                    {PLATFORMS.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-600 mb-1">
                    Status *
                  </label>
                  <select
                    value={appForm.status}
                    onChange={(e) =>
                      setAppForm({
                        ...appForm,
                        status: e.target.value as ApplicationStatus,
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg bg-stone-50 border border-stone-200 text-sm text-stone-900"
                  >
                    {ALL_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-600 mb-1">
                    Date Applied *
                  </label>
                  <input
                    type="date"
                    required
                    value={appForm.dateApplied}
                    onChange={(e) =>
                      setAppForm({ ...appForm, dateApplied: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg bg-stone-50 border border-stone-200 text-sm text-stone-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-600 mb-1">
                    Salary / CTC (if known)
                  </label>
                  <input
                    type="text"
                    value={appForm.salary}
                    onChange={(e) =>
                      setAppForm({ ...appForm, salary: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg bg-stone-50 border border-stone-200 text-sm text-stone-900"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-600 mb-1">
                  Application Link
                </label>
                <input
                  type="url"
                  value={appForm.link}
                  onChange={(e) => setAppForm({ ...appForm, link: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg bg-stone-50 border border-stone-200 text-sm text-stone-900"
                />
              </div>

              {/* Optional Next Step + Deadline inside Application */}
              <div className="p-3.5 rounded-xl bg-sky-50/20 border border-sky-600/30 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-sky-700">
                    Next Step + Deadline (Optional)
                  </span>
                  <label className="inline-flex items-center gap-1.5 text-xs text-stone-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={appForm.nextStepDone}
                      onChange={(e) =>
                        setAppForm({ ...appForm, nextStepDone: e.target.checked })
                      }
                    />
                    Mark Done
                  </label>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <select
                    value={appForm.nextStepType}
                    onChange={(e) =>
                      setAppForm({
                        ...appForm,
                        nextStepType: e.target.value as AssessmentType | '',
                      })
                    }
                    className="px-2.5 py-1.5 rounded bg-stone-50 border border-stone-200 text-xs text-stone-900"
                  >
                    <option value="">None</option>
                    {ASSESSMENT_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                  <input
                    type="datetime-local"
                    value={appForm.nextStepDatetime}
                    onChange={(e) =>
                      setAppForm({ ...appForm, nextStepDatetime: e.target.value })
                    }
                    className="px-2.5 py-1.5 rounded bg-stone-50 border border-stone-200 text-xs text-stone-900"
                  />
                  <input
                    type="url"
                    placeholder="Assessment / Meet link"
                    value={appForm.nextStepLink}
                    onChange={(e) =>
                      setAppForm({ ...appForm, nextStepLink: e.target.value })
                    }
                    className="px-2.5 py-1.5 rounded bg-stone-50 border border-stone-200 text-xs text-stone-900"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-600 mb-1">
                  Notes
                </label>
                <textarea
                  rows={2}
                  value={appForm.notes}
                  onChange={(e) => setAppForm({ ...appForm, notes: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg bg-stone-50 border border-stone-200 text-sm text-stone-900"
                />
              </div>

              {/* Interview Prep Notes */}
              <div className="p-3.5 rounded-xl bg-purple-50/20 border border-purple-700/30 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-purple-800">
                    Interview Prep Notes
                  </span>
                  <div className="flex flex-wrap gap-1">
                    {Object.keys(PREP_SNIPPETS).map((k) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() =>
                          setAppForm((prev) => ({
                            ...prev,
                            prepNotes: prev.prepNotes
                              ? `${prev.prepNotes}\n${PREP_SNIPPETS[k]}`
                              : PREP_SNIPPETS[k],
                          }))
                        }
                        className="px-2 py-0.5 rounded text-[11px] font-semibold bg-purple-700/20 text-purple-800 hover:bg-purple-700/30"
                      >
                        + {k}
                      </button>
                    ))}
                  </div>
                </div>
                <textarea
                  rows={3}
                  value={appForm.prepNotes}
                  onChange={(e) =>
                    setAppForm({ ...appForm, prepNotes: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-lg bg-stone-50 border border-stone-200 text-xs text-stone-900"
                />
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-stone-200">
                {editingAppId ? (
                  <button
                    type="button"
                    onClick={() => handleDeleteApplication(editingAppId)}
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-600/20 text-rose-700"
                  >
                    Delete Application
                  </button>
                ) : (
                  <div />
                )}
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setAppModalOpen(false)}
                    className="px-4 py-2 rounded-lg text-xs font-semibold bg-stone-200 text-stone-600"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-lg text-xs font-bold bg-emerald-800 hover:bg-emerald-800 text-white"
                  >
                    Save Application
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL 2: ADD / EDIT ASSESSMENT DEADLINE ==================== */}
      {asmtModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-stone-300 rounded-2xl w-full max-w-lg my-auto max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between px-5 py-4 bg-stone-200/80 border-b border-stone-300">
              <h2 className="text-base font-bold text-stone-900">
                {editingAsmtId ? 'Edit Assessment / Deadline' : 'Add Assessment / Deadline'}
              </h2>
              <button
                type="button"
                onClick={() => setAsmtModalOpen(false)}
                className="text-stone-500 hover:text-stone-900 p-2 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveAssessment} className="p-5 space-y-3.5 overflow-y-auto min-h-0">
              <div>
                <label className="block text-xs font-semibold text-stone-600 mb-1">
                  Title *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g., HackerRank Coding OA / Technical Round 1"
                  value={asmtForm.title}
                  onChange={(e) =>
                    setAsmtForm({ ...asmtForm, title: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-lg bg-stone-50 border border-stone-200 text-sm text-stone-900"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-stone-600 mb-1">
                    Company *
                  </label>
                  <input
                    type="text"
                    required
                    value={asmtForm.company}
                    onChange={(e) =>
                      setAsmtForm({ ...asmtForm, company: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg bg-stone-50 border border-stone-200 text-sm text-stone-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-600 mb-1">
                    Type *
                  </label>
                  <select
                    value={asmtForm.type}
                    onChange={(e) =>
                      setAsmtForm({
                        ...asmtForm,
                        type: e.target.value as AssessmentType,
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg bg-stone-50 border border-stone-200 text-sm text-stone-900"
                  >
                    {ASSESSMENT_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-stone-600 mb-1">
                  Deadline Date &amp; Time *
                </label>
                <input
                  type="datetime-local"
                  required
                  value={asmtForm.deadline}
                  onChange={(e) =>
                    setAsmtForm({ ...asmtForm, deadline: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-lg bg-stone-50 border border-stone-200 text-sm text-stone-900"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-stone-600 mb-1">
                  Link (Optional)
                </label>
                <input
                  type="url"
                  value={asmtForm.link}
                  onChange={(e) =>
                    setAsmtForm({ ...asmtForm, link: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-lg bg-stone-50 border border-stone-200 text-sm text-stone-900"
                />
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-stone-200">
                {editingAsmtId ? (
                  <button
                    type="button"
                    onClick={() => handleDeleteAssessment(editingAsmtId)}
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-600/20 text-rose-700"
                  >
                    Delete
                  </button>
                ) : (
                  <div />
                )}
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setAsmtModalOpen(false)}
                    className="px-4 py-2 rounded-lg text-xs font-semibold bg-stone-200 text-stone-600"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-lg text-xs font-bold bg-emerald-800 hover:bg-emerald-800 text-white"
                  >
                    Save Deadline
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL 3: ADD / EDIT REFERRAL ==================== */}
      {referralModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-stone-300 rounded-2xl w-full max-w-lg my-auto max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between px-5 py-4 bg-stone-200/80 border-b border-stone-300">
              <h2 className="text-base font-bold text-stone-900">
                {editingRefId ? 'Edit Referral Contact' : 'Add Referral Contact'}
              </h2>
              <button
                type="button"
                onClick={() => setReferralModalOpen(false)}
                className="text-stone-500 hover:text-stone-900 p-2 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveReferral} className="p-5 space-y-3.5 overflow-y-auto min-h-0">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-stone-600 mb-1">
                    Contact Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={refForm.name}
                    onChange={(e) =>
                      setRefForm({ ...refForm, name: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg bg-stone-50 border border-stone-200 text-sm text-stone-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-600 mb-1">
                    Company *
                  </label>
                  <input
                    type="text"
                    required
                    value={refForm.company}
                    onChange={(e) =>
                      setRefForm({ ...refForm, company: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg bg-stone-50 border border-stone-200 text-sm text-stone-900"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-stone-600 mb-1">
                  Role They Can Refer For *
                </label>
                <input
                  type="text"
                  required
                  value={refForm.role}
                  onChange={(e) => setRefForm({ ...refForm, role: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg bg-stone-50 border border-stone-200 text-sm text-stone-900"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-stone-600 mb-1">
                    Pipeline Stage *
                  </label>
                  <select
                    value={refForm.stage}
                    onChange={(e) =>
                      setRefForm({
                        ...refForm,
                        stage: e.target.value as ReferralStage,
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg bg-stone-50 border border-stone-200 text-sm text-stone-900"
                  >
                    {REFERRAL_STAGES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-600 mb-1">
                    Date of Last Contact *
                  </label>
                  <input
                    type="date"
                    required
                    value={refForm.dateLastContact}
                    onChange={(e) =>
                      setRefForm({ ...refForm, dateLastContact: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg bg-stone-50 border border-stone-200 text-sm text-stone-900"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-stone-600 mb-1">
                  LinkedIn / Contact Link
                </label>
                <input
                  type="url"
                  value={refForm.contactLink}
                  onChange={(e) =>
                    setRefForm({ ...refForm, contactLink: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-lg bg-stone-50 border border-stone-200 text-sm text-stone-900"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-stone-600 mb-1">
                  Notes
                </label>
                <textarea
                  rows={2}
                  value={refForm.notes}
                  onChange={(e) =>
                    setRefForm({ ...refForm, notes: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-lg bg-stone-50 border border-stone-200 text-sm text-stone-900"
                />
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-stone-200">
                {editingRefId ? (
                  <button
                    type="button"
                    onClick={() => handleDeleteReferral(editingRefId)}
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-600/20 text-rose-700"
                  >
                    Delete Contact
                  </button>
                ) : (
                  <div />
                )}
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setReferralModalOpen(false)}
                    className="px-4 py-2 rounded-lg text-xs font-semibold bg-stone-200 text-stone-600"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-lg text-xs font-bold bg-emerald-800 hover:bg-emerald-800 text-white"
                  >
                    Save Contact
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL 4: IMPORT / EXPORT JSON ==================== */}
      {importModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-stone-300 rounded-2xl w-full max-w-2xl my-auto max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between px-5 py-4 bg-stone-200/80 border-b border-stone-300">
              <h2 className="text-base font-bold text-stone-900">
                {importMode === 'export'
                  ? 'Export JSON Backup'
                  : 'Bulk Import Real Job-Hunt JSON Data'}
              </h2>
              <button
                type="button"
                onClick={() => setImportModalOpen(false)}
                className="text-stone-500 hover:text-stone-900 p-2 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-3.5 overflow-y-auto min-h-0">
              <p className="text-xs text-stone-600">
                Paste either a JSON array of applications OR an object with{' '}
                <code className="text-emerald-700">
                  {'{ "applications": [...], "referrals": [...], "assessments": [...] }'}
                </code>
                . Existing records are preserved and duplicates (same{' '}
                <strong>company + role + dateApplied</strong>) are skipped automatically.
              </p>

              <textarea
                rows={10}
                value={importJsonText}
                onChange={(e) => setImportJsonText(e.target.value)}
                placeholder='{"applications": [...], "referrals": [...], "assessments": [...]}'
                className="w-full p-3 rounded-xl bg-stone-50 border border-stone-200 text-xs font-mono text-stone-900"
              />

              <div className="flex items-center justify-between pt-2 border-t border-stone-200">
                <button
                  type="button"
                  onClick={() => {
                    try {
                      navigator.clipboard.writeText(importJsonText);
                      showToast('Copied JSON to clipboard.');
                    } catch {
                      showToast('Select and copy the JSON text.');
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-stone-200 text-stone-800"
                >
                  <Copy className="w-3.5 h-3.5" />
                  Copy JSON
                </button>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setImportModalOpen(false)}
                    className="px-4 py-2 rounded-lg text-xs font-semibold bg-stone-200 text-stone-600"
                  >
                    Close
                  </button>
                  {importMode === 'import' && (
                    <button
                      type="button"
                      onClick={handleBulkImportJson}
                      className="px-4 py-2 rounded-lg text-xs font-bold bg-emerald-800 hover:bg-emerald-800 text-white"
                    >
                      Import JSON Data
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toastMsg && (
        <div className="fixed bottom-24 md:bottom-5 right-5 left-5 sm:left-auto z-50 max-w-[calc(100vw-2.5rem)] bg-stone-200 border border-stone-300 border-l-4 border-l-emerald-800 text-stone-900 px-4 py-3 rounded-xl shadow-2xl text-sm">
          {toastMsg}
        </div>
      )}
    </div>
  );
}
