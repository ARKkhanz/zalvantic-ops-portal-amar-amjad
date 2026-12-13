import { z } from 'zod';
import { AppError } from '../middleware/error.middleware';
import { Cohort } from '../models/Cohort';
import { IIntern, Intern } from '../models/Intern';
import { ISubmission, Submission, SubmissionStatus } from '../models/Submission';
import { ITask, Task } from '../models/Task';
import { IUser } from '../models/User';
import { recordAuditLog } from './audit.service';
import { objectIdSchema } from './intern.service';

export const submissionStatusSchema = z.enum([
  'submitted',
  'late',
  'approved',
  'changes_requested',
]);

export const submitWorkSchema = z.object({
  links: z
    .array(
      z
        .string()
        .trim()
        .url('Each link must be a valid URL')
        .refine(
          (url) => url.startsWith('http://') || url.startsWith('https://'),
          'Links must start with http:// or https://'
        )
    )
    .min(1, 'At least one submission link is required'),
  note: z.string().trim().optional().default(''),
});

export const listSubmissionsQuerySchema = z.object({
  taskId: objectIdSchema.optional(),
  cohort: objectIdSchema.optional(),
  domain: z.string().trim().min(1).optional(),
  status: submissionStatusSchema.optional(),
  isLate: z.enum(['true', 'false']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
});

export type SubmitWorkInput = z.infer<typeof submitWorkSchema>;
export type ListSubmissionsQuery = z.infer<typeof listSubmissionsQuerySchema>;

function isPopulatedTask(task: ISubmission['task']): task is ITask {
  return typeof task === 'object' && task !== null && 'title' in task;
}

function isPopulatedIntern(intern: ISubmission['intern']): intern is IIntern {
  return typeof intern === 'object' && intern !== null && 'domain' in intern;
}

function isPopulatedUser(user: IIntern['user']): user is IUser {
  return typeof user === 'object' && user !== null && 'email' in user;
}

export interface SubmissionDTO {
  id: string;
  task:
    | string
    | {
        id: string;
        weekNumber: number;
        title: string;
        domain: string;
        dueAt: Date;
        releaseAt: Date;
      };
  intern:
    | string
    | {
        id: string;
        domain: string;
        cohort: string;
        user: { id: string; name: string; email: string } | null;
      };
  links: string[];
  note: string;
  submittedAt: Date;
  isLate: boolean;
  status: SubmissionStatus;
  createdAt: Date;
  updatedAt: Date;
}

function toSubmissionDTO(doc: ISubmission): SubmissionDTO {
  const taskVal = isPopulatedTask(doc.task)
    ? {
        id: doc.task._id.toString(),
        weekNumber: doc.task.weekNumber,
        title: doc.task.title,
        domain: doc.task.domain,
        dueAt: doc.task.dueAt,
        releaseAt: doc.task.releaseAt,
      }
    : doc.task.toString();

  const internVal = isPopulatedIntern(doc.intern)
    ? {
        id: doc.intern._id.toString(),
        domain: doc.intern.domain,
        cohort: doc.intern.cohort,
        user: isPopulatedUser(doc.intern.user)
          ? {
              id: doc.intern.user._id.toString(),
              name: doc.intern.user.name,
              email: doc.intern.user.email,
            }
          : null,
      }
    : doc.intern.toString();

  return {
    id: doc._id.toString(),
    task: taskVal,
    intern: internVal,
    links: doc.links,
    note: doc.note,
    submittedAt: doc.submittedAt,
    isLate: doc.isLate,
    status: doc.status,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export async function submitToTask(
  taskId: string,
  userId: string,
  input: SubmitWorkInput
): Promise<{ submission: SubmissionDTO; isResubmission: boolean }> {
  const validTaskId = objectIdSchema.parse(taskId);

  const intern = await Intern.findOne({ user: userId });
  if (!intern) {
    throw new AppError(404, 'Intern profile not found');
  }

  if (intern.status !== 'active') {
    throw new AppError(403, 'Only active interns can submit work');
  }

  const task = await Task.findById(validTaskId);
  if (!task) {
    throw new AppError(404, 'Task not found');
  }

  let internCohortId = intern.cohortId?.toString();
  if (!internCohortId && intern.cohort && intern.cohort !== 'Unassigned') {
    const matchedCohort = await Cohort.findOne({ name: intern.cohort }).select('_id');
    internCohortId = matchedCohort?._id.toString();
  }

  const matchesCohort = internCohortId === task.cohort.toString();
  const matchesDomain = intern.domain.toLowerCase() === task.domain.toLowerCase();
  if (!matchesCohort || !matchesDomain) {
    throw new AppError(403, 'Task does not belong to your cohort or domain');
  }

  const now = new Date();
  if (now < task.releaseAt) {
    throw new AppError(403, 'Task has not been released yet');
  }

  const isLate = now > task.dueAt;
  if (isLate && task.latePolicy === 'block_late') {
    const cutoff = new Date(task.dueAt.getTime() + (task.gracePeriodHours || 0) * 3600 * 1000);
    if (now > cutoff) {
      throw new AppError(403, 'Submission deadline has passed and late submissions are closed');
    }
  }

  const status: SubmissionStatus = isLate ? 'late' : 'submitted';

  const existing = await Submission.findOne({ task: task._id, intern: intern._id });
  if (existing) {
    if (existing.status === 'approved') {
      throw new AppError(400, 'Approved submissions cannot be modified');
    }
    existing.links = input.links;
    existing.note = input.note;
    existing.submittedAt = now;
    existing.isLate = isLate;
    existing.status = status;
    await existing.save();

    await recordAuditLog({
      actor: userId,
      actorRole: 'intern',
      action: 'SUBMISSION_CREATED',
      entityType: 'Submission',
      entityId: existing._id.toString(),
      metadata: {
        taskId: task._id.toString(),
        internId: intern._id.toString(),
        isLate,
        isResubmission: true,
      },
    });

    const populated = await existing.populate([
      { path: 'task', select: 'weekNumber title domain dueAt releaseAt' },
      {
        path: 'intern',
        select: 'domain cohort user',
        populate: { path: 'user', select: 'name email' },
      },
    ]);

    return { submission: toSubmissionDTO(populated), isResubmission: true };
  }

  const created = await Submission.create({
    task: task._id,
    intern: intern._id,
    links: input.links,
    note: input.note,
    submittedAt: now,
    isLate,
    status,
  });

  await recordAuditLog({
    actor: userId,
    actorRole: 'intern',
    action: 'SUBMISSION_CREATED',
    entityType: 'Submission',
    entityId: created._id.toString(),
    metadata: {
      taskId: task._id.toString(),
      internId: intern._id.toString(),
      isLate,
      isResubmission: false,
    },
  });

  const populated = await created.populate([
    { path: 'task', select: 'weekNumber title domain dueAt releaseAt' },
    {
      path: 'intern',
      select: 'domain cohort user',
      populate: { path: 'user', select: 'name email' },
    },
  ]);

  return { submission: toSubmissionDTO(populated), isResubmission: false };
}

export async function getMySubmissions(userId: string): Promise<{ submissions: SubmissionDTO[] }> {
  const intern = await Intern.findOne({ user: userId });
  if (!intern) {
    throw new AppError(404, 'Intern profile not found');
  }

  const docs = await Submission.find({ intern: intern._id })
    .populate('task', 'weekNumber title domain dueAt releaseAt')
    .sort({ submittedAt: -1 });

  return {
    submissions: docs.map(toSubmissionDTO),
  };
}

export async function listSubmissions(query: ListSubmissionsQuery): Promise<{
  submissions: SubmissionDTO[];
  total: number;
  pagination: { total: number; page: number; limit: number; totalPages: number };
}> {
  const filter: Record<string, unknown> = {};

  if (query.taskId) {
    filter.task = query.taskId;
  }
  if (query.status) {
    filter.status = query.status;
  }
  if (query.isLate !== undefined) {
    filter.isLate = query.isLate === 'true';
  }

  if (query.cohort || query.domain) {
    const taskFilter: Record<string, unknown> = {};
    if (query.cohort) taskFilter.cohort = query.cohort;
    if (query.domain) taskFilter.domain = query.domain;
    const matchingTasks = await Task.find(taskFilter).select('_id');
    const taskIds = matchingTasks.map((t) => t._id);

    if (query.taskId) {
      const requestedInSet = taskIds.some((id) => id.toString() === query.taskId);
      if (!requestedInSet) {
        return {
          submissions: [],
          total: 0,
          pagination: { total: 0, page: query.page, limit: query.limit, totalPages: 1 },
        };
      }
    } else {
      filter.task = { $in: taskIds };
    }
  }

  const total = await Submission.countDocuments(filter);
  const totalPages = Math.max(1, Math.ceil(total / query.limit));
  const skip = (query.page - 1) * query.limit;

  const docs = await Submission.find(filter)
    .populate('task', 'weekNumber title domain dueAt releaseAt')
    .populate({
      path: 'intern',
      select: 'domain cohort user',
      populate: { path: 'user', select: 'name email' },
    })
    .sort({ submittedAt: -1 })
    .skip(skip)
    .limit(query.limit);

  return {
    submissions: docs.map(toSubmissionDTO),
    total,
    pagination: {
      total,
      page: query.page,
      limit: query.limit,
      totalPages,
    },
  };
}
