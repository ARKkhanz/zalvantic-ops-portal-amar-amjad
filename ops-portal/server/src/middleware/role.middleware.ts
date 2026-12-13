import { NextFunction, Request, Response } from 'express';
import { UserRole } from '../models/User';
import { AppError } from './error.middleware';

/**
 * Enforces server-side role-based access control after `authMiddleware`.
 */
export function requireRole(...allowedRoles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new AppError(401, 'Unauthorized'));
      return;
    }

    if (!allowedRoles.includes(req.user.role)) {
      next(new AppError(403, 'Forbidden: insufficient permissions'));
      return;
    }

    next();
  };
}
