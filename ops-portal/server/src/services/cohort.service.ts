import { z } from 'zod';
import { AppError } from '../middleware/error.middleware';
import { Cohort, CohortStatus, ICohort } from '../models/Cohort';
import { Intern } from '../models/Intern';
import { objectIdSchema } from './intern.service';

export const cohortStatusSchema = z.enum(['upcoming', 'active', 'completed']);

const domainsArraySchema = z
  .array(z.string().trim().min(2, 'Domain name must be at least 2 characters'))
  .min(1, 'At least one domain is required')
  .transform((arr) => Array.from(new Set(arr.map((d) => d.trim()))));

export const createCohortSchema = z.object({
  name: z.string().trim().min(2, 'Cohort name must be at least 2 characters long'),
  startDate: z.coerce.date({ invalid_type_error: 'Invalid startDate' }),
  domains: domainsArraySchema,
  status: cohortStatusSchema.optional(),
});

export const updateCohortSchema = z
  .object({
    name: z.string().trim().min(2, 'Cohort name must be at least 2 characters long').optional(),
    startDate: z.coerce.date({ invalid_type_error: 'Invalid startDate' }).optional(),
    domains: domainsArraySchema.optional(),
    status: cohortStatusSchema.optional(),
  })
  .refine(
    (data) =>
      data.name !== undefined ||
      data.startDate !== undefined ||
      data.domains !== undefined ||
      data.status !== undefined,
    { message: 'At least one field must be provided for update' }
  );

export const listCohortsQuerySchema = z.object({
  search: z.string().trim().optional(),
  status: cohortStatusSchema.optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
});

export type CreateCohortInput = z.infer<typeof createCohortSchema>;
export type UpdateCohortInput = z.infer<typeof updateCohortSchema>;
export type ListCohortsQuery = z.infer<typeof listCohortsQuerySchema>;

export interface CohortDTO {
  id: string;
  name: string;
  startDate: Date;
  domains: string[];
  status: CohortStatus;
  createdAt: Date;
  updatedAt: Date;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function toCohortDTO(cohort: ICohort): CohortDTO {
  return {
    id: cohort._id.toString(),
    name: cohort.name,
    startDate: cohort.startDate,
    domains: cohort.domains,
    status: cohort.status,
    createdAt: cohort.createdAt,
    updatedAt: cohort.updatedAt,
  };
}

export async function createCohort(input: CreateCohortInput): Promise<{ cohort: CohortDTO }> {
  const existing = await Cohort.findOne({
    name: new RegExp(`^${escapeRegex(input.name)}$`, 'i'),
  });
  if (existing) {
    throw new AppError(409, 'A cohort with this name already exists');
  }

  const created = await Cohort.create({
    name: input.name,
    startDate: input.startDate,
    domains: input.domains,
    status: input.status ?? 'active',
  });

  return { cohort: toCohortDTO(created) };
}

export async function listCohorts(query: ListCohortsQuery): Promise<{
  cohorts: CohortDTO[];
  pagination: { total: number; page: number; limit: number; totalPages: number };
}> {
  const filter: Record<string, unknown> = {};

  if (query.status) {
    filter.status = query.status;
  }

  if (query.search) {
    const regex = new RegExp(escapeRegex(query.search), 'i');
    filter.$or = [{ name: regex }, { domains: regex }];
  }

  const total = await Cohort.countDocuments(filter);
  const totalPages = Math.max(1, Math.ceil(total / query.limit));
  const skip = (query.page - 1) * query.limit;

  const docs = await Cohort.find(filter)
    .sort({ startDate: -1, createdAt: -1 })
    .skip(skip)
    .limit(query.limit);

  return {
    cohorts: docs.map(toCohortDTO),
    pagination: {
      total,
      page: query.page,
      limit: query.limit,
      totalPages,
    },
  };
}

export async function getCohortById(cohortId: string): Promise<{
  cohort: CohortDTO;
  domainCounts: Record<string, number>;
  totalInterns: number;
}> {
  const id = objectIdSchema.parse(cohortId);
  const cohort = await Cohort.findById(id);
  if (!cohort) {
    throw new AppError(404, 'Cohort not found');
  }

  const interns = await Intern.find({
    $or: [{ cohortId: cohort._id }, { cohort: cohort.name }],
  }).select('domain');

  const domainCounts: Record<string, number> = {};
  for (const domain of cohort.domains) {
    domainCounts[domain] = 0;
  }
  for (const intern of interns) {
    domainCounts[intern.domain] = (domainCounts[intern.domain] ?? 0) + 1;
  }

  return {
    cohort: toCohortDTO(cohort),
    domainCounts,
    totalInterns: interns.length,
  };
}

export async function updateCohort(
  cohortId: string,
  input: UpdateCohortInput
): Promise<{ cohort: CohortDTO }> {
  const id = objectIdSchema.parse(cohortId);
  const cohort = await Cohort.findById(id);
  if (!cohort) {
    throw new AppError(404, 'Cohort not found');
  }

  if (input.name !== undefined && input.name.toLowerCase() !== cohort.name.toLowerCase()) {
    const duplicate = await Cohort.findOne({
      _id: { $ne: cohort._id },
      name: new RegExp(`^${escapeRegex(input.name)}$`, 'i'),
    });
    if (duplicate) {
      throw new AppError(409, 'A cohort with this name already exists');
    }
    const previousName = cohort.name;
    cohort.name = input.name;
    await Intern.updateMany(
      { $or: [{ cohortId: cohort._id }, { cohort: previousName }] },
      { $set: { cohort: input.name, cohortId: cohort._id } }
    );
  }

  if (input.startDate !== undefined) {
    cohort.startDate = input.startDate;
  }
  if (input.domains !== undefined) {
    cohort.domains = input.domains;
  }
  if (input.status !== undefined) {
    cohort.status = input.status;
  }

  await cohort.save();
  return { cohort: toCohortDTO(cohort) };
}

export async function deleteCohort(
  cohortId: string
): Promise<{ message: string; id: string }> {
  const id = objectIdSchema.parse(cohortId);
  const cohort = await Cohort.findById(id);
  if (!cohort) {
    throw new AppError(404, 'Cohort not found');
  }

  const assignedCount = await Intern.countDocuments({
    $or: [{ cohortId: cohort._id }, { cohort: cohort.name }],
  });
  if (assignedCount > 0) {
    throw new AppError(
      400,
      `Cannot delete cohort while ${assignedCount} intern(s) are assigned to it`
    );
  }

  await Cohort.findByIdAndDelete(id);
  return {
    message: 'Cohort deleted successfully',
    id,
  };
}
