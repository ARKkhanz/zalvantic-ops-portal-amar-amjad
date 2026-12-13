import { NextFunction, Request, Response } from 'express';
import { AppError } from '../middleware/error.middleware';
import {
  getInternTimeline,
  getReviewBySubmission,
  getReviewQueue,
  listCompletedReviews,
  reviewQueueQuerySchema,
  submitReview,
  submitReviewSchema,
} from '../services/review.service';

export async function queue(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) throw new AppError(401, 'Unauthorized');
    const parsed = reviewQueueQuerySchema.parse(req.query);
    const result = await getReviewQueue(parsed, {
      userId: req.user.userId,
      role: req.user.role,
    });
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

export async function createOrUpdate(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) throw new AppError(401, 'Unauthorized');

    const body = {
      ...req.body,
      ...(req.params.submissionId ? { submissionId: req.params.submissionId } : {}),
    };
    const parsed = submitReviewSchema.parse(body);
    const { review, isUpdate } = await submitReview(parsed, {
      userId: req.user.userId,
      role: req.user.role,
    });
    res.status(isUpdate ? 200 : 201).json({ review });
  } catch (err) {
    next(err);
  }
}

export async function list(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) throw new AppError(401, 'Unauthorized');
    const result = await listCompletedReviews({
      userId: req.user.userId,
      role: req.user.role,
    });
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

export async function getBySubmission(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) throw new AppError(401, 'Unauthorized');
    const result = await getReviewBySubmission(String(req.params.submissionId), {
      userId: req.user.userId,
      role: req.user.role,
    });
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

export async function myTimeline(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) throw new AppError(401, 'Unauthorized');
    const result = await getInternTimeline(req.user.userId, 'me', {
      userId: req.user.userId,
      role: req.user.role,
    });
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

export async function internTimeline(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) throw new AppError(401, 'Unauthorized');
    const result = await getInternTimeline(String(req.params.id), 'byInternId', {
      userId: req.user.userId,
      role: req.user.role,
    });
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}
