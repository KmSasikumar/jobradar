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
}

export interface ReferralContact {
  id: string;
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

export interface DatabaseSchema {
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
