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
  userId?: string | null; // owner account; null = unclaimed legacy record
  company: string;
  role: string;
  location: string;
  workType: WorkType | null; // null = unknown (never defaulted to On-site)
  platform: PlatformType;
  source: PlatformType; // backward-compatible alias for platform
  dateApplied: string; // YYYY-MM-DD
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
  // Owner-set priority. Internshala-sourced rows are 'minor' by default
  // (derived in normalizeApplication) — lower-priority source.
  priority?: 'high' | 'normal' | 'minor';
}

export interface ReferralContact {
  id: string;
  userId?: string | null; // owner account; null = unclaimed legacy record
  name: string;
  company: string;
  role: string;
  stage: ReferralStage;
  status: ReferralStage; // backward-compatible alias for stage
  dateLastContact: string; // YYYY-MM-DD
  contactLink: string;
  notes: string;
  createdAt: number;
}

export interface AssessmentItem {
  id: string;
  userId?: string | null; // owner account; null = unclaimed legacy record
  title: string;
  company: string;
  role?: string;
  deadline: string; // ISO or YYYY-MM-DDTHH:mm
  type: AssessmentType;
  link?: string;
  done: boolean;
  completedAt?: number | null;
  applicationId?: string;
  notes?: string;
  createdAt: number;
}

export interface User {
  id: string;
  name: string;
  email: string; // lowercase
  headline?: string;
  passwordHash: string; // bcrypt hash only — never a plain password
  createdAt: number;
}

export interface DatabaseSchema {
  users: User[];
  applications: JobApplication[];
  referrals: ReferralContact[];
  assessments: AssessmentItem[];
}

export interface ImportReport {
  applicationsAdded: number;
  applicationsSkippedDuplicates: number;
  referralsAdded: number;
  referralsSkippedDuplicates: number;
  assessmentsAdded: number;
  assessmentsSkippedDuplicates: number;
  message: string;
}
