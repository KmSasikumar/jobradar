import fs from 'fs';
import path from 'path';
import {
  ApplicationStatus,
  AssessmentItem,
  AssessmentType,
  DatabaseSchema,
  JobApplication,
  PlatformType,
  ReferralContact,
  ReferralStage,
  WorkType,
} from './types';

const DB_FILE_PATH = path.join(__dirname, '..', 'data', 'db.json');

const VALID_STATUSES: ApplicationStatus[] = [
  'Applied',
  'Assessment',
  'Interview',
  'Offer',
  'Rejected',
  'Withdrawn',
];

const VALID_WORK_TYPES: WorkType[] = ['On-site', 'Hybrid', 'Remote'];

const VALID_PLATFORMS: PlatformType[] = [
  'Naukri',
  'Indeed',
  'LinkedIn',
  'Referral',
  'Company site',
  'Instahyre',
  'Wellfound',
  'Other',
];

const VALID_ASSESSMENT_TYPES: AssessmentType[] = [
  'Assessment',
  'Take-home',
  'Interview',
  'Follow-up',
];

const VALID_REFERRAL_STAGES: ReferralStage[] = [
  'Invited',
  'Accepted',
  'Referred',
  'HR Contacted',
  'Closed',
];

export function getLocalDateString(daysAgo = 0): string {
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

export function normalizeApplication(
  raw: Record<string, any>,
  idx = 0
): JobApplication {
  const rawPlatform = String(raw.platform || raw.source || 'Other').trim();
  const platform: PlatformType = VALID_PLATFORMS.includes(
    rawPlatform as PlatformType
  )
    ? (rawPlatform as PlatformType)
    : 'Other';

  const rawWorkType = String(raw.workType || 'On-site').trim();
  const workType: WorkType = VALID_WORK_TYPES.includes(rawWorkType as WorkType)
    ? (rawWorkType as WorkType)
    : 'On-site';

  const rawStatus = String(raw.status || 'Applied').trim();
  const status: ApplicationStatus = VALID_STATUSES.includes(
    rawStatus as ApplicationStatus
  )
    ? (rawStatus as ApplicationStatus)
    : 'Applied';

  const rawDate = String(raw.dateApplied || raw.date || '').trim();
  const dateApplied = /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
    ? rawDate
    : getLocalDateString(0);

  const link = String(raw.link || raw.applicationLink || '').trim();

  const rawNextType = String(raw.nextStepType || '').trim();
  const nextStepType: AssessmentType | '' = VALID_ASSESSMENT_TYPES.includes(
    rawNextType as AssessmentType
  )
    ? (rawNextType as AssessmentType)
    : '';

  return {
    id: String(
      raw.id || `app-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 7)}`
    ),
    userId: raw.userId ? String(raw.userId) : null,
    company: String(raw.company || 'Unnamed Company').trim(),
    role: String(raw.role || 'Full-Stack Developer').trim(),
    location: String(raw.location || 'Bengaluru').trim(),
    workType,
    platform,
    source: platform,
    dateApplied,
    status,
    link,
    applicationLink: link,
    salary: String(raw.salary || '').trim(),
    notes: String(raw.notes || '').trim(),
    prepNotes: String(raw.prepNotes || '').trim(),
    nextStepType,
    nextStepDatetime: nextStepType ? String(raw.nextStepDatetime || '').trim() : '',
    nextStepLink: nextStepType ? String(raw.nextStepLink || '').trim() : '',
    nextStepDone: nextStepType ? Boolean(raw.nextStepDone) : false,
    nextStepCompletedAt: raw.nextStepCompletedAt || null,
    completedSteps: Array.isArray(raw.completedSteps) ? raw.completedSteps : [],
    createdAt: Number(raw.createdAt) || Date.now(),
  };
}

export function normalizeReferral(
  raw: Record<string, any>,
  idx = 0
): ReferralContact {
  const rawStage = String(raw.stage || raw.status || 'Invited').trim();
  const stage: ReferralStage = VALID_REFERRAL_STAGES.includes(
    rawStage as ReferralStage
  )
    ? (rawStage as ReferralStage)
    : 'Invited';

  const rawDate = String(raw.dateLastContact || raw.date || '').trim();
  const dateLastContact = /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
    ? rawDate
    : getLocalDateString(0);

  return {
    id: String(
      raw.id || `ref-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 7)}`
    ),
    userId: raw.userId ? String(raw.userId) : null,
    name: String(raw.name || 'Unnamed Contact').trim(),
    company: String(raw.company || 'Unnamed Company').trim(),
    role: String(raw.role || 'Full-Stack Developer').trim(),
    stage,
    status: stage,
    dateLastContact,
    contactLink: String(raw.contactLink || raw.link || '').trim(),
    notes: String(raw.notes || '').trim(),
    createdAt: Number(raw.createdAt) || Date.now(),
  };
}

export function normalizeAssessment(
  raw: Record<string, any>,
  idx = 0
): AssessmentItem {
  const rawType = String(raw.type || 'Assessment').trim();
  const type: AssessmentType = VALID_ASSESSMENT_TYPES.includes(
    rawType as AssessmentType
  )
    ? (rawType as AssessmentType)
    : 'Assessment';

  return {
    id: String(
      raw.id || `asmt-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 7)}`
    ),
    userId: raw.userId ? String(raw.userId) : null,
    title: String(raw.title || `${type} Round`).trim(),
    company: String(raw.company || 'Unnamed Company').trim(),
    role: String(raw.role || '').trim(),
    deadline: String(raw.deadline || '').trim(),
    type,
    link: String(raw.link || '').trim(),
    done: Boolean(raw.done),
    completedAt: raw.completedAt || null,
    applicationId: raw.applicationId ? String(raw.applicationId) : undefined,
    notes: String(raw.notes || '').trim(),
    createdAt: Number(raw.createdAt) || Date.now(),
  };
}

export function getApplicationDuplicateKey(app: {
  company?: string;
  role?: string;
  dateApplied?: string;
  date?: string;
}): string {
  const company = String(app.company || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
  const role = String(app.role || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
  const date = String(app.dateApplied || app.date || '').trim();
  return `${company}||${role}||${date}`;
}

export function getReferralDuplicateKey(ref: {
  name?: string;
  company?: string;
  role?: string;
}): string {
  const name = String(ref.name || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
  const company = String(ref.company || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
  const role = String(ref.role || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
  return `${name}||${company}||${role}`;
}

export function getAssessmentDuplicateKey(asmt: {
  title?: string;
  company?: string;
  deadline?: string;
}): string {
  const title = String(asmt.title || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
  const company = String(asmt.company || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
  const deadline = String(asmt.deadline || '').trim();
  return `${title}||${company}||${deadline}`;
}

export function readDb(): DatabaseSchema {
  try {
    if (!fs.existsSync(DB_FILE_PATH)) {
      const empty: DatabaseSchema = {
        users: [],
        applications: [],
        referrals: [],
        assessments: [],
      };
      writeDb(empty);
      return empty;
    }
    const raw = fs.readFileSync(DB_FILE_PATH, 'utf-8');
    const parsed = JSON.parse(raw);
    return {
      users: Array.isArray(parsed.users)
        ? parsed.users.map((u: any) => ({
            id: String(u.id),
            name: String(u.name || ''),
            email: String(u.email || '').toLowerCase(),
            headline: String(u.headline || ''),
            passwordHash: String(u.passwordHash || ''),
            createdAt: Number(u.createdAt) || Date.now(),
          }))
        : [],
      applications: Array.isArray(parsed.applications)
        ? parsed.applications.map((a: any, i: number) => normalizeApplication(a, i))
        : [],
      referrals: Array.isArray(parsed.referrals)
        ? parsed.referrals.map((r: any, i: number) => normalizeReferral(r, i))
        : [],
      assessments: Array.isArray(parsed.assessments)
        ? parsed.assessments.map((s: any, i: number) => normalizeAssessment(s, i))
        : [],
    };
  } catch (err) {
    return { users: [], applications: [], referrals: [], assessments: [] };
  }
}

export function writeDb(data: DatabaseSchema): void {
  const dir = path.dirname(DB_FILE_PATH);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  fs.writeFileSync(DB_FILE_PATH, JSON.stringify(data, null, 2), 'utf-8');
}
