import { Router } from 'express';
import { submit } from '../controllers/submission.controller';
import { create, getOne, list, remove, update } from '../controllers/task.controller';
import { authMiddleware } from '../middleware/auth.middleware';
import { requireRole } from '../middleware/role.middleware';

const taskRouter = Router();

taskRouter.use(authMiddleware);

taskRouter.post('/', requireRole('admin'), create);
taskRouter.get('/', requireRole('admin', 'reviewer', 'intern'), list);
taskRouter.get('/:id', requireRole('admin', 'reviewer', 'intern'), getOne);
taskRouter.patch('/:id', requireRole('admin'), update);
taskRouter.delete('/:id', requireRole('admin'), remove);
taskRouter.post('/:taskId/submit', requireRole('intern'), submit);

export default taskRouter;
