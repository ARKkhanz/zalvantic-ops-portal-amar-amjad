import bcrypt from 'bcrypt';
import { parse } from 'csv-parse/sync';
import { z } from 'zod';
import { AppError } from '../middleware/error.middleware';
import { Cohort, CohortStatus, ICohort } from '../models/Cohort';
import { IIntern, Intern, InternStatus } from '../models/Intern';
import { IUser, User, UserRole } from '../models/User';

const SALT_ROUNDS = 10;
const DEFAULT_INTERN_PASSWORD = 'InternTempPassword123!';

export const internStatusSchema = z.enum(['active', 'inactive', 'completed', 'dropped']);

export const objectIdSchema = z
  .string()
  .regex(/^[0-9a-fA-F]{24}$/, 'Invalid MongoDB ObjectId format');

const baseInternFields = {
  domain: z.string().trim().min(2, 'Domain must be at least 2 characters long'),
  cohort: z.string().trim().min(1, 'Cohort cannot be empty').optional(),
  cohortId: objectIdSchema.optional(),
  status: internStatusSchema.optional(),
};

const createWithExistingUserSchema = z
  .object({
    userId: objectIdSchema,
    ...baseInternFields,
  })
  .strict();

const createWithNewUserSchema = z
  .object({
    name: z.string().trim().min(2, 'Name must be at least 2 characters long'),
    email: z.string().trim().toLowerCase().email('Please provide a valid email address'),
    password: z.string().min(8, 'Password must be at least 8 characters long').optional(),
    ...baseInternFields,
  })
  .strict();

export const createInternSchema = z.union([
  createWithExistingUserSchema,
  createWithNewUserSchema,
]);

export const listInternsQuerySchema = z.object({
  search: z.string().trim().optional(),
  status: internStatusSchema.optional(),
  domain: z.string().trim().min(1).optional(),
  cohort: z.string().trim().min(1).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
});

export const updateInternSchema = z
  .object({
    name: z.string().trim().min(2, 'Name must be at least 2 characters long').optional(),
    domain: z.string().trim().min(2, 'Domain must be at least 2 characters long').optional(),
    cohort: z.string().trim().min(1, 'Cohort cannot be empty').optional(),
    cohortId: objectIdSchema.optional(),
    status: internStatusSchema.optional(),
  })
  .refine(
    (data) =>
      data.name !== undefined ||
      data.domain !== undefined ||
      data.cohort !== undefined ||
      data.cohortId !== undefined ||
      data.status !== undefined,
    { message: 'At least one field must be provided for update' }
  );

export type CreateInternInput = z.infer<typeof createInternSchema>;
export type ListInternsQuery = z.infer<typeof listInternsQuerySchema>;
export type UpdateInternInput = z.infer<typeof updateInternSchema>;

export interface PopulatedInternUserDTO {
  id: string;
  _id: string;
  name: string;
  email: string;
  role: UserRole;
}

export interface PopulatedCohortSummaryDTO {
  id: string;
  name: string;
  startDate: Date;
  domains: string[];
  status: CohortStatus;
}

export interface InternDTO {
  id: string;
  user: PopulatedInternUserDTO;
  cohort: string;
  cohortId: PopulatedCohortSummaryDTO | null;
  domain: string;
  status: InternStatus;
  createdAt: Date;
  updatedAt: Date;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function isPopulatedUser(user: IIntern['user']): user is IUser {
  return typeof user === 'object' && user !== null && 'email' in user;
}

function isPopulatedCohort(cohort: IIntern['cohortId']): cohort is ICohort {
  return typeof cohort === 'object' && cohort !== null && 'domains' in cohort;
}

function toInternDTO(intern: IIntern): InternDTO {
  if (!isPopulatedUser(intern.user)) {
    throw new Error('Intern user must be populated before serialization');
  }

  const userId = intern.user._id.toString();
  const populatedCohort = isPopulatedCohort(intern.cohortId)
    ? {
        id: intern.cohortId._id.toString(),
        name: intern.cohortId.name,
        startDate: intern.cohortId.startDate,
        domains: intern.cohortId.domains,
        status: intern.cohortId.status,
      }
    : null;

  return {
    id: intern._id.toString(),
    user: {
      id: userId,
      _id: userId,
      name: intern.user.name,
      email: intern.user.email,
      role: intern.user.role,
    },
    cohort: populatedCohort ? populatedCohort.name : intern.cohort,
    cohortId: populatedCohort,
    domain: intern.domain,
    status: intern.status,
    createdAt: intern.createdAt,
    updatedAt: intern.updatedAt,
  };
}

async function resolveCohortReference(
  cohortId?: string,
  cohortName?: string
): Promise<{ cohortName: string; cohortObjectId: string | null }> {
  if (cohortId) {
    const found = await Cohort.findById(cohortId);
    if (!found) {
      throw new AppError(404, 'Referenced cohort not found');
    }
    return { cohortName: found.name, cohortObjectId: found._id.toString() };
  }

  if (cohortName) {
    const found = await Cohort.findOne({
      name: new RegExp(`^${escapeRegex(cohortName)}$`, 'i'),
    });
    if (found) {
      return { cohortName: found.name, cohortObjectId: found._id.toString() };
    }
    return { cohortName, cohortObjectId: null };
  }

  return { cohortName: 'Unassigned', cohortObjectId: null };
}

export async function createIntern(input: CreateInternInput): Promise<{ intern: InternDTO }> {
  const resolvedCohort = await resolveCohortReference(input.cohortId, input.cohort);

  if ('userId' in input) {
    const existingUser = await User.findById(input.userId);
    if (!existingUser) {
      throw new AppError(404, 'Referenced user not found');
    }

    const existingIntern = await Intern.findOne({ user: existingUser._id });
    if (existingIntern) {
      throw new AppError(409, 'Intern profile already exists for this user');
    }

    const created = await Intern.create({
      user: existingUser._id,
      domain: input.domain,
      cohort: resolvedCohort.cohortName,
      cohortId: resolvedCohort.cohortObjectId,
      status: input.status ?? 'active',
    });

    const populated = await created.populate([
      { path: 'user', select: 'name email role' },
      { path: 'cohortId', select: 'name startDate domains status' },
    ]);
    return { intern: toInternDTO(populated) };
  }

  const existingEmail = await User.findOne({ email: input.email });
  if (existingEmail) {
    throw new AppError(409, 'A user with this email already exists');
  }

  const passwordHash = await bcrypt.hash(input.password ?? DEFAULT_INTERN_PASSWORD, SALT_ROUNDS);
  const createdUser = await User.create({
    name: input.name,
    email: input.email,
    passwordHash,
    role: 'intern',
  });

  try {
    const createdIntern = await Intern.create({
      user: createdUser._id,
      domain: input.domain,
      cohort: resolvedCohort.cohortName,
      cohortId: resolvedCohort.cohortObjectId,
      status: input.status ?? 'active',
    });

    const populated = await createdIntern.populate([
      { path: 'user', select: 'name email role' },
      { path: 'cohortId', select: 'name startDate domains status' },
    ]);
    return { intern: toInternDTO(populated) };
  } catch (err) {
    await User.findByIdAndDelete(createdUser._id);
    throw err;
  }
}

export async function listInterns(query: ListInternsQuery): Promise<{
  interns: InternDTO[];
  total: number;
  pagination: { total: number; page: number; limit: number; totalPages: number };
}> {
  const andConditions: Record<string, unknown>[] = [];

  if (query.status) {
    andConditions.push({ status: query.status });
  }

  if (query.domain) {
    andConditions.push({ domain: new RegExp(`^${escapeRegex(query.domain)}$`, 'i') });
  }

  if (query.cohort) {
    if (objectIdSchema.safeParse(query.cohort).success) {
      const cohortDoc = await Cohort.findById(query.cohort).select('name');
      if (cohortDoc) {
        andConditions.push({
          $or: [{ cohortId: query.cohort }, { cohort: cohortDoc.name }],
        });
      } else {
        andConditions.push({ cohortId: query.cohort });
      }
    } else {
      andConditions.push({ cohort: new RegExp(`^${escapeRegex(query.cohort)}$`, 'i') });
    }
  }

  if (query.search) {
    const searchRegex = new RegExp(escapeRegex(query.search), 'i');
    const matchingUsers = await User.find({
      $or: [{ name: searchRegex }, { email: searchRegex }],
    }).select('_id');

    const matchingUserIds = matchingUsers.map((u) => u._id);

    andConditions.push({
      $or: [
        { domain: searchRegex },
        { status: searchRegex },
        { cohort: searchRegex },
        { user: { $in: matchingUserIds } },
      ],
    });
  }

  const filter = andConditions.length > 0 ? { $and: andConditions } : {};

  const total = await Intern.countDocuments(filter);
  const totalPages = Math.max(1, Math.ceil(total / query.limit));
  const skip = (query.page - 1) * query.limit;

  const docs = await Intern.find(filter)
    .populate('user', 'name email role')
    .populate('cohortId', 'name startDate domains status')
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(query.limit);

  const interns = docs.filter((doc) => isPopulatedUser(doc.user)).map(toInternDTO);

  return {
    interns,
    total,
    pagination: {
      total,
      page: query.page,
      limit: query.limit,
      totalPages,
    },
  };
}

export async function getMyInternProfile(userId: string): Promise<{ intern: InternDTO }> {
  const intern = await Intern.findOne({ user: userId })
    .populate('user', 'name email role')
    .populate('cohortId', 'name startDate domains status');
  if (!intern) {
    throw new AppError(404, 'Intern profile not found');
  }

  return { intern: toInternDTO(intern) };
}

export async function getInternById(
  internId: string,
  requester: { userId: string; role: UserRole }
): Promise<{ intern: InternDTO }> {
  const intern = await Intern.findById(internId)
    .populate('user', 'name email role')
    .populate('cohortId', 'name startDate domains status');
  if (!intern || !isPopulatedUser(intern.user)) {
    throw new AppError(404, 'Intern not found');
  }

  if (requester.role === 'intern' && intern.user._id.toString() !== requester.userId) {
    throw new AppError(403, 'Forbidden: insufficient permissions');
  }

  return { intern: toInternDTO(intern) };
}

export async function updateIntern(
  internId: string,
  input: UpdateInternInput
): Promise<{ intern: InternDTO }> {
  const intern = await Intern.findById(internId);
  if (!intern) {
    throw new AppError(404, 'Intern not found');
  }

  if (input.name !== undefined) {
    await User.findByIdAndUpdate(intern.user, { name: input.name }, { runValidators: true });
  }

  if (input.domain !== undefined) {
    intern.domain = input.domain;
  }

  if (input.cohortId !== undefined || input.cohort !== undefined) {
    const resolved = await resolveCohortReference(input.cohortId, input.cohort);
    intern.cohort = resolved.cohortName;
    intern.cohortId = resolved.cohortObjectId
      ? (resolved.cohortObjectId as unknown as IIntern['cohortId'])
      : null;
  }

  if (input.status !== undefined) {
    intern.status = input.status;
  }

  await intern.save();
  const populated = await intern.populate([
    { path: 'user', select: 'name email role' },
    { path: 'cohortId', select: 'name startDate domains status' },
  ]);

  return { intern: toInternDTO(populated) };
}

export async function deleteIntern(
  internId: string
): Promise<{ message: string; id: string }> {
  const deleted = await Intern.findByIdAndDelete(internId);
  if (!deleted) {
    throw new AppError(404, 'Intern not found');
  }

  await User.deleteOne({ _id: deleted.user, role: 'intern' });

  return {
    message: 'Intern deleted successfully',
    id: deleted._id.toString(),
  };
}

export interface CsvImportErrorRow {
  row: number;
  email: string;
  reason: string;
}

export interface CsvImportReport {
  summary: {
    totalRows: number;
    importedCount: number;
    failedCount: number;
  };
  imported: InternDTO[];
  errors: CsvImportErrorRow[];
}

const csvRowSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters'),
  email: z.string().trim().toLowerCase().email('Invalid email format'),
  domain: z.string().trim().min(2, 'Domain is required'),
  cohort: z.string().trim().optional(),
  status: z
    .string()
    .trim()
    .optional()
    .transform((val) => (val === '' || val === undefined ? 'active' : val.toLowerCase()))
    .pipe(internStatusSchema),
});

export async function importInternsFromCsv(
  fileBuffer: Buffer,
  fallbackCohortId?: string
): Promise<CsvImportReport> {
  const content = fileBuffer.toString('utf-8').trim();
  if (!content) {
    throw new AppError(400, 'Uploaded CSV file is empty');
  }

  let rawRecords: Record<string, string>[];
  try {
    rawRecords = parse(content, {
      columns: true,
      skip_empty_lines: true,
      trim: true,
    }) as Record<string, string>[];
  } catch {
    throw new AppError(400, 'Malformed CSV file');
  }

  if (rawRecords.length === 0) {
    throw new AppError(400, 'CSV file contains no data rows');
  }

  const allCohorts = await Cohort.find({});
  const cohortById = new Map<string, ICohort>();
  const cohortByLowerName = new Map<string, ICohort>();
  for (const c of allCohorts) {
    cohortById.set(c._id.toString(), c);
    cohortByLowerName.set(c.name.toLowerCase(), c);
  }

  const existingUsers = await User.find({}).select('email');
  const seenEmails = new Set<string>(existingUsers.map((u) => u.email.toLowerCase()));
  const defaultPasswordHash = await bcrypt.hash('Welcome123!', SALT_ROUNDS);

  const imported: InternDTO[] = [];
  const errors: CsvImportErrorRow[] = [];

  for (let idx = 0; idx < rawRecords.length; idx += 1) {
    const rowNumber = idx + 1;
    const raw = rawRecords[idx];
    const rawEmail = (raw.email ?? '').trim().toLowerCase();

    const parsedRow = csvRowSchema.safeParse(raw);
    if (!parsedRow.success) {
      const firstIssue = parsedRow.error.issues[0];
      errors.push({
        row: rowNumber,
        email: rawEmail || '(missing)',
        reason: firstIssue?.message || 'Invalid row data',
      });
      continue;
    }

    const { name, email, domain, cohort: rowCohort, status } = parsedRow.data;

    if (seenEmails.has(email)) {
      errors.push({
        row: rowNumber,
        email,
        reason: 'Duplicate email',
      });
      continue;
    }

    const cohortLookup = (rowCohort && rowCohort.length > 0 ? rowCohort : fallbackCohortId) ?? '';
    const matchedCohort =
      cohortById.get(cohortLookup) ?? cohortByLowerName.get(cohortLookup.toLowerCase());

    if (!matchedCohort) {
      errors.push({
        row: rowNumber,
        email,
        reason: 'Cohort not found',
      });
      continue;
    }

    const canonicalDomain = matchedCohort.domains.find(
      (d) => d.toLowerCase() === domain.toLowerCase()
    );
    if (!canonicalDomain) {
      errors.push({
        row: rowNumber,
        email,
        reason: `Domain not allowed in cohort (${matchedCohort.name})`,
      });
      continue;
    }

    seenEmails.add(email);

    const createdUser = await User.create({
      name,
      email,
      passwordHash: defaultPasswordHash,
      role: 'intern',
    });

    try {
      const createdIntern = await Intern.create({
        user: createdUser._id,
        cohort: matchedCohort.name,
        cohortId: matchedCohort._id,
        domain: canonicalDomain,
        status,
      });

      const populated = await createdIntern.populate([
        { path: 'user', select: 'name email role' },
        { path: 'cohortId', select: 'name startDate domains status' },
      ]);
      imported.push(toInternDTO(populated));
    } catch (err) {
      await User.findByIdAndDelete(createdUser._id);
      errors.push({
        row: rowNumber,
        email,
        reason: err instanceof Error ? err.message : 'Failed to create intern record',
      });
    }
  }

  return {
    summary: {
      totalRows: rawRecords.length,
      importedCount: imported.length,
      failedCount: errors.length,
    },
    imported,
    errors,
  };
}
