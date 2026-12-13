import { Router } from 'express';
import {
  downloadPdf,
  issue,
  list,
  me,
  verify,
} from '../controllers/certificate.controller';
import { authMiddleware } from '../middleware/auth.middleware';
import { requireRole } from '../middleware/role.middleware';

const certificateRouter = Router();

// Public verification endpoint (no auth required)
certificateRouter.get('/verify/:code', verify);

// Authenticated endpoints
certificateRouter.use(authMiddleware);
certificateRouter.get('/me', requireRole('intern'), me);
certificateRouter.post('/issue/:internId', requireRole('admin'), issue);
certificateRouter.get('/:code/pdf', requireRole('admin', 'reviewer', 'intern'), downloadPdf);
certificateRouter.get('/', requireRole('admin', 'reviewer'), list);

export default certificateRouter;
