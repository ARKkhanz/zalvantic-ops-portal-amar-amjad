import { z } from 'zod';
import { AppError } from '../middleware/error.middleware';
import { Cohort } from '../models/Cohort';
import { IIntern, Intern } from '../models/Intern';
import { IReview, Review, ReviewOutcome } from '../models/Review';
import { ISubmission, Submission } from '../models/Submission';
import { ITask, Task } from '../models/Task';
import { IUser, User, UserRole } from '../models/User';
import { checkAndIssueCertificate } from './certificate.service';
import { recordAuditLog } from './audit.service';
import { sendReviewCompletedEmail } from './email.service';
import { objectIdSchema } from './intern.service';

const scoreCriterionSchema = z.coerce
  .number()
  .min(0, 'Score must be between 0 and 10')
  .max(10, 'Score must be between 0 and 10');

export const submitReviewSchema = z.object({
  submissionId: objectIdSchema,
  scores: z.object({
    codeQuality: scoreCriterionSchema,
    completeness: scoreCriterionSchema,
    documentation: scoreCriterionSchema,
    timeliness: scoreCriterionSchema,
  }),
  outcome: z.enum(['approved', 'changes_requested']),
  feedback: z.string().trim().min(10, 'Feedback must be at least 10 characters long'),
});

export const reviewQueueQuerySchema = z.object({
  cohort: objectIdSchema.optional(),
  domain: z.string().trim().min(1).optional(),
  weekNumber: z.coerce.number().int().min(1).max(8).optional(),
});

export type SubmitReviewInput = z.infer<typeof submitReviewSchema>;
export type ReviewQueueQuery = z.infer<typeof reviewQueueQuerySchema>;

async function getReviewerAllowedDomains(
  userId: string,
  role: UserRole
): Promise<string[] | null> {
  if (role !== 'reviewer') {
    return null;
  }

  const reviewer = await User.findById(userId).select('domains');
  if (!reviewer || !reviewer.domains || reviewer.domains.length === 0) {
    return null;
  }

  return reviewer.domains.map((d) => d.toLowerCase());
}

function isPopulatedTask(task: ISubmission['task']): task is ITask {
  return typeof task === 'object' && task !== null && 'title' in task;
}

function isPopulatedIntern(intern: ISubmission['intern']): intern is IIntern {
  return typeof intern === 'object' && intern !== null && 'domain' in intern;
}

function isPopulatedUser(user: IIntern['user'] | IReview['reviewer']): user is IUser {
  return typeof user === 'object' && user !== null && 'email' in user;
}

export async function getReviewQueue(
  query: ReviewQueueQuery,
  requester: { userId: string; role: UserRole }
) {
  const allowedDomains = await getReviewerAllowedDomains(requester.userId, requester.role);

  const taskFilter: Record<string, unknown> = {};
  if (query.cohort) taskFilter.cohort = query.cohort;
  if (query.weekNumber !== undefined) taskFilter.weekNumber = query.weekNumber;

  if (query.domain) {
    if (allowedDomains && !allowedDomains.includes(query.domain.toLowerCase())) {
      throw new AppError(403, 'Forbidden: you are not assigned to this domain');
    }
    taskFilter.domain = new RegExp(`^${query.domain.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');
  }

  const matchingTasks = await Task.find(taskFilter).select('_id domain');
  const filteredTaskIds = matchingTasks
    .filter((t) => !allowedDomains || allowedDomains.includes(t.domain.toLowerCase()))
    .map((t) => t._id);

  const submissions = await Submission.find({
    status: { $in: ['submitted', 'late'] },
    task: { $in: filteredTaskIds },
  })
    .populate('task', 'weekNumber title domain cohort dueAt')
    .populate({
      path: 'intern',
      select: 'domain cohort user',
      populate: { path: 'user', select: 'name email' },
    })
    .sort({ submittedAt: 1 });

  const queue = submissions.map((s) => ({
    id: s._id.toString(),
    links: s.links,
    note: s.note,
    submittedAt: s.submittedAt,
    isLate: s.isLate,
    status: s.status,
    task: isPopulatedTask(s.task)
      ? {
          id: s.task._id.toString(),
          weekNumber: s.task.weekNumber,
          title: s.task.title,
          domain: s.task.domain,
          cohort: s.task.cohort.toString(),
          dueAt: s.task.dueAt,
        }
      : null,
    intern: isPopulatedIntern(s.intern)
      ? {
          id: s.intern._id.toString(),
          domain: s.intern.domain,
          cohort: s.intern.cohort,
          user: isPopulatedUser(s.intern.user)
            ? {
                id: s.intern.user._id.toString(),
                name: s.intern.user.name,
                email: s.intern.user.email,
              }
            : null,
        }
      : null,
  }));

  return { queue, total: queue.length };
}

export async function submitReview(
  input: SubmitReviewInput,
  requester: { userId: string; role: UserRole }
) {
  const submission = await Submission.findById(input.submissionId)
    .populate('task', 'weekNumber title domain cohort dueAt')
    .populate('intern', 'domain cohort user');

  if (!submission) {
    throw new AppError(404, 'Submission not found');
  }

  const allowedDomains = await getReviewerAllowedDomains(requester.userId, requester.role);
  if (allowedDomains) {
    const taskDomain = isPopulatedTask(submission.task) ? submission.task.domain : '';
    const internDomain = isPopulatedIntern(submission.intern) ? submission.intern.domain : '';
    const effectiveDomain = (taskDomain || internDomain).toLowerCase();
    if (!allowedDomains.includes(effectiveDomain)) {
      throw new AppError(403, 'Forbidden: you are not assigned to this domain');
    }
  }

  const totalScore =
    input.scores.codeQuality +
    input.scores.completeness +
    input.scores.documentation +
    input.scores.timeliness;

  const scoresWithTotal = {
    ...input.scores,
    totalScore,
  };

  let review = await Review.findOne({ submission: submission._id });
  const isUpdate = Boolean(review);

  if (review) {
    review.reviewer = requester.userId as unknown as IReview['reviewer'];
    review.scores = scoresWithTotal;
    review.outcome = input.outcome as ReviewOutcome;
    review.feedback = input.feedback;
    review.reviewedAt = new Date();
    await review.save();
  } else {
    review = await Review.create({
      submission: submission._id,
      reviewer: requester.userId,
      scores: scoresWithTotal,
      outcome: input.outcome,
      feedback: input.feedback,
      reviewedAt: new Date(),
    });
  }

  submission.status = input.outcome;
  await submission.save();

  if (input.outcome === 'approved') {
    const internIdStr = isPopulatedIntern(submission.intern)
      ? submission.intern._id.toString()
      : submission.intern.toString();
    await checkAndIssueCertificate(internIdStr);
  }

  const populated = await review.populate([
    { path: 'reviewer', select: 'name email' },
    {
      path: 'submission',
      populate: [
        { path: 'task', select: 'weekNumber title domain dueAt' },
        {
          path: 'intern',
          select: 'domain cohort user',
          populate: { path: 'user', select: 'name email' },
        },
      ],
    },
  ]);

  const populatedSub = populated.submission as unknown as ISubmission;
  const populatedTask = isPopulatedTask(populatedSub?.task) ? populatedSub.task : null;
  const populatedIntern = isPopulatedIntern(populatedSub?.intern) ? populatedSub.intern : null;
  const internUser = populatedIntern && isPopulatedUser(populatedIntern.user) ? populatedIntern.user : null;

  await recordAuditLog({
    actor: populated.reviewer ? String((populated.reviewer as IUser)._id || populated.reviewer) : null,
    actorRole: 'reviewer',
    action: 'REVIEW_SUBMITTED',
    entityType: 'Review',
    entityId: populated._id.toString(),
    metadata: {
      submissionId: submission._id.toString(),
      outcome: populated.outcome,
      totalScore: populated.scores.totalScore,
      isUpdate,
    },
  });

  const internEmail = internUser?.email;
  if (internEmail && populatedTask) {
    await sendReviewCompletedEmail({
      to: internEmail,
      internName: internUser?.name || 'Intern',
      weekNumber: populatedTask.weekNumber,
      taskTitle: populatedTask.title,
      outcome: populated.outcome,
      totalScore: populated.scores.totalScore,
      feedback: populated.feedback,
    });
  }

  return {
    review: {
      id: populated._id.toString(),
      scores: populated.scores,
      outcome: populated.outcome,
      feedback: populated.feedback,
      reviewedAt: populated.reviewedAt,
      reviewer: isPopulatedUser(populated.reviewer)
        ? {
            id: populated.reviewer._id.toString(),
            name: populated.reviewer.name,
            email: populated.reviewer.email,
          }
        : null,
      submissionId: submission._id.toString(),
      submissionStatus: submission.status,
    },
    isUpdate,
  };
}

export async function listCompletedReviews(requester: { userId: string; role: UserRole }) {
  const allowedDomains = await getReviewerAllowedDomains(requester.userId, requester.role);

  const docs = await Review.find({})
    .populate('reviewer', 'name email')
    .populate({
      path: 'submission',
      populate: [
        { path: 'task', select: 'weekNumber title domain dueAt' },
        {
          path: 'intern',
          select: 'domain cohort user',
          populate: { path: 'user', select: 'name email' },
        },
      ],
    })
    .sort({ reviewedAt: -1 });

  const filtered = docs.filter((r) => {
    if (!allowedDomains) return true;
    const sub = r.submission as unknown as ISubmission;
    if (!sub || !isPopulatedTask(sub.task)) return false;
    return allowedDomains.includes(sub.task.domain.toLowerCase());
  });

  const reviews = filtered.map((r) => {
    const sub = r.submission as unknown as ISubmission;
    return {
      id: r._id.toString(),
      scores: r.scores,
      outcome: r.outcome,
      feedback: r.feedback,
      reviewedAt: r.reviewedAt,
      reviewer: isPopulatedUser(r.reviewer)
        ? {
            id: r.reviewer._id.toString(),
            name: r.reviewer.name,
            email: r.reviewer.email,
          }
        : null,
      submission: sub
        ? {
            id: sub._id.toString(),
            links: sub.links,
            status: sub.status,
            isLate: sub.isLate,
            submittedAt: sub.submittedAt,
            task: isPopulatedTask(sub.task)
              ? {
                  id: sub.task._id.toString(),
                  weekNumber: sub.task.weekNumber,
                  title: sub.task.title,
                  domain: sub.task.domain,
                }
              : null,
            intern: isPopulatedIntern(sub.intern)
              ? {
                  id: sub.intern._id.toString(),
                  domain: sub.intern.domain,
                  cohort: sub.intern.cohort,
                  user: isPopulatedUser(sub.intern.user)
                    ? {
                        id: sub.intern.user._id.toString(),
                        name: sub.intern.user.name,
                        email: sub.intern.user.email,
                      }
                    : null,
                }
              : null,
          }
        : null,
    };
  });

  return { reviews, total: reviews.length };
}

export async function getReviewBySubmission(
  submissionId: string,
  requester: { userId: string; role: UserRole }
) {
  const validId = objectIdSchema.parse(submissionId);
  const submission = await Submission.findById(validId)
    .populate('task', 'domain')
    .populate('intern', 'user domain');

  if (!submission) {
    throw new AppError(404, 'Submission not found');
  }

  if (requester.role === 'intern') {
    const internDoc = isPopulatedIntern(submission.intern) ? submission.intern : null;
    if (!internDoc || internDoc.user.toString() !== requester.userId) {
      throw new AppError(403, 'Forbidden: you can only view reviews for your own submissions');
    }
  } else if (requester.role === 'reviewer') {
    const allowedDomains = await getReviewerAllowedDomains(requester.userId, requester.role);
    if (allowedDomains && isPopulatedTask(submission.task)) {
      if (!allowedDomains.includes(submission.task.domain.toLowerCase())) {
        throw new AppError(403, 'Forbidden: you are not assigned to this domain');
      }
    }
  }

  const review = await Review.findOne({ submission: validId }).populate('reviewer', 'name email');
  if (!review) {
    throw new AppError(404, 'Review not found for this submission');
  }

  return {
    review: {
      id: review._id.toString(),
      submissionId: validId,
      scores: review.scores,
      outcome: review.outcome,
      feedback: review.feedback,
      reviewedAt: review.reviewedAt,
      reviewer: isPopulatedUser(review.reviewer)
        ? {
            id: review.reviewer._id.toString(),
            name: review.reviewer.name,
            email: review.reviewer.email,
          }
        : null,
    },
  };
}

export async function getInternTimeline(
  targetId: string,
  mode: 'me' | 'byInternId',
  requester: { userId: string; role: UserRole }
) {
  const intern =
    mode === 'me'
      ? await Intern.findOne({ user: requester.userId }).populate('user', 'name email role')
      : await Intern.findById(objectIdSchema.parse(targetId)).populate('user', 'name email role');

  if (!intern) {
    throw new AppError(404, 'Intern profile not found');
  }

  if (requester.role === 'intern') {
    const ownerId = isPopulatedUser(intern.user)
      ? intern.user._id.toString()
      : intern.user.toString();
    if (ownerId !== requester.userId) {
      throw new AppError(403, 'Forbidden: you can only view your own timeline');
    }
  } else if (requester.role === 'reviewer') {
    const allowedDomains = await getReviewerAllowedDomains(requester.userId, requester.role);
    if (allowedDomains && !allowedDomains.includes(intern.domain.toLowerCase())) {
      throw new AppError(403, 'Forbidden: you are not assigned to this domain');
    }
  }

  let cohortId = intern.cohortId;
  if (!cohortId && intern.cohort && intern.cohort !== 'Unassigned') {
    const matched = await Cohort.findOne({ name: intern.cohort }).select('_id');
    cohortId = matched?._id ?? null;
  }

  const releasedTasks = cohortId
    ? await Task.find({
        cohort: cohortId,
        domain: intern.domain,
        releaseAt: { $lte: new Date() },
      }).sort({ weekNumber: 1 })
    : [];

  const submissions = await Submission.find({ intern: intern._id });
  const submissionByTaskId = new Map<string, ISubmission>();
  for (const sub of submissions) {
    submissionByTaskId.set(sub.task.toString(), sub);
  }

  const submissionIds = submissions.map((s) => s._id);
  const reviews = await Review.find({ submission: { $in: submissionIds } }).populate(
    'reviewer',
    'name email'
  );
  const reviewBySubmissionId = new Map<string, IReview>();
  for (const rev of reviews) {
    reviewBySubmissionId.set(rev.submission.toString(), rev);
  }

  let submittedCount = 0;
  let approvedCount = 0;
  let changesRequestedCount = 0;
  let scoreSum = 0;
  let scoredCount = 0;

  const timeline = releasedTasks.map((task) => {
    const sub = submissionByTaskId.get(task._id.toString()) ?? null;
    const rev = sub ? (reviewBySubmissionId.get(sub._id.toString()) ?? null) : null;

    if (sub) {
      submittedCount += 1;
      if (sub.status === 'approved') approvedCount += 1;
      if (sub.status === 'changes_requested') changesRequestedCount += 1;
    }
    if (rev) {
      scoreSum += rev.scores.totalScore;
      scoredCount += 1;
    }

    return {
      task: {
        id: task._id.toString(),
        weekNumber: task.weekNumber,
        title: task.title,
        brief: task.brief,
        domain: task.domain,
        releaseAt: task.releaseAt,
        dueAt: task.dueAt,
        latePolicy: task.latePolicy,
      },
      submission: sub
        ? {
            id: sub._id.toString(),
            links: sub.links,
            note: sub.note,
            submittedAt: sub.submittedAt,
            isLate: sub.isLate,
            status: sub.status,
          }
        : null,
      review: rev
        ? {
            id: rev._id.toString(),
            scores: rev.scores,
            outcome: rev.outcome,
            feedback: rev.feedback,
            reviewedAt: rev.reviewedAt,
            reviewer: isPopulatedUser(rev.reviewer)
              ? {
                  id: rev.reviewer._id.toString(),
                  name: reviewReviewerName(rev.reviewer),
                }
              : null,
          }
        : null,
    };
  });

  const averageScore = scoredCount > 0 ? Number((scoreSum / scoredCount).toFixed(2)) : null;

  return {
    summary: {
      totalReleasedTasks: releasedTasks.length,
      submittedCount,
      approvedCount,
      changesRequestedCount,
      averageScore,
    },
    timeline,
  };
}

function reviewReviewerName(reviewer: IUser): string {
  return reviewer.name;
}
