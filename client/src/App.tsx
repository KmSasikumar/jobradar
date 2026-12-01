import React, { useState, useEffect, useMemo, useCallback, useRef, useSyncExternalStore } from 'react';
import {
  ArrowLeft,
  Briefcase,
  Plus,
  Download,
  Upload,
  Clock,
  AlertTriangle,
  Search,
  Users,
  ExternalLink,
  Trash2,
  Edit3,
  Filter,
  Server,
  ChevronDown,
  ChevronUp,
  ChevronRight,
  LogOut,
  MapPin,
  Navigation,
  Sun,
  Moon,
  LayoutGrid,
  Table2,
  RotateCcw,
  X,
} from 'lucide-react';

import { JobRadarMark } from './components/JobRadarMark';
import { RadarHeroHud } from './components/RadarHeroHud';
import { DiscoverySearchField } from './components/DiscoverySearchField';
import { SchemaFieldTable } from './components/SchemaFieldTable';
import { AuthView } from './components/AuthView';
import { NearbyCompaniesTab, type QuickTrackPayload } from './components/tabs/NearbyCompaniesTab';
import { WalkinsTab } from './components/tabs/WalkinsTab';
import { ApplicationModal } from './components/modals/ApplicationModal';
import { AssessmentModal } from './components/modals/AssessmentModal';
import { ReferralModal } from './components/modals/ReferralModal';
import { ImportExportModal } from './components/modals/ImportExportModal';
import {
  ApplicationStatus,
  AssessmentItem,
  AssessmentType,
  CompletedStepRecord,
  DeadlineEval,
  ImportReport,
  JobApplication,
  NearbyCompany,
  NearbyOpening,
  NearbyScanJob,
  PlatformType,
  ReferralContact,
  ReferralStage,
  Walkin,
  WalkinScanJob,
  WalkinStatus,
  WorkType,
} from './types/jobradar';
import {
  ALL_STATUSES,
  API_BASE,
  API_TIMEOUT_MS,
  AUTH_TIMEOUT_MS,
  CACHE_KEY,
  PIPELINE_STAGES,
  PLATFORMS,
  REFERRAL_STAGES,
  WORK_TYPES,
} from './constants/jobradar';
import {
  evaluateDeadline,
  formatReadableDate,
  formatTime12Hour,
  getDaysSince,
  getLocalDateString,
  parseLocalDateMidnight,
} from './utils/dates';
import { getAppDupKey, getAsmtDupKey, getRefDupKey } from './utils/dedup';

export type {
  ApplicationStatus,
  AssessmentItem,
  AssessmentType,
  CompletedStepRecord,
  DeadlineEval,
  ImportReport,
  JobApplication,
  NearbyCompany,
  NearbyOpening,
  NearbyScanJob,
  PlatformType,
  ReferralContact,
  ReferralStage,
  Walkin,
  WalkinScanJob,
  WalkinStatus,
  WorkType,
};

const desktopLayoutQuery = '(min-width: 768px)';

function subscribeToLayout(onChange: () => void) {
  const query = window.matchMedia(desktopLayoutQuery);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

function usesDesktopLayout() {
  return window.matchMedia(desktopLayoutQuery).matches;
}

const trackerPageSize = 30;

function boundPage(page: number, total: number) {
  return Math.min(page, Math.max(0, Math.ceil(total / trackerPageSize) - 1));
}

function pageRows<T>(rows: T[], page: number) {
  const start = page * trackerPageSize;
  return rows.slice(start, start + trackerPageSize);
}

function TrackerPager({ label, total, page, onChange }: {
  label: string;
  total: number;
  page: number;
  onChange: (page: number) => void;
}) {
  if (total <= trackerPageSize) return null;
  const start = page * trackerPageSize;
  return (
    <nav aria-label={`${label} pages`} className="mt-4 flex flex-wrap items-center justify-between gap-2">
      <button type="button" className="jr-btn jr-btn-ghost" disabled={page === 0} onClick={() => onChange(page - 1)}>
        Previous
      </button>
      <span className="text-sm text-stone-600" aria-live="polite">
        {start + 1}–{Math.min(start + trackerPageSize, total)} of {total}
      </span>
      <button type="button" className="jr-btn jr-btn-ghost" disabled={start + trackerPageSize >= total} onClick={() => onChange(page + 1)}>
        Next
      </button>
    </nav>
  );
}

// ==================== MAIN COMPONENT ====================
export default function App() {
  const desktopLayout = useSyncExternalStore(subscribeToLayout, usesDesktopLayout);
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
  const [activeTab, setActiveTab] = useState<'applications' | 'referrals' | 'walkins' | 'nearby' | 'schema'>(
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
  // Mobile-only: whether each tab's collapsible Filters panel is open (phone layout).
  // Kept separate per tab — one shared flag opened the other tab's panel too.
  const [showAppFilters, setShowAppFilters] = useState<boolean>(false);
  const [showReferralFilters, setShowReferralFilters] = useState<boolean>(false);
  // Walk-ins near me: whether the full-screen Walk-ins view is open.
  // Companies near me: the city's company list is downloaded first, then every
  // company in it is scanned live (POST /api/companies/scan + polling).
  const [online, setOnline] = useState<boolean>(
    typeof navigator === 'undefined' ? true : navigator.onLine
  );
  const [nearbyCity, setNearbyCity] = useState<string>('');
  const [nearbyDirectoryCount, setNearbyDirectoryCount] = useState<number>(0);
  const [nearbyStatus, setNearbyStatus] = useState<
    'idle' | 'locating' | 'downloading' | 'scanning' | 'done' | 'error'
  >('idle');
  const [nearbyError, setNearbyError] = useState<string>('');
  const [nearbyJob, setNearbyJob] = useState<NearbyScanJob | null>(null);
  const [nearbyLastRun, setNearbyLastRun] = useState<number>(0);
  const [nearbyCities, setNearbyCities] = useState<
    Array<{ slug: string; city: string; count: number }>
  >([]);
  // A city the user picked by hand; retries and Scan now reuse it instead of
  // falling back to geolocation.
  const [nearbyPickedCity, setNearbyPickedCity] = useState<string>('');
  const [nearbyAllCities, setNearbyAllCities] = useState(false);
  const nearbyPollRef = useRef<number | null>(null);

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
  const [walkinScanStatus, setWalkinScanStatus] = useState<
    'idle' | 'locating' | 'scanning' | 'done' | 'error'
  >('idle');
  const [walkinJob, setWalkinJob] = useState<WalkinScanJob | null>(null);
  const [walkinCity, setWalkinCity] = useState<string>('');
  const walkinPollRef = useRef<number | null>(null);
  const walkinPollFailuresRef = useRef<number>(0);
  // Data-load failure banner: set when the live fetch fails (server down,
  // timeout) so the page shows a visible retry entry at the top instead of
  // failing silently on stale or empty data.
  const [dataLoadError, setDataLoadError] = useState<boolean>(false);
  // Per-drive walk-in status (Upcoming / Attended / Skipped / Missed),
  // stored per user in localStorage — the walk-ins list itself is shared.
  const [walkinStatuses, setWalkinStatuses] = useState<Record<string, WalkinStatus>>({});
  const [walkinCityFilter, setWalkinCityFilter] = useState<string>('ALL');
  const [walkinDateFilter, setWalkinDateFilter] = useState<'TODAY' | 'THIS_WEEK' | 'ALL'>('THIS_WEEK');
  // Companies near me state lives with the per-city scan (nearbyJob etc.).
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
  const [applicationPage, setApplicationPage] = useState(0);
  const [referralPage, setReferralPage] = useState(0);
  const [radarPage, setRadarPage] = useState(0);

  // Collapse back to the last 7 days whenever the filters change.
  useEffect(() => {
    setShowAllApplications(false);
    setApplicationPage(0);
  }, [searchQuery, filterStatus, filterPlatform, filterWorkType, filterDateFrom, filterDateTo, sortOrder]);
  useEffect(() => {
    setShowAllReferrals(false);
    setReferralPage(0);
  }, [referralSearch, referralStageFilter, referralSort]);

  // Modals State
  const [appModalOpen, setAppModalOpen] = useState<boolean>(false);
  const [editingAppId, setEditingAppId] = useState<string | null>(null);
  const [appForm, setAppForm] = useState({
    company: '',
    role: '',
    location: 'Bengaluru',
    workType: 'Hybrid' as WorkType | null,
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
  const [toastUndo, setToastUndo] = useState<{ label: string; onUndo: () => void } | null>(null);
  const [appViewMode, setAppViewMode] = useState<'cards' | 'table'>(() => {
    try {
      return localStorage.getItem('jobradar_app_view') === 'table' ? 'table' : 'cards';
    } catch {
      return 'cards';
    }
  });
  const [fabOpen, setFabOpen] = useState<boolean>(false);

  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try {
      const saved = localStorage.getItem('jobradar_theme');
      return saved === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem('jobradar_theme', theme);
    } catch {
      /* ignore storage errors */
    }
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((t) => (t === 'dark' ? 'light' : 'dark'));
  }, []);

  const showToast = useCallback((msg: string, undo?: { label: string; onUndo: () => void }) => {
    setToastMsg(msg);
    setToastUndo(undo ?? null);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem('jobradar_app_view', appViewMode);
    } catch {
      /* ignore */
    }
  }, [appViewMode]);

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
      if (res.status === 401 && token === localStorage.getItem('jobradar_token')) {
        localStorage.removeItem('jobradar_token');
        localStorage.removeItem('jobradar_user_id');
        setCurrentUser(null);
      }
      return res;
    } finally {
      clearTimeout(timer);
    }
  }, []);

  // B1 fix: distinguish server refusals (HTTP 4xx/5xx -> toast status) from
  // offline network errors (labeled "saved locally only") so offline != success.
  const mutate = useCallback(
    async <T,>(
      url: string,
      init: RequestInit,
      successMsg: string,
      offlineLabel: string
    ): Promise<{ ok: boolean; offline: boolean; data?: T }> => {
      try {
        const res = await apiFetch(url, init);
        if (!res.ok) {
          const errBody = await res.json().catch(() => ({}));
          showToast(
            `${errBody?.error || 'Server rejected request'} (HTTP ${res.status})`
          );
          return { ok: false, offline: false };
        }
        const data = (await res.json().catch(() => undefined)) as T;
        if (successMsg) showToast(successMsg);
        return { ok: true, offline: false, data };
      } catch {
        showToast(`${offlineLabel} — saved locally only (offline).`);
        return { ok: false, offline: true };
      }
    },
    [apiFetch, showToast]
  );

  useEffect(() => {
    if (!toastMsg) return;
    const t = setTimeout(() => {
      setToastMsg(null);
      setToastUndo(null);
    }, 5200);
    return () => clearTimeout(t);
  }, [toastMsg]);

  // Live countdown ticker every 15 seconds
  useEffect(() => {
    const updateClock = () => {
      if (!document.hidden) setNowTick(Date.now());
    };
    const id = setInterval(updateClock, 15000);
    document.addEventListener('visibilitychange', updateClock);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', updateClock);
    };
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

  // Initial fetch from Express REST API (with fallback to empty/cached state when previewed standalone)
  // v5 render-early: each list loads on its own and paints the moment it
  // arrives — a slow or failed list never holds the other two hostage, and
  // a failed list falls back to its own cached copy (never a blank page).
  // A failure anywhere sets dataLoadError, which shows the retry banner.
  const trackerLoad = useRef<{ token: string; promise: Promise<void> } | null>(null);
  const fetchFromBackend = useCallback(() => {
    const token = localStorage.getItem('jobradar_token');
    if (!token) return Promise.resolve();
    if (trackerLoad.current?.token === token) return trackerLoad.current.promise;
    const sessionIsCurrent = () => localStorage.getItem('jobradar_token') === token;
    const load = async () => {
      // Walk-ins are a shared list (not per-user); fetch them separately so a
      // missing endpoint never blocks the applications/referrals/assessments load.
      apiFetch(`${API_BASE}/walkins`)
        .then(async (r) => {
          if (r.ok) {
            const d = await r.json();
            if (sessionIsCurrent() && Array.isArray(d)) setWalkins(d);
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
            if (sessionIsCurrent()) setter(Array.isArray(data) ? data : []);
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
                if (sessionIsCurrent() && Array.isArray(cached)) setter(cached);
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

      if (!sessionIsCurrent()) return;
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
    };
    const promise = load().finally(() => {
      if (trackerLoad.current?.promise === promise) trackerLoad.current = null;
    });
    trackerLoad.current = { token, promise };
    return promise;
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
    if (!authChecked) return;
    if (currentUser) {
      fetchFromBackend();
    } else {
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
    let lastRefresh = Date.now();
    const refresh = () => {
      if (document.hidden || Date.now() - lastRefresh < 15000) return;
      lastRefresh = Date.now();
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
    // A reply is any employer response — progressed OR Rejected. The old
    // computation counted only progressed, so a tracker with rejections and
    // no interviews read 0.0%.
    const isResponded = (a: JobApplication) =>
      isProgressed(a) || a.status === 'Rejected';
    const respondedCount = applications.filter(isResponded).length;
    const rejectedCount = applications.filter(
      (a) => a.status === 'Rejected'
    ).length;
    const responseRate =
      total > 0 ? Math.round((respondedCount / total) * 1000) / 10 : 0;

    const priorWeekApps = applications.filter((a) => getDaysSince(a.dateApplied) >= 7);
    const priorResponded = priorWeekApps.filter(isResponded).length;
    const lastWeekRate =
      priorWeekApps.length > 0
        ? Math.round((priorResponded / priorWeekApps.length) * 1000) / 10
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
      respondedCount,
      rejectedCount,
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
      badgeTitle: 'No deadline set',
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

  // Hero HUD inputs, derived from the stats and deadline computations above.
  const dashboardStats = useMemo(
    () => ({
      inAssessmentCount: stats.inAssessment,
      interviewsCount: stats.interviews,
      responseRate: stats.responseRate,
    }),
    [stats]
  );

  const unifiedDeadlines = combinedDeadlines.active;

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
  const radarPageIndex = boundPage(radarPage, followUpRadarApps.length);
  const visibleRadarApps = showAllRadar
    ? pageRows(followUpRadarApps, radarPageIndex)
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
        return days < 7;
      }),
    [filteredApplications]
  );
  const applicationRows = !applicationsCollapseApplies || showAllApplications
    ? filteredApplications
    : recentApplications;
  const applicationPageIndex = boundPage(applicationPage, applicationRows.length);
  const visibleApplications = pageRows(applicationRows, applicationPageIndex);
  const hiddenApplicationsCount = filteredApplications.length - applicationRows.length;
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
        return days < 7;
      }),
    [filteredReferrals]
  );
  // Walk-ins Reload: live search. Tapping Reload in the Walk-ins view calls
  // POST /api/walkins/refresh, which fetches the walk-in RSS feeds right now
  // (the Feed Radar idea) and returns fresh posts. Live results are shown
  // alongside the curated list, marked Live; a failed search leaves the
  // saved list untouched.
  const pollWalkinsJob = useCallback(
    async (jobId: string, seq: number) => {
      try {
        const r = await apiFetch(`${API_BASE}/walkins/scan/${jobId}`, {}, API_TIMEOUT_MS);
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const d: WalkinScanJob = await r.json();
        if (seq !== walkinsRefreshSeq.current) return;
        walkinPollFailuresRef.current = 0;
        setWalkinJob(d);
        if (d.city) setWalkinCity(d.city);
        const live: Walkin[] = Array.isArray(d.results) ? d.results : [];
        setLiveWalkins(live);
        if (d.finishedAt) setWalkinsLiveAtMs(d.finishedAt);
        setWalkinsFeedsOk(typeof d.feedsOk === 'number' ? d.feedsOk : 0);
        setWalkinsFeedsChecked(typeof d.total === 'number' ? d.total : 0);
        setWalkinsKeptFromEarlier(Number(d.keptFromEarlier ?? 0));
        if (d.status === 'done') {
          setWalkins(live);
          setWalkinScanStatus('done');
          setWalkinsRefreshing(false);
          return;
        }
        walkinPollRef.current = window.setTimeout(() => {
          pollWalkinsJob(jobId, seq);
        }, 800);
      } catch {
        if (seq !== walkinsRefreshSeq.current) return;
        // Mobile-data resilience: tolerate brief cellular handoffs / packet drops
        walkinPollFailuresRef.current += 1;
        if (walkinPollFailuresRef.current <= 3) {
          const delay = 1200 * walkinPollFailuresRef.current;
          walkinPollRef.current = window.setTimeout(() => {
            pollWalkinsJob(jobId, seq);
          }, delay);
          return;
        }
        setWalkinScanStatus('error');
        setWalkinsRefreshing(false);
        setWalkinsRefreshError(
          'Live scan interrupted on mobile data — showing drives found so far. Tap Scan now to retry.'
        );
      }
    },
    [apiFetch]
  );

  type ScanLocation = { city: string; lat?: number; lng?: number; fallback?: boolean };
  const locationRequest = useRef<Promise<ScanLocation> | null>(null);
  const [scanLocation, setScanLocation] = useState<ScanLocation | null>(null);
  const nearbySequence = useRef(0);
  const resolveScanLocation = useCallback(() => {
    if (!locationRequest.current) {
      locationRequest.current = (async (): Promise<ScanLocation> => {
        try {
          if (!navigator.geolocation) throw new Error('Location unavailable');
          const pos = await new Promise<GeolocationPosition>((resolve, reject) =>
            navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 6500, maximumAge: 60000 })
          );
          const { latitude: lat, longitude: lng } = pos.coords;
          const response = await apiFetch(`${API_BASE}/companies/directory?lat=${lat}&lng=${lng}`);
          if (response.ok) {
            const directory = await response.json();
            const city = directory.city || directory.resolvedCity;
            if (city) return { city, lat, lng };
          }
        } catch {
          // Device location or reverse geocoding is unavailable.
        }
        return { city: 'Bengaluru', fallback: true };
      })();
    }
    return locationRequest.current;
  }, [apiFetch]);

  const runWalkinsScan = useCallback(
    async (lat?: number, lng?: number, force = false, seqOverride?: number, city?: string) => {
      if (seqOverride !== undefined && seqOverride !== walkinsRefreshSeq.current) return;
      if (walkinPollRef.current) {
        window.clearTimeout(walkinPollRef.current);
        walkinPollRef.current = null;
      }
      const seq = seqOverride ?? ++walkinsRefreshSeq.current;
      walkinPollFailuresRef.current = 0;
      setWalkinsRefreshing(true);
      setWalkinsRefreshError('');
      setWalkinScanStatus('scanning');
      try {
        const body: Record<string, any> = { force, city };
        if (lat != null && lng != null) {
          body.lat = lat;
          body.lng = lng;
        }
        const sr = await apiFetch(
          `${API_BASE}/walkins/scan`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
          },
          API_TIMEOUT_MS
        );
        const sd = await sr.json().catch(() => ({}));
        if (!sr.ok) throw new Error(sd?.error || `HTTP ${sr.status}`);
        if (seq !== walkinsRefreshSeq.current) return;
        if (sd.city) setWalkinCity(sd.city);
        pollWalkinsJob(sd.jobId, seq);
      } catch (error) {
        if (seq !== walkinsRefreshSeq.current) return;
        setWalkinScanStatus('error');
        setWalkinsRefreshing(false);
        setWalkinsRefreshError(error instanceof Error ? error.message : 'Could not start the live walk-in scan.');
      }
    },
    [apiFetch, pollWalkinsJob]
  );

  const refreshWalkins = useCallback(
    (force = false) => {
      if (walkinPollRef.current) {
        window.clearTimeout(walkinPollRef.current);
        walkinPollRef.current = null;
      }
      const seq = ++walkinsRefreshSeq.current;
      setWalkinsRefreshing(true);
      setWalkinsRefreshError('');
      setWalkinScanStatus('locating');
      resolveScanLocation().then(location => {
        if (seq !== walkinsRefreshSeq.current) return;
        setScanLocation(location);
        setWalkinCity(location.city);
        runWalkinsScan(location.lat, location.lng, force, seq, location.city);
      });
    },
    [runWalkinsScan, resolveScanLocation]
  );

  // ==================== COMPANIES NEAR ME: live per-city scan ====================
  // 1. resolve the user's city, 2. download that city's whole company list,
  // 3. scan every company in it (ATS board or careers link), 4. show companies
  // as they come back. Nothing is cached on the client: opening the section or
  // reloading the page runs it again.
  const pollNearbyJob = useCallback(
    async (jobId: string, seq: number, previous: NearbyScanJob['results'] = []) => {
      try {
        const r = await apiFetch(`${API_BASE}/companies/scan/${jobId}?after=${previous.length}`);
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const d: NearbyScanJob = await r.json();
        if (seq !== nearbySequence.current) return;
        const results = d.offset === previous.length && d.status === 'running'
          ? (d.results.length ? [...previous, ...d.results] : previous)
          : d.results;
        setNearbyJob({ ...d, results });
        if (d.status === 'done') {
          setNearbyStatus('done');
          setNearbyLastRun(d.finishedAt || Date.now());
          return;
        }
        nearbyPollRef.current = window.setTimeout(() => {
          pollNearbyJob(jobId, seq, results);
        }, 1600);
      } catch {
        if (seq !== nearbySequence.current) return;
        setNearbyStatus('error');
        setNearbyError('Lost the scan — check your connection, then press Scan now.');
      }
    },
    [apiFetch]
  );

  const runNearbyScan = useCallback(
    async (location: ScanLocation, seq: number) => {
      if (nearbyPollRef.current) {
        window.clearTimeout(nearbyPollRef.current);
        nearbyPollRef.current = null;
      }
      setNearbyError('');
      if (location.city !== 'all') setNearbyCity(location.city);
      setNearbyStatus('downloading');
      try {
        const dirUrl = `${API_BASE}/companies/directory?city=${encodeURIComponent(location.city)}&summary=1`;
        const dr = await apiFetch(dirUrl);
        const dd = await dr.json();
        if (seq !== nearbySequence.current) return;
        if (Array.isArray(dd?.available)) setNearbyCities(dd.available);
        if (!dr.ok) throw new Error(dd?.error || 'Company list download failed');
        if (!dd?.slug) {
          setNearbyCity(dd?.resolvedCity || '');
          setNearbyStatus('error');
          setNearbyError(
            `No company list for ${dd?.resolvedCity || 'your city'} yet — the directory covers ${(
              dd?.available || []
            )
              .map((c: any) => c.city)
              .join(', ')}.`
          );
          return;
        }
        setNearbyCity(dd.city);
        setNearbyDirectoryCount(Number(dd.count) || 0);
        setNearbyStatus('scanning');
        const sr = await apiFetch(`${API_BASE}/companies/scan`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ city: dd.slug, lat: location.lat, lng: location.lng }),
        });
        const sd = await sr.json();
        if (seq !== nearbySequence.current) return;
        if (!sr.ok) throw new Error(sd?.error || 'Scan could not start');
        pollNearbyJob(sd.jobId, seq);
      } catch (e: any) {
        if (seq !== nearbySequence.current) return;
        setNearbyStatus('error');
        setNearbyError(e?.message || 'Nearby scan failed');
      }
    },
    [apiFetch, pollNearbyJob]
  );

  const scanNearby = useCallback(
    async (city?: string) => {
      const seq = ++nearbySequence.current;
      if (city === 'all' || (city === undefined && nearbyAllCities)) {
        if (city === 'all') {
          setNearbyAllCities(true);
          setNearbyJob(null);
          setNearbyDirectoryCount(0);
        }
        await runNearbyScan({ city: 'all' }, seq);
        return;
      }
      if (city !== undefined) {
        setNearbyAllCities(false);
        setNearbyJob(null);
        setNearbyDirectoryCount(0);

        const detecting = city === '' || city === 'detect';
        setNearbyPickedCity(detecting ? '' : city);
        locationRequest.current = detecting ? null : Promise.resolve({ city });
        setWalkinCityFilter('ALL');
        setLiveWalkins([]);
        setWalkinJob(null);
        refreshWalkins();
      }
      setNearbyStatus('locating');
      const location = await resolveScanLocation();
      if (seq !== nearbySequence.current) return;
      setScanLocation(location);
      runNearbyScan(location, seq);
    },
    [nearbyAllCities, refreshWalkins, resolveScanLocation, runNearbyScan]
  );

  // Connection state, so the UI can say whether the numbers are live.
  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => {
      window.removeEventListener('online', up);
      window.removeEventListener('offline', down);
    };
  }, []);

  // Scan when the section opens (and again after a reload), and retry once the
  // connection comes back.
  useEffect(() => {
    if (!currentUser || !apiConnected) return;
    if (activeTab !== 'nearby') return;
    if (online && nearbyStatus === 'idle') scanNearby();
  }, [currentUser, apiConnected, activeTab, online, nearbyStatus, scanNearby]);

  useEffect(
    () => () => {
      if (nearbyPollRef.current) window.clearTimeout(nearbyPollRef.current);
      if (walkinPollRef.current) window.clearTimeout(walkinPollRef.current);
    },
    []
  );

  // Walk-ins from all over: when the Walk-ins view opens, load the live
  // feed search automatically (cached on the server for 30 min, so repeat
  // opens are fast) — so the view shows every available drive across all
  // cities, not just the saved one. Reload forces a fresh fetch.
  const walkinsPreloaded = useRef(false);
  useEffect(() => {
    if (currentUser) return;
    nearbySequence.current++;
    walkinsRefreshSeq.current++;
    if (nearbyPollRef.current !== null) window.clearTimeout(nearbyPollRef.current);
    if (walkinPollRef.current !== null) window.clearTimeout(walkinPollRef.current);
    nearbyPollRef.current = null;
    walkinPollRef.current = null;
    locationRequest.current = null;
    walkinsPreloaded.current = false;
    setScanLocation(null);
    setNearbyAllCities(false);
    setNearbyPickedCity('');
    setNearbyJob(null);
    setNearbyStatus('idle');
    setNearbyLastRun(0);
    setWalkinJob(null);
    setWalkinScanStatus('idle');
    setWalkinsLiveAtMs(null);
    setWalkinsRefreshing(false);
    setWalkins([]);
    setLiveWalkins([]);
  }, [currentUser]);

  useEffect(() => {
    if (online && apiConnected && currentUser && !walkinsPreloaded.current) {
      walkinsPreloaded.current = true;
      refreshWalkins(false);
    }
  }, [online, apiConnected, currentUser, refreshWalkins]);

  // Keep discovery fresh while the relevant page is visible and online.
  useEffect(() => {
    if (!currentUser || !apiConnected || !online) return;
    const refresh = () => {
      if (document.hidden) return;
      if (activeTab === 'walkins' && !walkinsRefreshing &&
          (!walkinsLiveAtMs || Date.now() - walkinsLiveAtMs >= 120_000)) {
        refreshWalkins();
      }
      if (activeTab === 'nearby' && nearbyStatus === 'done' &&
          Date.now() - nearbyLastRun >= 600_000) {
        scanNearby();
      }
    };
    const timer = window.setInterval(refresh, 30_000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [activeTab, apiConnected, currentUser, nearbyLastRun, nearbyStatus, online, refreshWalkins, scanNearby, walkinsLiveAtMs, walkinsRefreshing]);

  // Walk-ins near me: Bengaluru first (he is in Bengaluru, Marathahalli),
  // then soonest date first. Walk-ins are in-person, so a non-Bengaluru
  // city means travel is his decision — never booked. Live feed results are
  // merged in and marked Live; a live result that duplicates a curated drive
  // (same company + role + date) is dropped — the curated entry is the verified one.
  const sortedWalkins = useMemo(() => {
    // Only drives that have not happened yet: the server keeps upcoming drives
    // across refreshes, and a stale saved entry must not outlive its date.
    // Judge by validUntil (the drive's expiry) when present, not by `date`:
    // a dateless post's `date` is its classification day, so a date-only
    // check would drop it the day after it was classified even though the
    // listing is still fresh. (The server stamps `date` in IST, so the old
    // UTC/IST day-boundary problem no longer applies.)
    const todayStr = getLocalDateString(0);
    const upcoming = (w: Walkin) => {
      const until = w.validUntil || w.date;
      return !until || until >= todayStr;
    };
    const curated = walkins.filter(upcoming);
    const resultKey = (w: Walkin) =>
      [
        w.company,
        w.role,
        w.city,
        w.date,
        w.source || '',
      ]
        .map((part) => part.trim().toLowerCase())
        .join('|');
    const curatedKeys = new Set(curated.map(resultKey));
    const live = liveWalkins.filter(
      (w) => upcoming(w) && !curatedKeys.has(resultKey(w))
    );
    const merged = [...curated, ...live];
    const home = (walkinCity || 'Bengaluru').trim().toLowerCase();
    return merged.sort((a, b) => {
      const aHome = a.city.trim().toLowerCase() === home ? 0 : 1;
      const bHome = b.city.trim().toLowerCase() === home ? 0 : 1;
      if (aHome !== bHome) return aHome - bHome;
      return a.date.localeCompare(b.date);
    });
  }, [walkins, liveWalkins, walkinCity]);

  // Walk-in attendance status: keyed per drive (company + date + role +
  // source), stored per user in localStorage. Role + source are part of the
  // key because two distinct drives can share a company and date — e.g. two
  // drives from the same company on the same day —
  // and each must track its own status. A drive whose date has passed
  // defaults to Missed, anything else defaults to Upcoming; one tap on a
  // status pill overrides.
  const walkinStatusKey = (w: Walkin) =>
    `${w.company.trim().toLowerCase()}|${w.date}|${w.role.trim().toLowerCase()}|${(w.source || '').trim().toLowerCase()}`;
  const walkinStatusStorageKey = () => {
    const uid = localStorage.getItem('jobradar_user_id') || 'anon';
    return `jobradar_walkin_status_${uid}`;
  };
  const getWalkinStatus = useCallback(
    (w: Walkin): WalkinStatus => {
      const saved = walkinStatuses[walkinStatusKey(w)];
      if (saved) return saved;
      return getDaysSince(w.validUntil || w.date) > 0 ? 'Missed' : 'Upcoming';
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
      const lastDay = -getDaysSince(w.validUntil || w.date);
      return lastDay >= 0 && daysTo < 7;
    }).length;
  }, [sortedWalkins]);

  const referralRows = !referralsCollapseApplies || showAllReferrals
    ? filteredReferrals
    : recentReferrals;
  const referralPageIndex = boundPage(referralPage, referralRows.length);
  const visibleReferrals = pageRows(referralRows, referralPageIndex);
  const hiddenReferralsCount = filteredReferrals.length - referralRows.length;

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

  const openTrackApplicationModal = (payload: QuickTrackPayload) => {
    setEditingAppId(null);
    setAppForm({
      company: payload.company,
      role: payload.role,
      location: payload.location || scanLocation?.city || 'Bengaluru',
      workType: 'Hybrid',
      platform: (payload.platform || 'Company site') as PlatformType,
      status: 'Applied',
      dateApplied: getLocalDateString(0),
      salary: '',
      link: payload.link || '',
      notes: payload.notes || '',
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
        const prevStatus = target.status;
        showToast(`${target.company}: ${prevStatus} → ${newStatus}`, {
          label: 'Undo',
          onUndo: () => handleQuickStatusChange(appId, prevStatus),
        });
        return;
      }
    } catch {
      // Offline fallback
    }

    const prevStatus = target.status;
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
    showToast(`${target.company}: ${prevStatus} → ${newStatus}`, {
      label: 'Undo',
      onUndo: () => handleQuickStatusChange(appId, prevStatus),
    });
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
        workType: (['On-site', 'Hybrid', 'Remote'].includes(item.workType)
          ? item.workType
          : null) as WorkType | null,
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
      if (hash === 'applications' || hash === 'referrals' || hash === 'schema' || hash === 'walkins' || hash === 'nearby') {
        setActiveTab(hash);
      }
    };
    readHash();
    window.addEventListener('hashchange', readHash);
    return () => window.removeEventListener('hashchange', readHash);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    try {
      history.replaceState(null, '', `#${activeTab}`);
    } catch {
      // History unavailable (embedded webview) — the tab state still works.
    }
  }, [activeTab]);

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
      <AuthView
        authMode={authMode}
        setAuthMode={setAuthMode}
        authName={authName}
        setAuthName={setAuthName}
        authHeadline={authHeadline}
        setAuthHeadline={setAuthHeadline}
        authEmail={authEmail}
        setAuthEmail={setAuthEmail}
        authPassword={authPassword}
        setAuthPassword={setAuthPassword}
        authError={authError}
        setAuthError={setAuthError}
        authBusy={authBusy}
        theme={theme}
        onToggleTheme={toggleTheme}
        onSubmit={handleAuthSubmit}
      />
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
      className="jr-card p-5"
    >
      <div className="flex items-baseline justify-between gap-2 mb-3">
        <h2 className="font-display text-base font-semibold text-stone-900">Last seven days</h2>
        <span className="text-xs text-stone-500">{stats.appliedThisWeek} applications</span>
      </div>
      <div className="flex items-stretch gap-1.5">
        {weeklyBars.map((b) => {
          const isSelectedDay = filterDateFrom === b.date && filterDateTo === b.date;
          return (
            <button
              key={b.date}
              type="button"
              title={`Filter applications from ${b.date} (${b.count})`}
              onClick={() => {
                if (isSelectedDay) {
                  setFilterDateFrom('');
                  setFilterDateTo('');
                } else {
                  setFilterDateFrom(b.date);
                  setFilterDateTo(b.date);
                  document.getElementById('applications-list')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }
              }}
              className={`flex-1 flex flex-col items-center gap-1 rounded-xl py-1 transition-colors ${isSelectedDay ? 'bg-emerald-500/15 ring-1 ring-emerald-500/50' : 'hover:bg-stone-100/70'}`}
            >
              <span className={`text-xs font-mono ${b.isToday || isSelectedDay ? 'text-emerald-700 font-bold' : 'text-stone-500'}`}>{b.count}</span>
              <div className="h-20 w-full flex items-end justify-center px-1">
                <div
                  className={`w-full max-w-[32px] rounded-t-lg transition-all duration-300 ${b.isToday || isSelectedDay ? 'bg-gradient-to-t from-emerald-500 to-cyan-400 shadow-[0_0_18px_rgba(16,185,129,0.45)]' : 'bg-gradient-to-t from-emerald-500/40 to-cyan-400/25'}`}
                  style={{ height: `${Math.max(6, Math.round((b.count / weeklyBarsMax) * 100))}%` }}
                />
              </div>
              <span className={`text-[11px] uppercase tracking-wide ${b.isToday || isSelectedDay ? 'text-emerald-700 font-bold' : 'text-stone-500'}`}>{b.label}</span>
            </button>
          );
        })}
      </div>
    </section>
  );

  const renderNeedsYouPanel = () => (
    <section
      aria-label="Needs you"
      className="jr-card p-5"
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
              className="w-full flex items-center gap-3 py-2.5 px-2.5 -mx-2.5 rounded-xl text-left group hover:bg-emerald-500/10 transition-colors"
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

  const dateRangeFilter = (
    <fieldset className="applied-date-range">
      <legend>Date applied</legend>
      <div className="applied-date-fields">
        <label>
          <span>From</span>
          <input
            type="date"
            aria-label="Date applied from"
            value={filterDateFrom}
            onChange={(event) => setFilterDateFrom(event.target.value)}
          />
        </label>
        <label>
          <span>To</span>
          <input
            type="date"
            aria-label="Date applied to"
            value={filterDateTo}
            onChange={(event) => setFilterDateTo(event.target.value)}
          />
        </label>
      </div>
    </fieldset>
  );

  const pipelineHero = (
    <RadarHeroHud
              activeLoops={dashboardStats.inAssessmentCount + dashboardStats.interviewsCount}
              responseRate={dashboardStats.responseRate}
              walkinsCount={sortedWalkins.filter(w => w.city?.trim().toLowerCase() === scanLocation?.city.toLowerCase()).length}
              walkinsRefreshing={walkinsRefreshing}
              homeCity={scanLocation?.city || 'Locating'}
              nextUrgentLabel={(() => {
                // Important task of the day: the soonest task due TODAY and
                // not yet passed (e.g. today's IntelliBooks Final Round).
                // Falls back to the soonest upcoming task, then the most overdue.
                const today = unifiedDeadlines.filter(
                  (d) => d.eval.isToday && !d.eval.isOverdue
                );
                const upcoming = unifiedDeadlines.filter((d) => !d.eval.isOverdue);
                const pick = today[0] ?? upcoming[0] ?? unifiedDeadlines[0];
                if (!pick) return undefined;
                const name = pick.title.startsWith(pick.company)
                  ? pick.title.split(' — ')[0]
                  : `${pick.company} · ${pick.title.split(' — ')[0]}`;
                return `${name} — ${pick.eval.readableDateTime}`;
              })()}
              onOpenWalkins={() => setActiveTab('walkins')}
              onOpenNearby={() => setActiveTab('nearby')}
            />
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
      {desktopLayout ? (
      <div className="hidden md:block">
      <div className="max-w-[1340px] mx-auto px-4 sm:px-6 pt-6 pb-8">
        {/* Top Command Header */}
        <header className="jr-card jr-workspace-header mb-4 flex flex-wrap items-center justify-between gap-4 px-5 py-4 sm:px-6 sm:py-5">
          <div className="min-w-0">
            <div className="flex items-center gap-3">
              <JobRadarMark className="h-12 w-12 shrink-0" />
              <div className="min-w-0">
                <p className="jr-eyebrow">JobRadar · Job hunt command center</p>
                <h1 className="jr-wordmark mt-0.5">{currentUser.name}</h1>
              </div>
            </div>
            <p className="mt-2 flex flex-wrap items-center gap-1.5 text-[13px] text-stone-600">
              <span className="font-medium">{currentUser.headline || 'Job hunt'}</span>
              <span className="text-stone-300">·</span>
              <span className="truncate text-stone-500">{currentUser.email}</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <span className={`jr-chip mr-1 hidden lg:inline-flex ${apiConnected ? 'jr-chip-ok' : 'jr-chip-warn'}`}>
              <span className={`jr-dot ${apiConnected ? 'bg-emerald-500' : 'bg-amber-500'}`} />
              {apiConnected ? 'API connected' : 'Ready to import'}
            </span>
            <button
              type="button"
              onClick={openAddApplicationModal}
              className="jr-btn jr-btn-primary"
            >
              <Plus className="w-4 h-4" />
              Add Application
            </button>
            <button
              type="button"
              onClick={openAddAssessmentModal}
              className="jr-btn jr-btn-ghost"
            >
              <Clock className="w-4 h-4" />
              Add Deadline
            </button>
            <button
              type="button"
              onClick={openAddReferralModal}
              className="jr-btn jr-btn-ghost"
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
              className="jr-btn jr-btn-soft"
            >
              <Upload className="w-4 h-4" />
              Import JSON
            </button>
            <button
              type="button"
              onClick={handleExportJson}
              className="jr-btn jr-btn-ghost"
            >
              <Download className="w-4 h-4" />
              Export JSON
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              title={theme === 'dark' ? 'Switch to Solar Studio' : 'Switch to Cyber Radar'}
              className="jr-btn jr-btn-ghost"
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4 text-emerald-600" />
              )}
              {theme === 'dark' ? 'Solar' : 'Cyber'}
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="jr-btn jr-btn-ghost"
            >
              <LogOut className="w-4 h-4" />
              Sign out
            </button>
          </div>
        </header>

        {/* Primary Navigation Tabs */}
        <nav className="jr-tabs jr-scroll no-scrollbar" aria-label="Sections">
          {[
            { id: 'applications', label: 'Applications', icon: Briefcase, count: applications.length },
            { id: 'referrals', label: 'Referrals', icon: Users, count: referrals.length, badge: referralNudgeCount > 0 ? `${referralNudgeCount} due` : '' },
            { id: 'walkins', label: 'Walk-ins', icon: MapPin, count: walkinsRefreshing && sortedWalkins.length === 0 ? '…' : sortedWalkins.length },
            // "Companies" (not "Near me"): this tab is the nearby-company
            // directory, and its count is companies with openings — not a
            // walk-in count. The old label made it read as a walk-in count
            // next to "Walk-ins near me" and the two disagreed.
            { id: 'nearby', label: 'Companies', icon: Navigation, count: nearbyJob?.summary?.withOpenings ?? (nearbyStatus === 'scanning' ? '…' : nearbyDirectoryCount) },
            { id: 'schema', label: 'API & Schema', icon: Server, count: null },
          ].map((t) => (            <button
              key={t.id}
              type="button"
              onClick={() =>
                setActiveTab(t.id as 'applications' | 'referrals' | 'walkins' | 'nearby' | 'schema')
              }
              className={`jr-tab ${activeTab === t.id ? 'jr-tab-active' : 'jr-tab-idle'}`}
              aria-current={activeTab === t.id ? 'page' : undefined}
            >
              {React.createElement(t.icon, { className: 'h-4 w-4' })}
              {t.label}
              {t.count !== null && t.count !== undefined && (
                <span
                  className={`jr-tab-count ${
                    activeTab === t.id ? 'bg-white/20 text-white' : 'bg-stone-100 text-stone-600'
                  }`}
                >
                  {t.count}                </span>
              )}
              {t.badge ? (
                <span
                  className={`jr-tab-count ${
                    activeTab === t.id ? 'bg-amber-300 text-amber-950' : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {t.badge}
                </span>
              ) : null}
            </button>
          ))}
          <span className="ml-auto hidden shrink-0 items-center gap-2 pl-2 md:flex">
            <span className={`jr-chip ${online ? 'jr-chip-ok' : 'jr-chip-danger'}`}>
              <span className={`jr-dot ${online ? 'bg-emerald-500' : 'bg-rose-500'}`} />
              {online ? 'Online' : 'Offline'}
            </span>
            <span className="jr-mono text-[11px] text-stone-400">{formatTime12Hour(nowTick)}</span>
          </span>        </nav>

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
            {pipelineHero}

            {/* Top 6 Interactive KPI Stats Cards (with weekly momentum deltas folded in) */}
            <section
              aria-label="Application Statistics"
              className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6"
            >
              {[
                {
                  label: 'Total',
                  value: stats.total,
                  note: 'all tracked roles',
                  dot: 'bg-stone-400',
                  active: filterStatus === 'ALL' && !filterDateFrom && !filterDateTo,
                  onClick: () => {
                    setFilterStatus('ALL');
                    setFilterDateFrom('');
                    setFilterDateTo('');
                    document.getElementById('applications-list')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  },
                },
                {
                  label: 'This week',
                  value: stats.appliedThisWeek,
                  note: `vs ${stats.appliedLastWeek} last wk`,
                  dot: 'bg-sky-500',
                  active: filterDateFrom === getLocalDateString(6) && filterDateTo === getLocalDateString(0),
                  onClick: () => {
                    setFilterStatus('ALL');
                    setFilterDateFrom(getLocalDateString(6));
                    setFilterDateTo(getLocalDateString(0));
                    document.getElementById('applications-list')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  },
                },
                {
                  label: 'In assessment',
                  value: stats.inAssessment,
                  note: `${stats.assessmentsCompletedThisWeek} done this wk`,
                  dot: 'bg-amber-500',
                  active: filterStatus === 'Assessment',
                  onClick: () => {
                    setFilterStatus(filterStatus === 'Assessment' ? 'ALL' : 'Assessment');
                    document.getElementById('applications-list')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  },
                },
                {
                  label: 'Interviews',
                  value: stats.interviews,
                  note: `${stats.interviewsAttendedThisWeek} active this wk`,
                  dot: 'bg-violet-500',
                  active: filterStatus === 'Interview',
                  onClick: () => {
                    setFilterStatus(filterStatus === 'Interview' ? 'ALL' : 'Interview');
                    document.getElementById('applications-list')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  },
                },
                {
                  label: 'Offers',
                  value: stats.offers,
                  note: 'full-time IT',
                  dot: 'bg-emerald-600',
                  active: filterStatus === 'Offer',
                  onClick: () => {
                    setFilterStatus(filterStatus === 'Offer' ? 'ALL' : 'Offer');
                    document.getElementById('applications-list')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  },
                },
                {
                  label: 'Response rate',
                  value: `${stats.responseRate}%`,
                  note: `${stats.responseDelta >= 0 ? '+' : ''}${stats.responseDelta}% vs last wk · ${stats.respondedCount}/${stats.total}`,
                  dot: 'bg-rose-500',
                  active: false,
                  onClick: () => {
                    setFilterStatus('FOLLOWUP');
                    document.getElementById('applications-list')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  },
                },
              ].map((k) => (
                <button
                  key={k.label}
                  type="button"
                  onClick={k.onClick}
                  className={`jr-kpi jr-kpi-interactive ${k.active ? 'jr-kpi-active' : ''}`}
                >
                  <div className="jr-kpi-label">
                    <span className={`jr-dot ${k.dot}`} />
                    {k.label}
                  </div>
                  <div className="jr-kpi-num">{k.value}</div>
                  <div className="jr-kpi-note">{k.note}</div>
                </button>
              ))}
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
                            title={item.eval.badgeTitle}
                            className={`shrink-0 whitespace-nowrap px-2 py-0.5 rounded-full text-[11px] font-bold border ${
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
                    onClick={() => {
                      setRadarPage(0);
                      setShowAllRadar((prev) => !prev);
                    }}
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
              {showAllRadar && <TrackerPager label="Follow-up radar" total={followUpRadarApps.length} page={radarPageIndex} onChange={setRadarPage} />}
            </section>

            {/* Search + Platform + Status + WorkType + Date Range Filter Bar */}
            <section
              id="applications-list"
              aria-label="Search and Filters"
              className="jr-card p-4 sm:p-5 mb-5 space-y-3.5"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
                <div className="sm:col-span-2 relative flex items-center">
                  <DiscoverySearchField label="Search applications" placeholder="Search company, role, location, notes..." value={searchQuery} onChange={setSearchQuery} />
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
                {dateRangeFilter}

                <div className="flex items-center gap-3 flex-wrap">
                  <span className="text-stone-500">
                    Showing {visibleApplications.length} of {applications.length}{' '}
                    application(s)
                    {applicationsCollapseApplies &&
                    !showAllApplications &&
                    hiddenApplicationsCount > 0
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
                          if (showAllApplications) setApplicationPage(0);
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
                  <div
                    className="inline-flex items-center rounded-xl border border-stone-200 bg-stone-100 p-0.5"
                    role="group"
                    aria-label="Applications view mode"
                  >
                    <button
                      type="button"
                      onClick={() => setAppViewMode('cards')}
                      aria-pressed={appViewMode === 'cards'}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold transition-colors ${
                        appViewMode === 'cards'
                          ? 'bg-emerald-700 text-white shadow-sm'
                          : 'text-stone-600 hover:text-stone-900'
                      }`}
                    >
                      <LayoutGrid className="w-3.5 h-3.5" />
                      Cards
                    </button>
                    <button
                      type="button"
                      onClick={() => setAppViewMode('table')}
                      aria-pressed={appViewMode === 'table'}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold transition-colors ${
                        appViewMode === 'table'
                          ? 'bg-emerald-700 text-white shadow-sm'
                          : 'text-stone-600 hover:text-stone-900'
                      }`}
                    >
                      <Table2 className="w-3.5 h-3.5" />
                      Table
                    </button>
                  </div>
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
            ) : appViewMode === 'table' ? (
              <div className="jr-table-wrap">
                <table className="jr-table">
                  <thead>
                    <tr>
                      <th>Company &amp; Role</th>
                      <th>Status</th>
                      <th>Platform</th>
                      <th>Location</th>
                      <th>Applied</th>
                      <th>Next Step</th>
                      <th className="text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleApplications.map((app) => {
                      const days = getDaysSince(app.dateApplied);
                      const needsFollowUp = app.status === 'Applied' && days >= 7;
                      const nextEval =
                        app.nextStepType && app.nextStepDatetime
                          ? evaluateDeadline(app.nextStepDatetime)
                          : null;
                      return (
                        <tr key={app.id}>
                          <td>
                            <div className="flex items-center gap-2.5 min-w-[200px]">
                              <span className="jr-company-mark !w-8 !h-8 !rounded-lg !text-[11px]" aria-hidden="true">
                                {app.company.slice(0, 2).toUpperCase()}
                              </span>
                              <div className="min-w-0">
                                <div className="font-bold text-stone-900 flex items-center gap-1.5 flex-wrap">
                                  <span>{app.company}</span>
                                  {needsFollowUp && (
                                    <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-700 border border-amber-500/40">
                                      {days}d
                                    </span>
                                  )}
                                </div>
                                <div className="text-xs text-stone-500 truncate max-w-[240px]">
                                  {app.role}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td>
                            <select
                              aria-label={`Status for ${app.company}`}
                              value={app.status}
                              onChange={(e) =>
                                handleQuickStatusChange(app.id, e.target.value as ApplicationStatus)
                              }
                              className={`px-2.5 py-1 rounded-full text-xs font-bold border cursor-pointer ${STATUS_CHIP[app.status]}`}
                            >
                              {ALL_STATUSES.map((st) => (
                                <option key={st} value={st}>
                                  {st}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="text-xs text-stone-600 whitespace-nowrap">
                            {app.platform || app.source}
                          </td>
                          <td className="text-xs text-stone-600 whitespace-nowrap">
                            {app.location}
                            {app.workType ? ` · ${app.workType}` : ''}
                          </td>
                          <td className="text-xs font-mono text-stone-500 whitespace-nowrap">
                            {formatReadableDate(app.dateApplied)}
                          </td>
                          <td className="text-xs whitespace-nowrap">
                            {nextEval ? (
                              <span
                                title={nextEval.badgeTitle}
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                                  nextEval.isOverdue
                                    ? 'bg-rose-100 text-rose-700 border-rose-200'
                                    : nextEval.isToday
                                      ? 'bg-amber-100 text-amber-700 border-amber-200'
                                      : 'bg-sky-100 text-sky-700 border-sky-200'
                                }`}
                              >
                                {app.nextStepType} · {nextEval.badgeText}
                              </span>
                            ) : (
                              <span className="text-stone-400">—</span>
                            )}
                          </td>
                          <td className="text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              {(app.link || app.applicationLink) && (
                                <a
                                  href={app.link || app.applicationLink}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  title="Open posting"
                                  className="jr-btn jr-btn-ghost jr-btn-sm !px-2"
                                >
                                  <ExternalLink className="w-3.5 h-3.5" />
                                </a>
                              )}
                              <button
                                type="button"
                                onClick={() => openEditApplicationModal(app)}
                                className="jr-btn jr-btn-ghost jr-btn-sm"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                                Edit
                              </button>
                              <button
                                type="button"
                                aria-label={`Delete ${app.company}`}
                                onClick={() => handleDeleteApplication(app.id)}
                                className="jr-btn jr-btn-danger jr-btn-sm !px-2"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="grid grid-cols-1 items-stretch gap-4 md:grid-cols-2 lg:grid-cols-3">
                {visibleApplications.map((app) => {
                  const days = getDaysSince(app.dateApplied);
                  const needsFollowUp = app.status === 'Applied' && days >= 7;
                  const stageIdx = PIPELINE_STAGES.indexOf(app.status);
                  const nextEval =
                    app.nextStepType && app.nextStepDatetime
                      ? evaluateDeadline(app.nextStepDatetime)
                      : null;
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
                      className={`jr-card jr-card-hover p-5 flex flex-col justify-between gap-4 ${
                        needsFollowUp ? '!border-amber-500/50' : ''
                      }`}
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2.5">
                          <div className="flex items-start gap-3 min-w-0">
                            <span className="jr-company-mark shrink-0" aria-hidden="true">
                              {app.company.slice(0, 2).toUpperCase()}
                            </span>
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <h3 className="font-display text-base font-bold text-stone-900 break-words leading-snug">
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
                          </div>
                          <div className="flex flex-col items-end gap-1 shrink-0">
                            <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${STATUS_CHIP[app.status]}`}>
                              {app.status}
                            </span>
                            {app.priority === 'minor' && (
                              <span title="Minor priority — Internshala source" className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-stone-200 text-stone-500 border border-stone-300">
                                Minor
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-1.5 mt-3 text-xs text-stone-600">
                          <span className="px-2 py-0.5 rounded-md bg-stone-100 border border-stone-200">
                            {app.location}
                          </span>
                          <span className="px-2 py-0.5 rounded-md bg-stone-100 border border-stone-200">
                            {app.workType ?? '—'}
                          </span>
                          <span className="px-2 py-0.5 rounded-md bg-stone-100 border border-stone-200">
                            {app.platform || app.source}
                          </span>
                          <span className="px-2 py-0.5 rounded-md bg-stone-100 border border-stone-200 font-mono">
                            {formatReadableDate(app.dateApplied)}
                          </span>
                          {app.salary && (
                            <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-700 border border-emerald-500/30 font-mono font-semibold">
                              {app.salary}
                            </span>
                          )}
                        </div>

                        {nextEval && (
                          <div className="mt-3 flex items-center justify-between gap-2 text-xs text-stone-600 bg-sky-50/70 border border-sky-500/30 rounded-xl px-3 py-2">
                            <span className="flex items-center gap-1.5 min-w-0 truncate">
                              <Clock className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                              <span className="truncate">
                                {app.nextStepType} · {nextEval.readableDateTime}
                              </span>
                            </span>
                            <span
                              title={nextEval.badgeTitle}
                              className={`shrink-0 whitespace-nowrap px-2 py-0.5 rounded-full text-[11px] font-bold ${
                                nextEval.isOverdue
                                  ? 'bg-rose-100 text-rose-700'
                                  : nextEval.isToday
                                    ? 'bg-amber-100 text-amber-700'
                                    : 'bg-sky-100 text-sky-700'
                              }`}
                            >
                              {nextEval.badgeText}
                            </span>
                          </div>
                        )}
                      </div>

                      {/* 1-Click Pipeline Switcher */}
                      <div className="bg-stone-50/80 border border-stone-200 rounded-xl p-3 space-y-2">
                        <div className="w-full h-1.5 bg-stone-200 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-gradient-to-r from-emerald-500 to-cyan-500 rounded-full transition-all"
                            style={{ width: progressWidth }}
                          />
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1">
                          {PIPELINE_STAGES.map((st, idx) => (
                            <button
                              key={st}
                              type="button"
                              onClick={() => handleQuickStatusChange(app.id, st)}
                              className={`py-1.5 px-1 rounded-lg text-[11px] font-semibold truncate border transition-colors ${
                                app.status === st
                                  ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                                  : stageIdx > idx
                                  ? 'bg-emerald-500/15 text-emerald-700 border-emerald-500/25'
                                  : 'bg-white text-stone-500 border-transparent hover:bg-stone-200'
                              }`}
                            >
                              {st}
                            </button>
                          ))}
                        </div>
                        <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                          {(['Rejected', 'Withdrawn'] as ApplicationStatus[]).map(
                            (term) => (
                              <button
                                key={term}
                                type="button"
                                onClick={() => handleQuickStatusChange(app.id, term)}
                                className={`py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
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
                        <p className="text-xs text-stone-600 bg-stone-50/60 border-l-2 border-emerald-600 pl-2.5 py-1.5 line-clamp-2 rounded-r-lg">
                          {app.notes}
                        </p>
                      )}

                      <div className="flex items-center justify-between pt-2.5 border-t border-stone-200 text-xs">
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
                            className="jr-btn jr-btn-ghost jr-btn-sm"
                          >
                            <Edit3 className="w-3 h-3" />
                            Edit / Prep
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete ${app.company}`}
                            onClick={() => handleDeleteApplication(app.id)}
                            className="jr-btn jr-btn-danger jr-btn-sm !px-2"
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
            <TrackerPager label="Applications" total={applicationRows.length} page={applicationPageIndex} onChange={setApplicationPage} />
          </div>
        )}

        {/* ==================== TAB 2: REFERRAL TRACKER ==================== */}
        {activeTab === 'referrals' && (
          <div className="space-y-5">
            <div className="jr-card p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3 flex-1">
                <div className="relative flex-1 min-w-0">
                  <DiscoverySearchField label="Search referral contacts" placeholder="Search contact name, company, role..." value={referralSearch} onChange={setReferralSearch} />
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
                      if (showAllReferrals) setReferralPage(0);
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
                      className={`jr-card jr-card-hover flex flex-col gap-3 p-5 ${
                        nudge ? 'border-amber-300' : ''
                      }`}
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-start gap-2.5 min-w-0">
                            <span className="jr-company-mark !w-9 !h-9 !text-xs shrink-0" aria-hidden="true">
                              {(ref.company || ref.name).slice(0, 2).toUpperCase()}
                            </span>
                            <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <h3 className="font-display text-base font-bold text-stone-900 break-words">
                                {ref.name}
                              </h3>
                              {nudge && (
                                <span className="jr-chip jr-chip-warn">
                                  <span className="jr-dot bg-amber-500" />
                                  Nudge due · {days}d
                                </span>
                              )}
                            </div>
                            <div className="text-sm text-stone-600 mt-0.5">
                              <strong className="text-emerald-700">{ref.company}</strong>{' '}
                              · {ref.role}
                            </div>
                            </div>
                          </div>
                          <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-500/15 text-emerald-700 border border-emerald-500/30 shrink-0">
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
            <TrackerPager label="Referrals" total={referralRows.length} page={referralPageIndex} onChange={setReferralPage} />
          </div>
        )}

        {/* ==================== TAB 3: REST API & SEED JSON SCHEMA ==================== */}
        {activeTab === 'schema' && (
          <div className="space-y-6">
            <div className="jr-card p-6 space-y-4">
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
              <SchemaFieldTable />
            </div>

            <div className="jr-card p-6 space-y-3">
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
      ) : (
      <div
        // Mobile wrapper: bg-stone-50 (not the old bg-[#f2f5f7] arbitrary hex)
        // so the dark-mode override in index.css darkens it — the arbitrary
        // hex stayed light and showed as a white band under the header on
        // the Walk-ins / Nearby tabs. Bottom padding only for the tabs whose
        // content lives inside this wrapper; Walk-ins / Nearby render in the
        // shared container below, which already carries its own pb-28.
        className={`md:hidden bg-stone-50 ${
          ['applications', 'referrals', 'schema'].includes(activeTab) ? 'min-h-screen pb-28' : ''
        }`}
      >        {/* Sticky slim top header */}
        <header className="sticky top-0 z-40 jr-mobile-chrome border-b border-slate-200 px-4 py-2 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <JobRadarMark className="h-10 w-10 shrink-0" />
            <div className="min-w-0">
              <div className="font-display text-[17px] font-bold text-slate-900 leading-tight truncate">JobRadar</div>
              <div className="text-[11px] text-slate-500 leading-tight truncate">{currentUser.name}</div>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${apiConnected ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-amber-50 text-amber-700 border-amber-200'}`}>
              <span className={`jr-blip w-1.5 h-1.5 rounded-full ${apiConnected ? 'bg-emerald-500' : 'bg-amber-500'}`} />
              {apiConnected ? 'Live' : 'Offline'}
            </span>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="w-10 h-10 rounded-full flex items-center justify-center text-slate-500 active:bg-slate-100 dark:active:bg-slate-800"
            >
              {theme === 'dark' ? (
                <Sun className="w-5 h-5 text-amber-400" />
              ) : (
                <Moon className="w-5 h-5 text-emerald-600" />
              )}
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              aria-label="Sign out"
              className="w-10 h-10 rounded-full flex items-center justify-center text-slate-500 active:bg-slate-100 dark:active:bg-slate-800"
            >
              <LogOut className="w-5 h-5" />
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
            {pipelineHero}

            {/* Stats — compact 2-column interactive grid (weekly momentum folded in) */}
            <section aria-label="Application statistics">
              <div className="grid grid-cols-2 gap-3">
                {[
                  { label: 'Total', value: stats.total, note: 'all tracked', dot: 'bg-stone-400', active: filterStatus === 'ALL' && !filterDateFrom, onClick: () => { setFilterStatus('ALL'); setFilterDateFrom(''); setFilterDateTo(''); } },
                  { label: 'This week', value: stats.appliedThisWeek, note: `vs ${stats.appliedLastWeek} last wk`, dot: 'bg-sky-500', active: filterDateFrom === getLocalDateString(6), onClick: () => { setFilterStatus('ALL'); setFilterDateFrom(getLocalDateString(6)); setFilterDateTo(getLocalDateString(0)); } },
                  { label: 'In assessment', value: stats.inAssessment, note: `${stats.assessmentsCompletedThisWeek} done this wk`, dot: 'bg-amber-500', active: filterStatus === 'Assessment', onClick: () => setFilterStatus(filterStatus === 'Assessment' ? 'ALL' : 'Assessment') },
                  { label: 'Interviews', value: stats.interviews, note: `${stats.interviewsAttendedThisWeek} active this wk`, dot: 'bg-violet-500', active: filterStatus === 'Interview', onClick: () => setFilterStatus(filterStatus === 'Interview' ? 'ALL' : 'Interview') },
                  { label: 'Offers', value: stats.offers, note: 'full-time IT', dot: 'bg-emerald-600', active: filterStatus === 'Offer', onClick: () => setFilterStatus(filterStatus === 'Offer' ? 'ALL' : 'Offer') },
                  { label: 'Response rate', value: `${stats.responseRate}%`, note: `${stats.responseDelta >= 0 ? '+' : ''}${stats.responseDelta}% vs last wk`, dot: 'bg-rose-500', active: filterStatus === 'FOLLOWUP', onClick: () => setFilterStatus('FOLLOWUP') },
                ].map((k) => (
                  <button
                    key={k.label}
                    type="button"
                    onClick={k.onClick}
                    className={`jr-kpi jr-kpi-interactive ${k.active ? 'jr-kpi-active' : ''}`}
                  >
                    <div className="jr-kpi-label">
                      <span className={`jr-dot ${k.dot}`} />
                      {k.label}
                    </div>
                    <div className="jr-kpi-num">{k.value}</div>
                    <div className="jr-kpi-note">{k.note}</div>
                  </button>
                ))}
              </div>
            </section>

            {/* Last seven days + Needs you (design reference) */}
            {renderWeeklyBarsPanel()}
            {renderNeedsYouPanel()}

            {/* Deadlines */}
            <section id="deadlines-panel-mobile" aria-label="Assessments and deadlines" className={`bg-white border rounded-2xl p-4 shadow-sm ${combinedDeadlines.overdueCount > 0 ? 'border-rose-300' : 'border-slate-200'}`}>
              {/* Deadlines header: the count badge wraps as a whole unit
                  below the title on narrow phones (flex-wrap) instead of
                  splitting mid-phrase inside one squeezed row. */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 min-w-0">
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
                            <span className="px-2 py-0.5 rounded text-[11px] font-bold uppercase bg-emerald-100 text-emerald-700">{item.type}</span>
                            <span className="font-bold text-slate-900 text-sm">{item.company}</span>
                          </div>
                          <div className="text-xs text-slate-600 mt-1">{item.title}</div>
                        </div>
                        {item.done ? (
                          <span className="shrink-0 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-700">✓ Done</span>
                        ) : (
                          <span title={item.eval.badgeTitle} className={`shrink-0 whitespace-nowrap px-2 py-0.5 rounded-full text-[11px] font-bold border ${item.eval.isOverdue ? 'bg-rose-100 text-rose-700 border-rose-200' : item.eval.isToday ? 'bg-amber-100 text-amber-700 border-amber-200' : 'bg-sky-100 text-sky-700 border-sky-200'}`}>
                            {item.eval.badgeText}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center justify-between gap-2 pt-2.5 mt-2.5 border-t border-slate-200/70 text-xs text-slate-500">
                        <span>{item.eval.readableDateTime ? `Due: ${item.eval.readableDateTime}` : 'No deadline set'}</span>
                        <div className="flex items-center gap-1.5">
                          {item.link && (
                            <a href={item.link} target="_blank" rel="noopener noreferrer" className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-emerald-700 font-semibold min-h-[32px] inline-flex items-center">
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
                      onClick={() => {
                      setRadarPage(0);
                      setShowAllRadar((prev) => !prev);
                    }}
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
                {showAllRadar && <TrackerPager label="Follow-up radar" total={followUpRadarApps.length} page={radarPageIndex} onChange={setRadarPage} />}
              </section>
            )}

            {/* Search + Filters (collapsible on mobile) */}
            <section aria-label="Search and filters" className="jr-card p-4 shadow-sm space-y-3">
              <div className="flex gap-2">
                <div className="relative flex-1 min-w-0">
                  <DiscoverySearchField label="Search applications" placeholder="Search company, role, location..." value={searchQuery} onChange={setSearchQuery} />
                </div>
                <button
                  type="button"
                  onClick={() => setShowAppFilters((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-3.5 rounded-xl text-sm font-bold border min-h-[44px] shrink-0 ${showAppFilters || hasActiveFilters ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white text-slate-700 border-slate-200'}`}
                >
                  <Filter className="w-4 h-4" />
                  Filters
                  {showAppFilters ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </button>
              </div>
              {showAppFilters && (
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
                  {dateRangeFilter}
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
                  {applicationsCollapseApplies && !showAllApplications && hiddenApplicationsCount > 0 ? ' — last 7 days' : ''}
                  {filterStatus === 'ALL' && rejectedCount > 0 ? ` · ${rejectedCount} rejected hidden` : ''}
                </span>
                {applicationsCollapseApplies && filteredApplications.length > recentApplications.length && (
                  <button
                    type="button"
                    onClick={() => {
                      if (showAllApplications) setApplicationPage(0);
                      setShowAllApplications((prev) => !prev);
                    }}
                    className="shrink-0 inline-flex items-center gap-1 px-3 py-2 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 min-h-[36px]"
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
                <Briefcase className="w-10 h-10 text-emerald-600 mx-auto mb-3 opacity-80" />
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
                    <button type="button" onClick={() => { setImportMode('import'); setImportJsonText(''); setImportModalOpen(true); }} className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-sm font-bold bg-emerald-600 text-white min-h-[48px]">
                      <Upload className="w-4 h-4" /> Import real JSON data
                    </button>
                    <button type="button" onClick={openAddApplicationModal} className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-sm font-bold bg-slate-100 text-slate-800 border border-slate-200 min-h-[48px]">
                      <Plus className="w-4 h-4" /> Add first application
                    </button>
                    <button type="button" onClick={() => setActiveTab('schema')} className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-sm font-bold bg-slate-100 text-emerald-700 border border-emerald-200 min-h-[48px]">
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
                <button type="button" onClick={() => setShowAllApplications(true)} className="mt-3 inline-flex items-center gap-1 px-4 py-3 rounded-xl text-sm font-bold bg-emerald-600 text-white min-h-[48px]">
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
                        {app.priority === 'minor' && (
                          <span title="Minor priority — Internshala source" className="shrink-0 px-2 py-1 rounded-full text-[11px] font-bold bg-slate-100 text-slate-500 border border-slate-200">
                            Minor
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-1.5 mt-2.5 text-xs text-slate-600">
                        <span className="px-2 py-1 rounded-lg bg-slate-100 border border-slate-200">{app.location}</span>
                        <span className="px-2 py-1 rounded-lg bg-slate-100 border border-slate-200">{app.workType ?? '—'}</span>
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
                          <span title={nextEval.badgeTitle} className={`shrink-0 whitespace-nowrap px-2 py-0.5 rounded-full text-[11px] font-bold ${nextEval.isOverdue ? 'bg-rose-100 text-rose-700' : nextEval.isToday ? 'bg-amber-100 text-amber-700' : 'bg-sky-100 text-sky-700'}`}>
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
                            className={`shrink-0 min-h-[36px] px-3 rounded-full text-xs font-semibold border ${app.status === st ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white text-slate-600 border-slate-200'}`}
                          >
                            {st}
                          </button>
                        ))}
                      </div>
                      {app.notes && (
                        <p className="text-xs text-slate-600 bg-slate-50 border-l-2 border-emerald-500 pl-2.5 py-1.5 mt-3 line-clamp-2">
                          {app.notes}
                        </p>
                      )}
                      <div className="flex items-center justify-between gap-2 pt-3 mt-3 border-t border-slate-100 text-xs">
                        {app.link || app.applicationLink ? (
                          <a href={app.link || app.applicationLink} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-emerald-700 font-semibold min-h-[36px]">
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
            <TrackerPager label="Applications" total={applicationRows.length} page={applicationPageIndex} onChange={setApplicationPage} />
          </main>
        )}

        {/* ==================== MOBILE TAB: REFERRALS ==================== */}
        {activeTab === 'referrals' && (
          <main className="px-4 pt-4 space-y-4">
            <section aria-label="Search and filters" className="jr-card p-4 shadow-sm space-y-3">
              <div className="flex gap-2">
                <div className="relative flex-1 min-w-0">
                  <DiscoverySearchField label="Search referral contacts" placeholder="Search name, company, role..." value={referralSearch} onChange={setReferralSearch} />
                </div>
                <button
                  type="button"
                  onClick={() => setShowReferralFilters((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-3.5 rounded-xl text-sm font-bold border min-h-[44px] shrink-0 ${showReferralFilters ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white text-slate-700 border-slate-200'}`}
                >
                  <Filter className="w-4 h-4" />
                  Filters
                  {showReferralFilters ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </button>
              </div>
              {showReferralFilters && (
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
                  {referralsCollapseApplies && !showAllReferrals && hiddenReferralsCount > 0 ? ' — last 7 days' : ''}
                </span>
                {referralsCollapseApplies && filteredReferrals.length > recentReferrals.length && (
                  <button
                    type="button"
                    onClick={() => {
                      if (showAllReferrals) setReferralPage(0);
                      setShowAllReferrals((prev) => !prev);
                    }}
                    className="shrink-0 inline-flex items-center gap-1 px-3 py-2 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 min-h-[36px]"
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
                <Users className="w-10 h-10 text-emerald-600 mx-auto mb-3 opacity-80" />
                <h3 className="text-base font-bold text-slate-900">No referral contacts yet</h3>
                <p className="text-sm text-slate-500 mt-1 mb-5">
                  Add engineers or recruiters who can refer you. Contacts stuck 3+ days trigger a nudge alert.
                </p>
                <button type="button" onClick={openAddReferralModal} className="px-4 py-3 rounded-xl text-sm font-bold bg-emerald-600 text-white min-h-[48px]">
                  + Add referral contact
                </button>
              </div>
            ) : visibleReferrals.length === 0 ? (
              <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-6 text-center">
                <p className="text-sm text-slate-600">
                  No referral contacts touched in the last 7 days. {hiddenReferralsCount} older contact(s) are hidden.
                </p>
                <button type="button" onClick={() => setShowAllReferrals(true)} className="mt-3 inline-flex items-center gap-1 px-4 py-3 rounded-xl text-sm font-bold bg-emerald-600 text-white min-h-[48px]">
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
                    <article key={ref.id} className={`jr-card p-4 ${nudge ? 'border-amber-300' : ''}`}>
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
                            <strong className="text-emerald-700">{ref.company}</strong> · {ref.role}
                          </div>
                        </div>
                        <span className="shrink-0 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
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
                            className={`shrink-0 min-h-[36px] px-3 rounded-full text-xs font-semibold border ${stage === st ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white text-slate-600 border-slate-200'}`}
                          >
                            {st}
                          </button>
                        ))}
                      </div>
                      {ref.notes && (
                        <p className="text-xs text-slate-600 bg-slate-50 border-l-2 border-emerald-500 pl-2.5 py-1.5 mt-3 line-clamp-2">
                          {ref.notes}
                        </p>
                      )}
                      <div className="flex items-center justify-between gap-2 pt-3 mt-3 border-t border-slate-100 text-xs">
                        {ref.contactLink ? (
                          <a href={ref.contactLink} target="_blank" rel="noopener noreferrer" className="text-emerald-700 font-semibold min-h-[36px] inline-flex items-center">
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
            <TrackerPager label="Referrals" total={referralRows.length} page={referralPageIndex} onChange={setReferralPage} />
          </main>
        )}

        {/* ==================== MOBILE TAB: API / SCHEMA ==================== */}
        {activeTab === 'schema' && (
          <main className="px-4 pt-4 space-y-4">
            <section className="jr-card p-4 shadow-sm space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-bold text-slate-900">Import JSON schema</h2>
                <button
                  type="button"
                  onClick={() => { setImportMode('import'); setImportJsonText(''); setImportModalOpen(true); }}
                  className="shrink-0 px-3 py-2 rounded-full text-xs font-bold bg-emerald-600 text-white min-h-[40px]"
                >
                  Import
                </button>
              </div>
              <p className="text-sm text-slate-600">
                Paste either a top-level array of <code className="text-emerald-700">applications</code> OR a full object with <code className="text-emerald-700">applications</code>, <code className="text-emerald-700">referrals</code> and <code className="text-emerald-700">assessments</code>.
              </p>
              <SchemaFieldTable />
            </section>
            <section className="jr-card p-4 shadow-sm space-y-3">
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
                  className="flex-1 min-h-[44px] rounded-xl text-sm font-bold bg-emerald-600 text-white"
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

        {/* Bottom navigation (mobile) */}
        <nav className="fixed bottom-0 inset-x-0 z-40 jr-mobile-chrome border-t border-slate-200 shadow-[0_-8px_30px_rgba(0,0,0,0.18)]" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
          <div className="grid grid-cols-5 pt-1">            <button
              type="button"
              role="tab"
              data-tab="applications"
              aria-selected={activeTab === 'applications'}
              onClick={() => setActiveTab('applications')}
              className={`flex flex-col items-center justify-center gap-1 py-2 min-h-[60px] ${activeTab === 'applications' ? 'jr-mobile-nav-current' : 'text-slate-500'}`}
            >
              <span className={`flex items-center justify-center rounded-full px-4 py-1 transition-colors`}>
                <Briefcase className="w-5 h-5" />
              </span>
              <span className="text-[11px] font-semibold flex items-center gap-1">
                Apps
                <span className="jr-nav-count px-1.5 py-px rounded-full bg-slate-100 text-slate-600 text-[10px] font-bold">{applications.length}</span>
              </span>
            </button>
            <button
              type="button"
              role="tab"
              data-tab="referrals"
              aria-selected={activeTab === 'referrals'}
              onClick={() => setActiveTab('referrals')}
              className={`flex flex-col items-center justify-center gap-1 py-2 min-h-[60px] ${activeTab === 'referrals' ? 'jr-mobile-nav-current' : 'text-slate-500'}`}
            >
              <span className={`flex items-center justify-center rounded-full px-4 py-1 transition-colors`}>
                <span className="relative">
                  <Users className="w-5 h-5" />
                  {referralNudgeCount > 0 && (
                    <span className="absolute -top-1.5 -right-2 min-w-[16px] h-4 px-1 rounded-full bg-amber-500 text-white text-[9px] font-bold flex items-center justify-center">{referralNudgeCount}</span>
                  )}
                </span>
              </span>
              <span className="text-[11px] font-semibold flex items-center gap-1">
                Referrals
                <span className="jr-nav-count px-1.5 py-px rounded-full bg-slate-100 text-slate-600 text-[10px] font-bold">{referrals.length}</span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('walkins')}
              aria-current={activeTab === 'walkins' ? 'page' : undefined}
              className={`flex flex-col items-center justify-center gap-1 py-2 min-h-[60px] ${activeTab === 'walkins' ? 'jr-mobile-nav-current' : 'text-slate-500'}`}
            >
              <span className={`flex items-center justify-center rounded-full px-4 py-1 transition-colors`}>
                <MapPin className="w-5 h-5" />
              </span>
              <span className="text-[11px] font-semibold">Walk-ins</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('nearby')}
              aria-current={activeTab === 'nearby' ? 'page' : undefined}
              className={`flex flex-col items-center justify-center gap-1 py-2 min-h-[60px] ${activeTab === 'nearby' ? 'jr-mobile-nav-current' : 'text-slate-500'}`}
            >
              <span className={`flex items-center justify-center rounded-full px-4 py-1 transition-colors`}>
                <Navigation className="w-5 h-5" />
              </span>
              <span className="text-[11px] font-semibold">Companies</span>
            </button>
            <button
              type="button"              onClick={() => setActiveTab('schema')}
              aria-current={activeTab === 'schema' ? 'page' : undefined}
              className={`flex flex-col items-center justify-center gap-1 py-2 min-h-[60px] ${activeTab === 'schema' ? 'jr-mobile-nav-current' : 'text-slate-500'}`}
            >
              <span className={`flex items-center justify-center rounded-full px-4 py-1 transition-colors`}>
                <Server className="w-5 h-5" />
              </span>
              <span className="text-[11px] font-semibold">API</span>
            </button>
          </div>
        </nav>

        {/* Floating Quick-Add Speed-Dial (mobile) */}
        {['applications', 'referrals'].includes(activeTab) && (
          <>
            {fabOpen && (
              <div
                aria-hidden="true"
                onClick={() => setFabOpen(false)}
                className="fixed inset-0 z-40 bg-slate-950/40 backdrop-blur-[2px]"
              />
            )}
            <div className="fixed bottom-[76px] right-4 z-50 flex flex-col items-end gap-2">
              {fabOpen && (
                <div className="flex flex-col items-end gap-2 mb-1">
                  <button
                    type="button"
                    onClick={() => {
                      setFabOpen(false);
                      openAddApplicationModal();
                    }}
                    className="jr-btn jr-btn-primary shadow-xl"
                  >
                    <Briefcase className="w-4 h-4" />
                    Add Application
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setFabOpen(false);
                      openAddAssessmentModal();
                    }}
                    className="jr-btn jr-btn-ghost shadow-xl"
                  >
                    <Clock className="w-4 h-4 text-sky-500" />
                    Add Deadline
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setFabOpen(false);
                      openAddReferralModal();
                    }}
                    className="jr-btn jr-btn-ghost shadow-xl"
                  >
                    <Users className="w-4 h-4 text-emerald-500" />
                    Add Referral
                  </button>
                </div>
              )}
              <button
                type="button"
                onClick={() => setFabOpen((v) => !v)}
                aria-expanded={fabOpen}
                aria-label={fabOpen ? 'Close quick add menu' : 'Open quick add menu'}
                className="w-14 h-14 rounded-full jr-emblem text-white shadow-xl shadow-emerald-500/40 flex items-center justify-center active:scale-95 transition-transform"
              >
                {fabOpen ? <X className="w-6 h-6" /> : <Plus className="w-6 h-6" />}
              </button>
            </div>
          </>
        )}
      </div>
      )}
        {/* ==================== WALK-INS NEAR ME (full-screen view) ==================== */}
        {/* Both new tabs sit outside the desktop/mobile layout wrappers, so they
            carry the same page container (and mobile bottom-nav clearance). */}
        <div className="max-w-[1340px] mx-auto px-4 sm:px-6 pt-2 pb-28 md:pb-8">
        {/* ==================== TAB: COMPANIES NEAR ME (live per-city scan) ==================== */}
        {activeTab === 'nearby' && (
          <NearbyCompaniesTab
            compact={!desktopLayout}
            locationLabel={nearbyPickedCity ? "Selected city" : scanLocation?.fallback ? "Default city" : scanLocation ? "Device location" : "Locating"}
            nearbyCity={nearbyCity}
            nearbyDirectoryCount={nearbyDirectoryCount}
            online={online}
            nearbyStatus={nearbyStatus}
            nearbyCities={nearbyCities}
            nearbyPickedCity={nearbyPickedCity}
            allCities={nearbyAllCities}
            nearbyJob={nearbyJob}
            nearbyLastRun={nearbyLastRun}
            nearbyError={nearbyError}
            onScanNearby={scanNearby}
            onTrackRole={openTrackApplicationModal}
          />
        )}

        {activeTab === 'walkins' && (
          <WalkinsTab
            locationLabel={nearbyPickedCity ? "Selected city" : scanLocation?.fallback ? "Default city" : scanLocation ? "Device location" : "Locating"}
            online={online}
            walkinCity={walkinCity}
            walkinScanStatus={walkinScanStatus}
            walkinJob={walkinJob}
            sortedWalkins={sortedWalkins}
            liveWalkins={liveWalkins}
            walkinsRefreshing={walkinsRefreshing}
            walkinsLiveAtMs={walkinsLiveAtMs}
            nowTick={nowTick}
            walkinsFeedsChecked={walkinsFeedsChecked}
            walkinsFeedsOk={walkinsFeedsOk}
            walkinsKeptFromEarlier={walkinsKeptFromEarlier}
            walkinsRefreshError={walkinsRefreshError}
            walkinCityFilter={walkinCityFilter}
            setWalkinCityFilter={setWalkinCityFilter}
            walkinDateFilter={walkinDateFilter}
            setWalkinDateFilter={setWalkinDateFilter}
            getWalkinStatus={getWalkinStatus}
            setWalkinStatus={setWalkinStatus}
            onRefreshWalkins={refreshWalkins}
            onBackToDashboard={() => setActiveTab('applications')}
            onTrackWalkin={openTrackApplicationModal}
          />
        )}
        </div>

      {/* ==================== MODALS ==================== */}
      {appModalOpen && (
        <ApplicationModal
          editingAppId={editingAppId}
          appForm={appForm}
          setAppForm={setAppForm}
          onClose={() => setAppModalOpen(false)}
          onSubmit={handleSaveApplication}
          onDelete={handleDeleteApplication}
        />
      )}

      {asmtModalOpen && (
        <AssessmentModal
          editingAsmtId={editingAsmtId}
          asmtForm={asmtForm}
          setAsmtForm={setAsmtForm}
          onClose={() => setAsmtModalOpen(false)}
          onSubmit={handleSaveAssessment}
          onDelete={handleDeleteAssessment}
        />
      )}

      {referralModalOpen && (
        <ReferralModal
          editingRefId={editingRefId}
          refForm={refForm}
          setRefForm={setRefForm}
          onClose={() => setReferralModalOpen(false)}
          onSubmit={handleSaveReferral}
          onDelete={handleDeleteReferral}
        />
      )}

      {importModalOpen && (
        <ImportExportModal
          importMode={importMode}
          importJsonText={importJsonText}
          setImportJsonText={setImportJsonText}
          onClose={() => setImportModalOpen(false)}
          onImport={handleBulkImportJson}
          showToast={showToast}
        />
      )}

      {/* Toast Notification with optional Undo */}
      {toastMsg && (
        <div
          role="status"
          className="fixed bottom-24 md:bottom-5 right-5 left-5 sm:left-auto z-50 max-w-[calc(100vw-2.5rem)] jr-card border-l-4 !border-l-emerald-500 text-stone-900 px-4 py-3 shadow-2xl text-sm flex items-center justify-between gap-3"
        >
          <span>{toastMsg}</span>
          {toastUndo && (
            <button
              type="button"
              onClick={() => {
                const action = toastUndo.onUndo;
                setToastMsg(null);
                setToastUndo(null);
                action();
              }}
              className="jr-btn jr-btn-soft jr-btn-sm shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {toastUndo.label}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
