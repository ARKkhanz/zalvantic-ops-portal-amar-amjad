import { NextFunction, Request, Response } from 'express';
import { AppError } from '../middleware/error.middleware';
import {
  createTask,
  createTaskSchema,
  deleteTask,
  getTaskById,
  listTasks,
  listTasksQuerySchema,
  updateTask,
  updateTaskSchema,
} from '../services/task.service';

export async function create(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const parsed = createTaskSchema.parse(req.body);
    const result = await createTask(parsed);
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
}

export async function list(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError(401, 'Unauthorized');
    }

    const parsed = listTasksQuerySchema.parse(req.query);
    const result = await listTasks(parsed, {
      userId: req.user.userId,
      role: req.user.role,
    });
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

    const result = await getTaskById(String(req.params.id), {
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
    const parsed = updateTaskSchema.parse(req.body);
    const result = await updateTask(String(req.params.id), parsed);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

export async function remove(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const result = await deleteTask(String(req.params.id));
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}
