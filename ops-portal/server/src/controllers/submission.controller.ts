import { NextFunction, Request, Response } from 'express';
import { AppError } from '../middleware/error.middleware';
import {
  getMySubmissions,
  listSubmissions,
  listSubmissionsQuerySchema,
  submitToTask,
  submitWorkSchema,
} from '../services/submission.service';

export async function submit(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user?.userId) {
      throw new AppError(401, 'Unauthorized');
    }

    const parsed = submitWorkSchema.parse(req.body);
    const { submission, isResubmission } = await submitToTask(
      String(req.params.taskId),
      req.user.userId,
      parsed
    );

    res.status(isResubmission ? 200 : 201).json({ submission });
  } catch (err) {
    next(err);
  }
}

export async function mySubmissions(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user?.userId) {
      throw new AppError(401, 'Unauthorized');
    }

    const result = await getMySubmissions(req.user.userId);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

export async function list(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const parsed = listSubmissionsQuerySchema.parse(req.query);
    const result = await listSubmissions(parsed);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}
