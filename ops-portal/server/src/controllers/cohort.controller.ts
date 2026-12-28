import { NextFunction, Request, Response } from 'express';
import {
  createCohort,
  createCohortSchema,
  deleteCohort,
  getCohortById,
  listCohorts,
  listCohortsQuerySchema,
  updateCohort,
  updateCohortSchema,
} from '../services/cohort.service';

export async function create(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const parsed = createCohortSchema.parse(req.body);
    const result = await createCohort(parsed);
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
}

export async function list(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const parsed = listCohortsQuerySchema.parse(req.query);
    const result = await listCohorts(parsed);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

export async function getOne(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const result = await getCohortById(String(req.params.id));
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

export async function update(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const parsed = updateCohortSchema.parse(req.body);
    const result = await updateCohort(String(req.params.id), parsed);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

export async function remove(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const result = await deleteCohort(String(req.params.id));
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}
