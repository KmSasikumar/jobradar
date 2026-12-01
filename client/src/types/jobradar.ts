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
  | 'Internshala'
  | 'Hirist'
  | 'foundit'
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
  workType: WorkType | null; // null = unknown (never defaulted to On-site)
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
  priority?: 'high' | 'normal' | 'minor';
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

export interface NearbyOpening {
  title: string;
  location: string;
  url: string;
  inUserCity: boolean;
  fresherFriendly: boolean;
}

export interface NearbyCompany {
  name: string;
  website: string;
  careersUrl: string;
  sourceUrl?: string;
  city: string;
  distanceKm: number | null;
  ats: string | null;
  atsSource: 'stored' | 'discovered' | 'none';
  openings: NearbyOpening[];
  openingCount: number;
  fresherCount: number;
  feedMention: { count: number; latest: string } | null;
  status: 'openings' | 'board-empty' | 'no-board' | 'error';
  error?: string;
}

export interface NearbyScanJob {
  offset?: number;
  jobId: string;
  city: string;
  citySlug: string;
  directoryCount: number;
  total: number;
  scanned: number;
  status: 'running' | 'done';
  startedAt: number;
  finishedAt: number | null;
  feeds: { ok: number; checked: number; failed: Array<{ feed: string; error: string }> };
  summary: {
    companies: number;
    scanned: number;
    withOpenings: number;
    fresherOpenings: number;
    mentionedInWalkins: number;
    boardsFound: number;
  };
  results: NearbyCompany[];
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
  url?: string;
  roundup?: boolean;
  live?: boolean;
  seeded?: boolean;
  // Last day this drive stays listed (YYYY-MM-DD). For a dateless post it
  // is the end of the 7-day freshness window, so the drive survives past
  // midnight and across the server (UTC) / browser (IST) date boundary.
  validUntil?: string;
}

export interface WalkinScanJob {
  jobId: string;
  city: string;
  total: number;
  scanned: number;
  feedsOk: number;
  feedsFailed: Array<{ feed: string; error: string }>;
  status: 'running' | 'done';
  startedAt: number;
  finishedAt: number | null;
  keptFromEarlier: number;
  results: Walkin[];
}

export type WalkinStatus = 'Upcoming' | 'Attended' | 'Skipped' | 'Missed';

export interface ImportReport {
  applicationsAdded: number;
  applicationsSkippedDuplicates: number;
  referralsAdded: number;
  referralsSkippedDuplicates: number;
  assessmentsAdded: number;
  assessmentsSkippedDuplicates: number;
  message: string;
}

export interface DeadlineEval {
  deadlineMs: number;
  isOverdue: boolean;
  isToday: boolean;
  badgeText: string;
  badgeTitle: string;
  readableDateTime: string;
}
