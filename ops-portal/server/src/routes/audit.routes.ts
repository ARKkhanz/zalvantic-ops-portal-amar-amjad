import { Request, Response, Router } from 'express';
import { authMiddleware } from '../middleware/auth.middleware';
import { requireRole } from '../middleware/role.middleware';
import { getAuditLogs } from '../services/audit.service';

const auditRouter = Router();

auditRouter.use(authMiddleware, requireRole('admin'));

auditRouter.get('/', async (req: Request, res: Response, next) => {
  try {
    const result = await getAuditLogs({
      page: req.query.page ? Number(req.query.page) : 1,
      limit: req.query.limit ? Number(req.query.limit) : 20,
      action: typeof req.query.action === 'string' ? req.query.action : undefined,
      entityType: typeof req.query.entityType === 'string' ? req.query.entityType : undefined,
      actor: typeof req.query.actor === 'string' ? req.query.actor : undefined,
    });
    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
});

export default auditRouter;
