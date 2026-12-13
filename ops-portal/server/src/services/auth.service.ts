import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { IUser, User, UserRole } from '../models/User';
import { AppError } from '../middleware/error.middleware';

const SALT_ROUNDS = 10;

export const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters long'),
  email: z.string().trim().toLowerCase().email('Please provide a valid email address'),
  password: z.string().min(8, 'Password must be at least 8 characters long'),
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Please provide a valid email address'),
  password: z.string().min(1, 'Password is required'),
});

export const refreshSchema = z.object({
  refreshToken: z.string().min(1, 'Refresh token is required'),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type RefreshInput = z.infer<typeof refreshSchema>;

export interface AuthUserDTO {
  id: string;
  name: string;
  email: string;
  role: UserRole;
}

export interface MeUserDTO extends AuthUserDTO {
  createdAt: Date;
}

function getRequiredEnv(name: 'JWT_ACCESS_SECRET' | 'JWT_REFRESH_SECRET'): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} is not configured`);
  }
  return value;
}

function signAccessToken(user: IUser): string {
  const expiresIn = (process.env.JWT_ACCESS_EXPIRES_IN || '15m') as jwt.SignOptions['expiresIn'];
  return jwt.sign(
    {
      userId: user._id.toString(),
      email: user.email,
      role: user.role,
    },
    getRequiredEnv('JWT_ACCESS_SECRET'),
    { expiresIn }
  );
}

function signRefreshToken(user: IUser): string {
  const expiresIn = (process.env.JWT_REFRESH_EXPIRES_IN || '7d') as jwt.SignOptions['expiresIn'];
  return jwt.sign(
    {
      userId: user._id.toString(),
    },
    getRequiredEnv('JWT_REFRESH_SECRET'),
    { expiresIn }
  );
}

function toAuthUserDTO(user: IUser): AuthUserDTO {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role,
  };
}

export async function registerUser(input: RegisterInput): Promise<{
  user: AuthUserDTO;
  accessToken: string;
  refreshToken: string;
}> {
  const existing = await User.findOne({ email: input.email });
  if (existing) {
    throw new AppError(409, 'Email is already registered');
  }

  const passwordHash = await bcrypt.hash(input.password, SALT_ROUNDS);
  const user = await User.create({
    name: input.name,
    email: input.email,
    passwordHash,
  });

  const accessToken = signAccessToken(user);
  const refreshToken = signRefreshToken(user);

  return {
    user: toAuthUserDTO(user),
    accessToken,
    refreshToken,
  };
}

export async function loginUser(input: LoginInput): Promise<{
  user: AuthUserDTO;
  accessToken: string;
  refreshToken: string;
}> {
  const user = await User.findOne({ email: input.email }).select('+passwordHash');
  if (!user) {
    throw new AppError(401, 'Invalid email or password');
  }

  const isPasswordValid = await bcrypt.compare(input.password, user.passwordHash);
  if (!isPasswordValid) {
    throw new AppError(401, 'Invalid email or password');
  }

  const accessToken = signAccessToken(user);
  const refreshToken = signRefreshToken(user);

  return {
    user: toAuthUserDTO(user),
    accessToken,
    refreshToken,
  };
}

export async function refreshAccessToken(refreshToken: string): Promise<{
  accessToken: string;
}> {
  let decoded: jwt.JwtPayload;
  try {
    decoded = jwt.verify(refreshToken, getRequiredEnv('JWT_REFRESH_SECRET')) as jwt.JwtPayload;
  } catch {
    throw new AppError(401, 'Unauthorized: invalid or expired refresh token');
  }

  if (!decoded.userId || typeof decoded.userId !== 'string') {
    throw new AppError(401, 'Unauthorized: invalid refresh token payload');
  }

  const user = await User.findById(decoded.userId);
  if (!user) {
    throw new AppError(401, 'Unauthorized: user no longer exists');
  }

  const accessToken = signAccessToken(user);
  return { accessToken };
}

export async function getCurrentUser(userId: string): Promise<{ user: MeUserDTO }> {
  const user = await User.findById(userId);
  if (!user) {
    throw new AppError(401, 'Unauthorized: user not found');
  }

  return {
    user: {
      ...toAuthUserDTO(user),
      createdAt: user.createdAt,
    },
  };
}
