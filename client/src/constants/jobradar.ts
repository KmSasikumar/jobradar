import {
  ApplicationStatus,
  AssessmentType,
  PlatformType,
  ReferralStage,
  WalkinStatus,
  WorkType,
} from '../types/jobradar';

export const WALKIN_STATUSES: WalkinStatus[] = [
  'Upcoming',
  'Attended',
  'Skipped',
  'Missed',
];

export const PIPELINE_STAGES: ApplicationStatus[] = [
  'Applied',
  'Assessment',
  'Interview',
  'Offer',
];

export const ALL_STATUSES: ApplicationStatus[] = [
  'Applied',
  'Assessment',
  'Interview',
  'Offer',
  'Rejected',
  'Withdrawn',
];

export const PLATFORMS: PlatformType[] = [
  'Naukri',
  'Indeed',
  'LinkedIn',
  'Referral',
  'Company site',
  'Instahyre',
  'Wellfound',
  'Internshala',
  'Hirist',
  'foundit',
  'Other',
];

export const WORK_TYPES: WorkType[] = ['On-site', 'Hybrid', 'Remote'];

export const SCHEMA_FIELDS: {
  entity: string;
  fields: { name: string; type: string }[];
}[] = [
  {
    entity: 'applications',
    fields: [
      { name: 'company', type: 'string — required' },
      { name: 'role', type: 'string — required' },
      { name: 'location', type: "string — default 'Bengaluru'" },
      { name: 'workType', type: "'On-site' | 'Hybrid' | 'Remote' — blank = unknown" },
      {
        name: 'platform',
        type: "'Naukri' | 'Indeed' | 'LinkedIn' | 'Referral' | 'Company site' | 'Instahyre' | 'Wellfound' | 'Internshala' | 'Hirist' | 'foundit' | 'Other'",
      },
      { name: 'dateApplied', type: 'YYYY-MM-DD — required' },
      {
        name: 'status',
        type: "'Applied' | 'Assessment' | 'Interview' | 'Offer' | 'Rejected' | 'Withdrawn'",
      },
      { name: 'link', type: 'https://… — optional' },
      { name: 'salary', type: 'string — optional' },
      { name: 'notes', type: 'string — optional' },
      { name: 'prepNotes', type: 'string — optional' },
    ],
  },
  {
    entity: 'referrals',
    fields: [
      { name: 'name', type: 'string — required' },
      { name: 'company', type: 'string — required' },
      { name: 'role', type: 'string — required' },
      {
        name: 'stage',
        type: "'Invited' | 'Accepted' | 'Referred' | 'HR Contacted' | 'Closed'",
      },
      { name: 'dateLastContact', type: 'YYYY-MM-DD — optional, defaults to today' },
      { name: 'contactLink', type: 'https://… — optional' },
      { name: 'notes', type: 'string — optional' },
    ],
  },
  {
    entity: 'assessments',
    fields: [
      { name: 'title', type: 'string — required' },
      { name: 'company', type: 'string — required' },
      { name: 'deadline', type: 'YYYY-MM-DDTHH:mm — required, local time' },
      {
        name: 'type',
        type: "'Assessment' | 'Take-home' | 'Interview' | 'Follow-up'",
      },
      { name: 'link', type: 'https://… — optional' },
      { name: 'done', type: 'boolean — default false' },
    ],
  },
];

export const REFERRAL_STAGES: ReferralStage[] = [
  'Invited',
  'Accepted',
  'Referred',
  'HR Contacted',
  'Closed',
];

export const ASSESSMENT_TYPES: AssessmentType[] = [
  'Assessment',
  'Take-home',
  'Interview',
  'Follow-up',
];

export const PREP_SNIPPETS: Record<string, string> = {
  react:
    '• React Prep: Virtual DOM reconciliation, useEffect cleanup, useMemo/useCallback, Redux Toolkit / Context API, JWT auth flow in SPA.',
  django:
    '• Django Prep: Django ORM select_related vs prefetch_related, DRF serializers & ViewSets, middleware lifecycle, migrations & PostgreSQL indexing.',
  node: '• Node.js Prep: Event loop phases, Promises/async-await error handling, Express middleware chain, REST API rate limiting & CORS.',
  dsa: '• Coding / OA Prep: Sliding window, two pointers, hash maps, BFS/DFS graph traversal, SQL joins & window functions.',
  questions:
    '• Questions for Panel: What does the first 90-day onboarding roadmap look like for a fresher full-stack engineer on your team?',
};

export const CACHE_KEY = 'jobradar_api_cache_v2';
export const API_BASE = '/api';

export const API_TIMEOUT_MS = 15000;
export const AUTH_TIMEOUT_MS = 10000;
export const LIVE_FETCH_TIMEOUT_MS = 45000;
