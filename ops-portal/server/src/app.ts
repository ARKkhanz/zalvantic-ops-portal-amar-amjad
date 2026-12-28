import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { errorMiddleware, notFoundHandler } from './middleware/error.middleware';
import authRouter from './routes/auth.routes';
import certificateRouter from './routes/certificate.routes';
import cohortRouter from './routes/cohort.routes';
import internRouter from './routes/intern.routes';
import reviewRouter from './routes/review.routes';
import submissionRouter from './routes/submission.routes';
import taskRouter from './routes/task.routes';

const app = express();

app.use(helmet());
app.use(
  cors({
    origin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
    credentials: true,
  })
);
app.use(express.json());

app.get('/api/health', (_req, res) => {
  res.status(200).json({
    status: 'ok',
    timestamp: new Date().toISOString(),
  });
});

app.use('/api/auth', authRouter);
app.use('/api/interns', internRouter);
app.use('/api/cohorts', cohortRouter);
app.use('/api/tasks', taskRouter);
app.use('/api/submissions', submissionRouter);
app.use('/api/reviews', reviewRouter);
app.use('/api/certificates', certificateRouter);

app.use(notFoundHandler);
app.use(errorMiddleware);

export { app };
export default app;
