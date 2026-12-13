import { Router } from 'express';
import { create, getOne, list, me, remove, update } from '../controllers/intern.controller';
import { authMiddleware } from '../middleware/auth.middleware';
import { requireRole } from '../middleware/role.middleware';

const internRouter = Router();

internRouter.use(authMiddleware);

internRouter.get('/me', me);
internRouter.post('/', requireRole('admin'), create);
internRouter.get('/', requireRole('admin', 'reviewer'), list);
internRouter.get('/:id', requireRole('admin', 'reviewer', 'intern'), getOne);
internRouter.patch('/:id', requireRole('admin'), update);
internRouter.delete('/:id', requireRole('admin'), remove);

export default internRouter;
