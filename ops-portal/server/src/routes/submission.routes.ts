import { Router } from 'express';
import { createOrUpdate } from '../controllers/review.controller';
import { list, mySubmissions } from '../controllers/submission.controller';
import { authMiddleware } from '../middleware/auth.middleware';
import { requireRole } from '../middleware/role.middleware';

const submissionRouter = Router();

submissionRouter.use(authMiddleware);

submissionRouter.get('/my', requireRole('intern'), mySubmissions);
submissionRouter.get('/', requireRole('admin', 'reviewer'), list);
submissionRouter.post('/:submissionId/review', requireRole('reviewer', 'admin'), createOrUpdate);

export default submissionRouter;
