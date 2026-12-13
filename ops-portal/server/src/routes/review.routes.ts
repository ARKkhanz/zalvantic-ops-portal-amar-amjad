import { Router } from 'express';
import {
  createOrUpdate,
  getBySubmission,
  list,
  queue,
} from '../controllers/review.controller';
import { authMiddleware } from '../middleware/auth.middleware';
import { requireRole } from '../middleware/role.middleware';

const reviewRouter = Router();

reviewRouter.use(authMiddleware);

reviewRouter.get('/queue', requireRole('reviewer', 'admin'), queue);
reviewRouter.post('/', requireRole('reviewer', 'admin'), createOrUpdate);
reviewRouter.get('/', requireRole('reviewer', 'admin'), list);
reviewRouter.get(
  '/submission/:submissionId',
  requireRole('admin', 'reviewer', 'intern'),
  getBySubmission
);

export default reviewRouter;
