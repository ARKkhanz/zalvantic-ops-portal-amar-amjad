import { NextFunction, Request, Response } from 'express';
import { AppError } from '../middleware/error.middleware';
import {
  createIntern,
  createInternSchema,
  deleteIntern,
  getInternById,
  getMyInternProfile,
  importInternsFromCsv,
  listInterns,
  listInternsQuerySchema,
  objectIdSchema,
  updateIntern,
  updateInternSchema,
} from '../services/intern.service';

export async function create(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const parsed = createInternSchema.parse(req.body);
    const result = await createIntern(parsed);
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
}

export async function list(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const parsed = listInternsQuerySchema.parse(req.query);
    const result = await listInterns(parsed);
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

    const result = await getMyInternProfile(req.user.userId);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

export async function getOne(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError(401, 'Unauthorized');
    }

    const id = objectIdSchema.parse(req.params.id);
    const result = await getInternById(id, {
      userId: req.user.userId,
      role: req.user.role,
    });
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

export async function update(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = objectIdSchema.parse(req.params.id);
    const parsed = updateInternSchema.parse(req.body);
    const result = await updateIntern(id, parsed);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

export async function remove(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = objectIdSchema.parse(req.params.id);
    const result = await deleteIntern(id);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

export async function importCsv(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.file) {
      throw new AppError(400, 'CSV file is required (field name: "file")');
    }

    const fallbackCohortId =
      typeof req.body?.cohortId === 'string'
        ? req.body.cohortId
        : typeof req.query?.cohortId === 'string'
          ? req.query.cohortId
          : undefined;

    const result = await importInternsFromCsv(req.file.buffer, fallbackCohortId);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}
