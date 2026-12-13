import { z } from 'zod';
import { AppError } from '../middleware/error.middleware';
import { Cohort, CohortStatus, ICohort } from '../models/Cohort';
import { Intern } from '../models/Intern';
import { ITask, LatePolicy, Task } from '../models/Task';
import { UserRole } from '../models/User';
import { recordAuditLog } from './audit.service';
import { objectIdSchema } from './intern.service';

export const latePolicySchema = z.enum(['allow_late', 'block_late']);

export const createTaskSchema = z
  .object({
    cohort: objectIdSchema,
    domain: z.string().trim().min(2, 'Domain is required'),
    weekNumber: z.coerce.number().int().min(1, 'Week must be 1–8').max(8, 'Week must be 1–8'),
    title: z.string().trim().min(3, 'Title must be at least 3 characters long'),
    brief: z.string().trim().min(1, 'Task brief is required'),
    releaseAt: z.coerce.date({ invalid_type_error: 'Invalid releaseAt date' }),
    dueAt: z.coerce.date({ invalid_type_error: 'Invalid dueAt date' }),
    latePolicy: latePolicySchema.default('allow_late'),
    gracePeriodHours: z.coerce.number().min(0).default(0),
  })
  .refine((data) => data.dueAt > data.releaseAt, {
    message: 'dueAt must be after releaseAt',
    path: ['dueAt'],
  });

export const updateTaskSchema = z
  .object({
    title: z.string().trim().min(3, 'Title must be at least 3 characters long').optional(),
    brief: z.string().trim().min(1, 'Task brief is required').optional(),
    releaseAt: z.coerce.date({ invalid_type_error: 'Invalid releaseAt date' }).optional(),
    dueAt: z.coerce.date({ invalid_type_error: 'Invalid dueAt date' }).optional(),
    latePolicy: latePolicySchema.optional(),
    gracePeriodHours: z.coerce.number().min(0).optional(),
  })
  .refine(
    (data) =>
      data.title !== undefined ||
      data.brief !== undefined ||
      data.releaseAt !== undefined ||
      data.dueAt !== undefined ||
      data.latePolicy !== undefined ||
      data.gracePeriodHours !== undefined,
    { message: 'At least one field must be provided for update' }
  );

export const listTasksQuerySchema = z.object({
  cohort: objectIdSchema.optional(),
  domain: z.string().trim().min(1).optional(),
  weekNumber: z.coerce.number().int().min(1).max(8).optional(),
  includeUpcoming: z.enum(['true', 'false']).optional(),
});

export type CreateTaskInput = z.infer<typeof createTaskSchema>;
export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;
export type ListTasksQuery = z.infer<typeof listTasksQuerySchema>;

export interface TaskCohortSummaryDTO {
  id: string;
  name: string;
  startDate: Date;
  domains: string[];
  status: CohortStatus;
}

export interface TaskDTO {
  id: string;
  cohort: TaskCohortSummaryDTO;
  domain: string;
  weekNumber: number;
  title: string;
  brief: string;
  releaseAt: Date;
  dueAt: Date;
  latePolicy: LatePolicy;
  gracePeriodHours: number;
  isReleased: boolean;
  createdAt: Date;
  updatedAt: Date;
}

function isPopulatedCohort(cohort: ITask['cohort']): cohort is ICohort {
  return typeof cohort === 'object' && cohort !== null && 'domains' in cohort;
}

export function toTaskDTO(task: ITask): TaskDTO {
  if (!isPopulatedCohort(task.cohort)) {
    throw new Error('Task cohort must be populated before serialization');
  }

  const now = new Date();
  return {
    id: task._id.toString(),
    cohort: {
      id: task.cohort._id.toString(),
      name: task.cohort.name,
      startDate: task.cohort.startDate,
      domains: task.cohort.domains,
      status: task.cohort.status,
    },
    domain: task.domain,
    weekNumber: task.weekNumber,
    title: task.title,
    brief: task.brief,
    releaseAt: task.releaseAt,
    dueAt: task.dueAt,
    latePolicy: task.latePolicy,
    gracePeriodHours: task.gracePeriodHours,
    isReleased: task.releaseAt <= now,
    createdAt: task.createdAt,
    updatedAt: task.updatedAt,
  };
}

export async function createTask(input: CreateTaskInput): Promise<{ task: TaskDTO }> {
  const cohort = await Cohort.findById(input.cohort);
  if (!cohort) {
    throw new AppError(404, 'Cohort not found');
  }

  const canonicalDomain = cohort.domains.find(
    (d) => d.toLowerCase() === input.domain.toLowerCase()
  );
  if (!canonicalDomain) {
    throw new AppError(400, `Domain "${input.domain}" is not configured for ${cohort.name}`);
  }

  const duplicate = await Task.findOne({
    cohort: cohort._id,
    domain: canonicalDomain,
    weekNumber: input.weekNumber,
  });
  if (duplicate) {
    throw new AppError(
      409,
      `Task for Week ${input.weekNumber} already exists in ${cohort.name} (${canonicalDomain})`
    );
  }

  const isAlreadyReleased = input.releaseAt <= new Date();
  const created = await Task.create({
    cohort: cohort._id,
    domain: canonicalDomain,
    weekNumber: input.weekNumber,
    title: input.title,
    brief: input.brief,
    releaseAt: input.releaseAt,
    dueAt: input.dueAt,
    latePolicy: input.latePolicy,
    gracePeriodHours: input.gracePeriodHours,
    isReleased: isAlreadyReleased,
  });

  await recordAuditLog({
    actor: null,
    actorRole: 'admin',
    action: 'TASK_CREATED',
    entityType: 'Task',
    entityId: created._id.toString(),
    metadata: {
      cohort: cohort.name,
      domain: canonicalDomain,
      weekNumber: input.weekNumber,
      title: input.title,
    },
  });

  const populated = await created.populate('cohort', 'name startDate domains status');
  return { task: toTaskDTO(populated) };
}

export async function listTasks(
  query: ListTasksQuery,
  requester: { userId: string; role: UserRole }
): Promise<{ tasks: TaskDTO[] }> {
  const filter: Record<string, unknown> = {};

  if (requester.role === 'intern') {
    const intern = await Intern.findOne({ user: requester.userId });
    if (!intern) {
      return { tasks: [] };
    }

    let cohortId = intern.cohortId;
    if (!cohortId && intern.cohort && intern.cohort !== 'Unassigned') {
      const matched = await Cohort.findOne({ name: intern.cohort }).select('_id');
      cohortId = matched?._id ?? null;
    }

    if (!cohortId) {
      return { tasks: [] };
    }

    filter.cohort = cohortId;
    filter.domain = intern.domain;
    if (query.includeUpcoming !== 'true') {
      filter.releaseAt = { $lte: new Date() };
    }
  } else {
    if (query.cohort) filter.cohort = query.cohort;
    if (query.domain) filter.domain = query.domain;
  }

  if (query.weekNumber !== undefined) {
    filter.weekNumber = query.weekNumber;
  }

  const docs = await Task.find(filter)
    .populate('cohort', 'name startDate domains status')
    .sort({ weekNumber: 1, createdAt: -1 });

  return {
    tasks: docs.filter((d) => isPopulatedCohort(d.cohort)).map(toTaskDTO),
  };
}

export async function getTaskById(
  taskId: string,
  requester: { userId: string; role: UserRole }
): Promise<{ task: TaskDTO }> {
  const id = objectIdSchema.parse(taskId);
  const task = await Task.findById(id).populate('cohort', 'name startDate domains status');
  if (!task || !isPopulatedCohort(task.cohort)) {
    throw new AppError(404, 'Task not found');
  }

  if (requester.role === 'intern') {
    const intern = await Intern.findOne({ user: requester.userId });
    if (!intern) {
      throw new AppError(403, 'Forbidden: insufficient permissions');
    }

    const internCohortId = intern.cohortId?.toString();
    const matchesCohort =
      (internCohortId && internCohortId === task.cohort._id.toString()) ||
      intern.cohort === task.cohort.name;
    const matchesDomain = intern.domain.toLowerCase() === task.domain.toLowerCase();

    if (!matchesCohort || !matchesDomain) {
      throw new AppError(403, 'Forbidden: task belongs to a different cohort or domain');
    }

    if (task.releaseAt > new Date()) {
      throw new AppError(403, 'Task has not been released yet');
    }
  }

  return { task: toTaskDTO(task) };
}

export async function updateTask(
  taskId: string,
  input: UpdateTaskInput
): Promise<{ task: TaskDTO }> {
  const id = objectIdSchema.parse(taskId);
  const task = await Task.findById(id);
  if (!task) {
    throw new AppError(404, 'Task not found');
  }

  const nextReleaseAt = input.releaseAt ?? task.releaseAt;
  const nextDueAt = input.dueAt ?? task.dueAt;
  if (nextDueAt <= nextReleaseAt) {
    throw new AppError(400, 'dueAt must be after releaseAt');
  }

  if (input.title !== undefined) task.title = input.title;
  if (input.brief !== undefined) task.brief = input.brief;
  if (input.releaseAt !== undefined) task.releaseAt = input.releaseAt;
  if (input.dueAt !== undefined) task.dueAt = input.dueAt;
  if (input.latePolicy !== undefined) task.latePolicy = input.latePolicy;
  if (input.gracePeriodHours !== undefined) task.gracePeriodHours = input.gracePeriodHours;

  await task.save();
  const populated = await task.populate('cohort', 'name startDate domains status');
  return { task: toTaskDTO(populated) };
}

export async function deleteTask(taskId: string): Promise<{ message: string; id: string }> {
  const id = objectIdSchema.parse(taskId);
  const deleted = await Task.findByIdAndDelete(id);
  if (!deleted) {
    throw new AppError(404, 'Task not found');
  }

  return {
    message: 'Task deleted successfully',
    id,
  };
}
