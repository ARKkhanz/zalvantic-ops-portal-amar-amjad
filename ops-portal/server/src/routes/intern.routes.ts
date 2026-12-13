import { Router } from 'express';
import multer from 'multer';
import { internTimeline, myTimeline } from '../controllers/review.controller';
import {
  create,
  getOne,
  importCsv,
  list,
  me,
  remove,
  update,
} from '../controllers/intern.controller';
import { authMiddleware } from '../middleware/auth.middleware';
import { AppError } from '../middleware/error.middleware';
import { requireRole } from '../middleware/role.middleware';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 2 * 1024 * 1024, // 2MB
  },
  fileFilter: (_req, file, cb) => {
    const isCsvMime =
      file.mimetype === 'text/csv' ||
      file.mimetype === 'application/vnd.ms-excel' ||
      file.mimetype === 'text/plain';
    const isCsvExt = file.originalname.toLowerCase().endsWith('.csv');

    if (isCsvMime || isCsvExt) {
      cb(null, true);
    } else {
      cb(new AppError(400, 'Only .csv files are allowed'));
    }
  },
});

const internRouter = Router();

internRouter.use(authMiddleware);

internRouter.get('/me/timeline', myTimeline);
internRouter.get('/me', me);
internRouter.post('/import', requireRole('admin'), upload.single('file'), importCsv);
internRouter.post('/', requireRole('admin'), create);
internRouter.get('/', requireRole('admin', 'reviewer'), list);
internRouter.get('/:id/timeline', requireRole('admin', 'reviewer', 'intern'), internTimeline);
internRouter.get('/:id', requireRole('admin', 'reviewer', 'intern'), getOne);
internRouter.patch('/:id', requireRole('admin'), update);
internRouter.delete('/:id', requireRole('admin'), remove);

export default internRouter;
