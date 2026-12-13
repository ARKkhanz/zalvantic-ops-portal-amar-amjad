import { Router } from 'express';
import { create, getOne, list, remove, update } from '../controllers/cohort.controller';
import { authMiddleware } from '../middleware/auth.middleware';
import { requireRole } from '../middleware/role.middleware';

const cohortRouter = Router();

cohortRouter.use(authMiddleware);

cohortRouter.post('/', requireRole('admin'), create);
cohortRouter.get('/', requireRole('admin', 'reviewer'), list);
cohortRouter.get('/:id', requireRole('admin', 'reviewer'), getOne);
cohortRouter.patch('/:id', requireRole('admin'), update);
cohortRouter.delete('/:id', requireRole('admin'), remove);

export default cohortRouter;
