import { NextFunction, Request, Response } from 'express';
import { AppError } from '../middleware/error.middleware';
import {
  getCurrentUser,
  loginSchema,
  loginUser,
  refreshAccessToken,
  refreshSchema,
  registerSchema,
  registerUser,
} from '../services/auth.service';

export async function register(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const parsed = registerSchema.parse(req.body);
    const result = await registerUser(parsed);
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
}

export async function login(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const parsed = loginSchema.parse(req.body);
    const result = await loginUser(parsed);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

export async function refresh(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const parsed = refreshSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(401).json({
        message: 'Unauthorized: refresh token is missing or invalid',
        details: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    const result = await refreshAccessToken(parsed.data.refreshToken);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

export async function me(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user?.userId) {
      throw new AppError(401, 'Unauthorized');
    }

    const result = await getCurrentUser(req.user.userId);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}
