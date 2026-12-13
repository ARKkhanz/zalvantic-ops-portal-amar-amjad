import bcrypt from 'bcrypt';
import { z } from 'zod';
import { AppError } from '../middleware/error.middleware';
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
});

export const updateInternSchema = z
  .object({
    name: z.string().trim().min(2, 'Name must be at least 2 characters long').optional(),
    domain: z.string().trim().min(2, 'Domain must be at least 2 characters long').optional(),
    cohort: z.string().trim().min(1, 'Cohort cannot be empty').optional(),
    status: internStatusSchema.optional(),
  })
  .refine(
    (data) =>
      data.name !== undefined ||
      data.domain !== undefined ||
      data.cohort !== undefined ||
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

export interface InternDTO {
  id: string;
  user: PopulatedInternUserDTO;
  cohort: string;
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

function toInternDTO(intern: IIntern): InternDTO {
  if (!isPopulatedUser(intern.user)) {
    throw new Error('Intern user must be populated before serialization');
  }

  const userId = intern.user._id.toString();

  return {
    id: intern._id.toString(),
    user: {
      id: userId,
      _id: userId,
      name: intern.user.name,
      email: intern.user.email,
      role: intern.user.role,
    },
    cohort: intern.cohort,
    domain: intern.domain,
    status: intern.status,
    createdAt: intern.createdAt,
    updatedAt: intern.updatedAt,
  };
}

export async function createIntern(input: CreateInternInput): Promise<{ intern: InternDTO }> {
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
      cohort: input.cohort ?? 'Unassigned',
      status: input.status ?? 'active',
    });

    const populated = await created.populate('user', 'name email role');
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
      cohort: input.cohort ?? 'Unassigned',
      status: input.status ?? 'active',
    });

    const populated = await createdIntern.populate('user', 'name email role');
    return { intern: toInternDTO(populated) };
  } catch (err) {
    await User.findByIdAndDelete(createdUser._id);
    throw err;
  }
}

export async function listInterns(
  query: ListInternsQuery
): Promise<{ interns: InternDTO[]; total: number }> {
  const filter: Record<string, unknown> = {};

  if (query.status) {
    filter.status = query.status;
  }

  if (query.domain) {
    filter.domain = new RegExp(`^${escapeRegex(query.domain)}$`, 'i');
  }

  if (query.search) {
    const searchRegex = new RegExp(escapeRegex(query.search), 'i');
    const matchingUsers = await User.find({
      $or: [{ name: searchRegex }, { email: searchRegex }],
    }).select('_id');

    const matchingUserIds = matchingUsers.map((u) => u._id);

    filter.$or = [
      { domain: searchRegex },
      { status: searchRegex },
      { cohort: searchRegex },
      { user: { $in: matchingUserIds } },
    ];
  }

  const docs = await Intern.find(filter)
    .populate('user', 'name email role')
    .sort({ createdAt: -1 });

  const interns = docs.filter((doc) => isPopulatedUser(doc.user)).map(toInternDTO);

  return {
    interns,
    total: interns.length,
  };
}

export async function getMyInternProfile(userId: string): Promise<{ intern: InternDTO }> {
  const intern = await Intern.findOne({ user: userId }).populate('user', 'name email role');
  if (!intern) {
    throw new AppError(404, 'Intern profile not found');
  }

  return { intern: toInternDTO(intern) };
}

export async function getInternById(
  internId: string,
  requester: { userId: string; role: UserRole }
): Promise<{ intern: InternDTO }> {
  const intern = await Intern.findById(internId).populate('user', 'name email role');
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
  if (input.cohort !== undefined) {
    intern.cohort = input.cohort;
  }
  if (input.status !== undefined) {
    intern.status = input.status;
  }

  await intern.save();
  const populated = await intern.populate('user', 'name email role');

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
