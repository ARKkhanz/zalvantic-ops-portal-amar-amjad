import mongoose from 'mongoose';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { errorMiddleware, notFoundHandler } from './middleware/error.middleware';
import { apiRateLimiter } from './middleware/rateLimit.middleware';
import { sanitizeInputMiddleware } from './middleware/sanitize.middleware';
import authRouter from './routes/auth.routes';
import auditRouter from './routes/audit.routes';
import certificateRouter from './routes/certificate.routes';
import cohortRouter from './routes/cohort.routes';
import internRouter from './routes/intern.routes';
import reviewRouter from './routes/review.routes';
import submissionRouter from './routes/submission.routes';
import taskRouter from './routes/task.routes';

const app = express();

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:', 'blob:'],
      },
    },
    frameguard: { action: 'deny' },
    noSniff: true,
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    hidePoweredBy: true,
  })
);
app.use(
  cors({
    origin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
    credentials: true,
  })
);
app.use(express.json({ limit: '1mb' }));
app.use(sanitizeInputMiddleware);
app.use('/api', apiRateLimiter);

app.get('/api/health', (_req, res) => {
  const dbReady = mongoose.connection.readyState === 1;
  res.status(200).json({
    status: 'ok',
    service: 'zalvantic-ops-portal-api',
    version: '1.0.0',
    database: dbReady ? 'connected' : 'disconnected',
    uptimeSeconds: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
  });
});
});

app.use('/api/auth', authRouter);
app.use('/api/interns', internRouter);
app.use('/api/cohorts', cohortRouter);
app.use('/api/tasks', taskRouter);
app.use('/api/submissions', submissionRouter);
app.use('/api/reviews', reviewRouter);
app.use('/api/certificates', certificateRouter);
app.use('/api/audit-logs', auditRouter);

app.use(notFoundHandler);
app.use(errorMiddleware);

export { app };
export default app;
