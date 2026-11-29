import { Response, Router } from 'express';
import {
  computeResponseStats,
  getApplicationDuplicateKey,
  getAssessmentDuplicateKey,
  getLocalDateString,
  getReferralDuplicateKey,
  normalizeApplication,
  normalizeAssessment,
  normalizeReferral,
} from '../db';
import {
  AssessmentItem,
  AssessmentType,
  ImportReport,
  JobApplication,
} from '../types';
import { findUserById } from '../userStore';
import { loadTracker, saveTracker, withTrackerMutationLock } from '../trackerStore';
import { AuthedRequest, claimForRequest } from '../middleware/auth';
import {
  getDaysSince,
  isAppliedLastWeek,
  isAppliedThisWeek,
  isTimestampThisWeek,
} from '../utils/dates';

const router = Router();

router.get('/export', async (req: AuthedRequest, res: Response) => {
  const userId = req.userId as string;
  const db = await loadTracker(userId);
  const me = await findUserById(userId);
  res.json({
    exportedAt: new Date().toISOString(),
    candidate: me ? me.name : '',
    applications: db.applications,
    referrals: db.referrals,
    assessments: db.assessments,
  });
});

router.get('/stats/summary', async (req: AuthedRequest, res: Response) => {
  const userId = req.userId as string;
  await claimForRequest(userId);
  const db = await loadTracker(userId);
  const apps = db.applications.filter((a) => a.userId === userId);
  const refs = db.referrals.filter((r) => r.userId === userId);
  const asmts = db.assessments.filter((s) => s.userId === userId);

  const totalApplications = apps.length;
  const appliedThisWeek = apps.filter(isAppliedThisWeek).length;
  const appliedLastWeek = apps.filter(isAppliedLastWeek).length;

  const linkedByApp = new Map<string, AssessmentItem[]>();
  asmts.forEach((s) => {
    if (!s.applicationId) return;
    const arr = linkedByApp.get(s.applicationId) || [];
    arr.push(s);
    linkedByApp.set(s.applicationId, arr);
  });

  const hasOpenStage = (a: JobApplication, types: AssessmentType[]) => {
    if (a.nextStepType && types.includes(a.nextStepType) && !a.nextStepDone) {
      return true;
    }
    const linked = linkedByApp.get(a.id) || [];
    return linked.some((s) => types.includes(s.type) && !s.done);
  };

  const ASSESS_STAGE: AssessmentType[] = ['Assessment', 'Take-home'];
  const inAssessmentCount =
    apps.filter(
      (a) => a.status === 'Assessment' || hasOpenStage(a, ASSESS_STAGE)
    ).length +
    asmts.filter(
      (s) => !s.done && ASSESS_STAGE.includes(s.type) && !s.applicationId
    ).length;

  const interviewsCount =
    apps.filter(
      (a) => a.status === 'Interview' || hasOpenStage(a, ['Interview'])
    ).length +
    asmts.filter(
      (s) => !s.done && s.type === 'Interview' && !s.applicationId
    ).length;

  const offersCount = apps.filter((a) => a.status === 'Offer').length;

  const responseStats = computeResponseStats(apps, asmts);
  const movedPastAppliedCount = responseStats.progressedCount;
  const responseRate = responseStats.respondedRate;

  const priorWeekApps = apps.filter((a) => getDaysSince(a.dateApplied) >= 7);
  const priorResponseStats = computeResponseStats(priorWeekApps, asmts);
  const lastWeekResponseRate = priorResponseStats.respondedRate;
  const responseRateDelta =
    Math.round((responseRate - lastWeekResponseRate) * 10) / 10;

  const standaloneAsmtsDoneThisWeek = asmts.filter(
    (s) =>
      s.done &&
      (s.type === 'Assessment' || s.type === 'Take-home') &&
      !!s.completedAt &&
      isTimestampThisWeek(s.completedAt)
  ).length;

  const appAsmtsDoneThisWeek = apps.filter((appItem) => {
    if (
      appItem.nextStepDone &&
      (appItem.nextStepType === 'Assessment' ||
        appItem.nextStepType === 'Take-home') &&
      !!appItem.nextStepCompletedAt &&
      isTimestampThisWeek(appItem.nextStepCompletedAt)
    ) {
      return true;
    }
    if (
      Array.isArray(appItem.completedSteps) &&
      appItem.completedSteps.some(
        (s) =>
          (s.type === 'Assessment' || s.type === 'Take-home') &&
          isTimestampThisWeek(s.completedAt)
      )
    ) {
      return true;
    }
    return false;
  }).length;

  const standaloneInterviewsDoneThisWeek = asmts.filter(
    (s) =>
      s.done &&
      s.type === 'Interview' &&
      !!s.completedAt &&
      isTimestampThisWeek(s.completedAt)
  ).length;

  const appInterviewsThisWeek = apps.filter((appItem) => {
    if (
      appItem.nextStepDone &&
      appItem.nextStepType === 'Interview' &&
      !!appItem.nextStepCompletedAt &&
      isTimestampThisWeek(appItem.nextStepCompletedAt)
    ) {
      return true;
    }
    if (
      Array.isArray(appItem.completedSteps) &&
      appItem.completedSteps.some(
        (s) => s.type === 'Interview' && isTimestampThisWeek(s.completedAt)
      )
    ) {
      return true;
    }
    return false;
  }).length;

  const followUpRadarCount = apps.filter(
    (a) => a.status === 'Applied' && getDaysSince(a.dateApplied) >= 7
  ).length;

  const referralNudgeDueCount = refs.filter(
    (r) =>
      r.stage !== 'Closed' &&
      r.stage !== 'HR Contacted' &&
      getDaysSince(r.dateLastContact) >= 3
  ).length;

  res.json({
    totalApplications,
    appliedThisWeek,
    appliedLastWeek,
    inAssessmentCount,
    interviewsCount,
    offersCount,
    movedPastAppliedCount,
    respondedCount: responseStats.respondedCount,
    progressedCount: responseStats.progressedCount,
    rejectedCount: responseStats.rejectedCount,
    responseRate,
    lastWeekResponseRate,
    responseRateDelta,
    weeklySummary: {
      applicationsAdded: appliedThisWeek,
      applicationsAddedLastWeek: appliedLastWeek,
      assessmentsCompleted: standaloneAsmtsDoneThisWeek + appAsmtsDoneThisWeek,
      interviewsAttended:
        standaloneInterviewsDoneThisWeek + appInterviewsThisWeek,
      responseRate,
      lastWeekResponseRate,
      responseRateDelta,
      weekStart: getLocalDateString(6),
      weekEnd: getLocalDateString(0),
    },
    followUpRadarCount,
    referralNudgeDueCount,
  });
});

router.post('/import', async (req: AuthedRequest, res: Response) => {
  const userId = req.userId as string;
  const body = req.body;

  const incomingApps: any[] = Array.isArray(body)
    ? body
    : Array.isArray(body?.applications)
      ? body.applications
      : [];

  const incomingReferrals: any[] = Array.isArray(body?.referrals)
    ? body.referrals
    : [];

  const incomingAssessments: any[] = Array.isArray(body?.assessments)
    ? body.assessments
    : [];

  if (
    !Array.isArray(body) &&
    !Array.isArray(body?.applications) &&
    !Array.isArray(body?.referrals) &&
    !Array.isArray(body?.assessments)
  ) {
    res.status(400).json({
      error:
        'Invalid JSON payload. Expected an array of applications or an object with { applications, referrals, assessments }.',
    });
    return;
  }

  await withTrackerMutationLock(userId, async () => {
  const db = await loadTracker(userId);

  const existingAppKeys = new Set(
    db.applications
      .filter((a) => a.userId === userId)
      .map((a) => getApplicationDuplicateKey(a))
  );
  const existingAppIds = new Map(
    db.applications
      .filter((a) => a.userId === userId)
      .map((a) => [getApplicationDuplicateKey(a), a.id])
  );
  let applicationsAdded = 0;
  let applicationsSkippedDuplicates = 0;
  const importedApplicationIds = new Map<string, string>();

  incomingApps.forEach((rawApp, i) => {
    if (!rawApp || typeof rawApp !== 'object') return;
    const { id: _id, userId: _userId, ...input } = rawApp;
    const norm = normalizeApplication({ ...input, userId }, i);
    const key = getApplicationDuplicateKey(norm);
    if (rawApp.id) {
      importedApplicationIds.set(
        String(rawApp.id),
        existingAppIds.get(key) || norm.id
      );
    }
    if (existingAppKeys.has(key)) {
      applicationsSkippedDuplicates += 1;
    } else {
      existingAppKeys.add(key);
      db.applications.unshift(norm);
      applicationsAdded += 1;
    }
  });

  const existingRefKeys = new Set(
    db.referrals
      .filter((r) => r.userId === userId)
      .map((r) => getReferralDuplicateKey(r))
  );
  let referralsAdded = 0;
  let referralsSkippedDuplicates = 0;

  incomingReferrals.forEach((rawRef, i) => {
    if (!rawRef || typeof rawRef !== 'object') return;
    const { id: _id, userId: _userId, ...input } = rawRef;
    const norm = normalizeReferral({ ...input, userId }, i);
    const key = getReferralDuplicateKey(norm);
    if (existingRefKeys.has(key)) {
      referralsSkippedDuplicates += 1;
    } else {
      existingRefKeys.add(key);
      db.referrals.unshift(norm);
      referralsAdded += 1;
    }
  });

  const existingAsmtKeys = new Set(
    db.assessments
      .filter((s) => s.userId === userId)
      .map((s) => getAssessmentDuplicateKey(s))
  );
  let assessmentsAdded = 0;
  let assessmentsSkippedDuplicates = 0;

  incomingAssessments.forEach((rawAsmt, i) => {
    if (!rawAsmt || typeof rawAsmt !== 'object') return;
    const {
      id: _id,
      userId: _userId,
      applicationId: sourceApplicationId,
      ...input
    } = rawAsmt;
    const mappedApplicationId = sourceApplicationId
      ? importedApplicationIds.get(String(sourceApplicationId)) ||
        (db.applications.some((a) => a.id === sourceApplicationId)
          ? String(sourceApplicationId)
          : undefined)
      : undefined;
    const norm = normalizeAssessment(
      { ...input, applicationId: mappedApplicationId, userId },
      i
    );
    const key = getAssessmentDuplicateKey(norm);
    if (existingAsmtKeys.has(key)) {
      assessmentsSkippedDuplicates += 1;
    } else {
      existingAsmtKeys.add(key);
      db.assessments.unshift(norm);
      assessmentsAdded += 1;
    }
  });

  await saveTracker(userId, db);

  const report: ImportReport = {
    applicationsAdded,
    applicationsSkippedDuplicates,
    referralsAdded,
    referralsSkippedDuplicates,
    assessmentsAdded,
    assessmentsSkippedDuplicates,
    message: `Import complete: ${applicationsAdded} application(s) added (${applicationsSkippedDuplicates} duplicate(s) skipped), ${referralsAdded} referral(s) added, ${assessmentsAdded} assessment(s) added.`,
  };

  res.json({
    report,
    applications: db.applications.filter((a) => a.userId === userId),
    referrals: db.referrals.filter((r) => r.userId === userId),
    assessments: db.assessments.filter((s) => s.userId === userId),
  });
  });
});

export default router;
