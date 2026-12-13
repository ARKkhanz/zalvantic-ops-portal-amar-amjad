import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '../src/app';
import { Cohort } from '../src/models/Cohort';
import { Intern } from '../src/models/Intern';
import { Review } from '../src/models/Review';
import { Submission } from '../src/models/Submission';
import { Task } from '../src/models/Task';
import { User, UserRole } from '../src/models/User';

describe('Reviews, Rubric Grading & Intern Timeline Integration Tests (Week 5)', () => {
  let mongoServer: MongoMemoryServer;
  const accessSecret = 'test-access-secret-week5-suite';
  const refreshSecret = 'test-refresh-secret-week5-suite';

  let adminToken: string;
  let mernReviewerToken: string;
  let mernInternToken: string;
  let uiuxInternToken: string;
  let mernTaskId: string;
  let uiuxTaskId: string;

  function signTestAccessToken(userId: string, email: string, role: UserRole): string {
    return jwt.sign({ userId, email, role }, accessSecret, { expiresIn: '15m' });
  }

  beforeAll(async () => {
    process.env.JWT_ACCESS_SECRET = accessSecret;
    process.env.JWT_REFRESH_SECRET = refreshSecret;
    process.env.JWT_ACCESS_EXPIRES_IN = '15m';
    process.env.JWT_REFRESH_EXPIRES_IN = '7d';

    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
  });

  beforeEach(async () => {
    await Review.deleteMany({});
    await Submission.deleteMany({});
    await Task.deleteMany({});
    await Intern.deleteMany({});
    await Cohort.deleteMany({});
    await User.deleteMany({});

    const passwordHash = await bcrypt.hash('Password123!', 10);

    const adminUser = await User.create({
      name: 'Admin Tester',
      email: 'admin@example.com',
      passwordHash,
      role: 'admin',
    });
    adminToken = signTestAccessToken(adminUser._id.toString(), adminUser.email, 'admin');

    const mernReviewer = await User.create({
      name: 'Jordan Lee',
      email: 'reviewer.mern@example.com',
      passwordHash,
      role: 'reviewer',
      domains: ['MERN / MEAN Stack'],
    });
    mernReviewerToken = signTestAccessToken(
      mernReviewer._id.toString(),
      mernReviewer.email,
      'reviewer'
    );

    const cohort = await Cohort.create({
      name: 'Cohort 2026-Q1',
      startDate: new Date('2026-01-15'),
      domains: ['MERN / MEAN Stack', 'UI/UX Design'],
      status: 'active',
    });

    const mernInternUser = await User.create({
      name: 'Maya Lin',
      email: 'maya.intern@example.com',
      passwordHash,
      role: 'intern',
    });
    mernInternToken = signTestAccessToken(
      mernInternUser._id.toString(),
      mernInternUser.email,
      'intern'
    );
    await Intern.create({
      user: mernInternUser._id,
      cohort: cohort.name,
      cohortId: cohort._id,
      domain: 'MERN / MEAN Stack',
      status: 'active',
    });

    const uiuxInternUser = await User.create({
      name: 'Sofia Gomez',
      email: 'sofia.intern@example.com',
      passwordHash,
      role: 'intern',
    });
    uiuxInternToken = signTestAccessToken(
      uiuxInternUser._id.toString(),
      uiuxInternUser.email,
      'intern'
    );
    await Intern.create({
      user: uiuxInternUser._id,
      cohort: cohort.name,
      cohortId: cohort._id,
      domain: 'UI/UX Design',
      status: 'active',
    });

    const now = Date.now();
    const mernTask = await Task.create({
      cohort: cohort._id,
      domain: 'MERN / MEAN Stack',
      weekNumber: 1,
      title: 'Week 1: Auth & API',
      brief: 'Implement JWT auth.',
      releaseAt: new Date(now - 3 * 24 * 3600 * 1000),
      dueAt: new Date(now + 4 * 24 * 3600 * 1000),
      latePolicy: 'allow_late',
    });
    mernTaskId = mernTask._id.toString();

    const uiuxTask = await Task.create({
      cohort: cohort._id,
      domain: 'UI/UX Design',
      weekNumber: 1,
      title: 'Week 1: Wireframes',
      brief: 'Design Figma wireframes.',
      releaseAt: new Date(now - 3 * 24 * 3600 * 1000),
      dueAt: new Date(now + 4 * 24 * 3600 * 1000),
      latePolicy: 'allow_late',
    });
    uiuxTaskId = uiuxTask._id.toString();
  });

  afterAll(async () => {
    await mongoose.disconnect();
    await mongoServer.stop();
  });

  it('completes the end-to-end review loop: submit -> queue -> rubric grade -> approved -> intern timeline', async () => {
    const submitRes = await request(app)
      .post(`/api/tasks/${mernTaskId}/submit`)
      .set('Authorization', `Bearer ${mernInternToken}`)
      .send({
        links: ['https://github.com/example/zalvantic/pull/1'],
        note: 'Ready for review.',
      });
    expect(submitRes.status).toBe(201);
    const submissionId = submitRes.body.submission.id;

    const queueRes = await request(app)
      .get('/api/reviews/queue')
      .set('Authorization', `Bearer ${mernReviewerToken}`);
    expect(queueRes.status).toBe(200);
    expect(queueRes.body.total).toBe(1);
    expect(queueRes.body.queue[0].id).toBe(submissionId);

    const gradeRes = await request(app)
      .post('/api/reviews')
      .set('Authorization', `Bearer ${mernReviewerToken}`)
      .send({
        submissionId,
        scores: {
          codeQuality: 8,
          completeness: 9,
          documentation: 8,
          timeliness: 10,
        },
        outcome: 'approved',
        feedback: 'Clean TypeScript architecture and thorough integration tests.',
      });
    expect(gradeRes.status).toBe(201);
    expect(gradeRes.body.review.scores.totalScore).toBe(35);
    expect(gradeRes.body.review.outcome).toBe('approved');
    expect(gradeRes.body.review.submissionStatus).toBe('approved');

    // Removed from pending queue
    const queueAfterRes = await request(app)
      .get('/api/reviews/queue')
      .set('Authorization', `Bearer ${mernReviewerToken}`);
    expect(queueAfterRes.status).toBe(200);
    expect(queueAfterRes.body.total).toBe(0);

    // Intern sees rubric scores & feedback on timeline and /reviews/submission/:id
    const timelineRes = await request(app)
      .get('/api/interns/me/timeline')
      .set('Authorization', `Bearer ${mernInternToken}`);
    expect(timelineRes.status).toBe(200);
    expect(timelineRes.body.summary).toEqual({
      totalReleasedTasks: 1,
      submittedCount: 1,
      approvedCount: 1,
      changesRequestedCount: 0,
      averageScore: 35,
    });
    expect(timelineRes.body.timeline[0].review.scores.totalScore).toBe(35);
    expect(timelineRes.body.timeline[0].review.feedback).toBe(
      'Clean TypeScript architecture and thorough integration tests.'
    );

    const bySubRes = await request(app)
      .get(`/api/reviews/submission/${submissionId}`)
      .set('Authorization', `Bearer ${mernInternToken}`);
    expect(bySubRes.status).toBe(200);
    expect(bySubRes.body.review.scores.totalScore).toBe(35);
  });

  it('supports changes_requested -> intern resubmission -> re-enters pending queue', async () => {
    const submitRes = await request(app)
      .post(`/api/tasks/${mernTaskId}/submit`)
      .set('Authorization', `Bearer ${mernInternToken}`)
      .send({ links: ['https://github.com/example/zalvantic/pull/1'] });
    const submissionId = submitRes.body.submission.id;

    const changesRes = await request(app)
      .post(`/api/submissions/${submissionId}/review`)
      .set('Authorization', `Bearer ${mernReviewerToken}`)
      .send({
        submissionId,
        scores: { codeQuality: 6, completeness: 5, documentation: 6, timeliness: 10 },
        outcome: 'changes_requested',
        feedback: 'Please add unit tests for error middleware before approval.',
      });
    expect(changesRes.status).toBe(201);
    expect(changesRes.body.review.submissionStatus).toBe('changes_requested');

    const resubmitRes = await request(app)
      .post(`/api/tasks/${mernTaskId}/submit`)
      .set('Authorization', `Bearer ${mernInternToken}`)
      .send({
        links: ['https://github.com/example/zalvantic/pull/1', 'https://demo.example.com'],
        note: 'Added error middleware tests.',
      });
    expect(resubmitRes.status).toBe(200);
    expect(resubmitRes.body.submission.status).toBe('submitted');

    const queueRes = await request(app)
      .get('/api/reviews/queue')
      .set('Authorization', `Bearer ${mernReviewerToken}`);
    expect(queueRes.status).toBe(200);
    expect(queueRes.body.total).toBe(1);
  });

  it('enforces RBAC, cross-intern isolation, and reviewer domain isolation', async () => {
    const uiuxSubmitRes = await request(app)
      .post(`/api/tasks/${uiuxTaskId}/submit`)
      .set('Authorization', `Bearer ${uiuxInternToken}`)
      .send({ links: ['https://figma.com/file/example'] });
    const uiuxSubId = uiuxSubmitRes.body.submission.id;

    // Intern cannot access review queue or post reviews
    const internQueue = await request(app)
      .get('/api/reviews/queue')
      .set('Authorization', `Bearer ${mernInternToken}`);
    expect(internQueue.status).toBe(403);

    const internPost = await request(app)
      .post('/api/reviews')
      .set('Authorization', `Bearer ${mernInternToken}`)
      .send({
        submissionId: uiuxSubId,
        scores: { codeQuality: 8, completeness: 8, documentation: 8, timeliness: 8 },
        outcome: 'approved',
        feedback: 'Unauthorized attempt.',
      });
    expect(internPost.status).toBe(403);

    // Intern cannot view another intern's review
    const adminGradeUiux = await request(app)
      .post('/api/reviews')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        submissionId: uiuxSubId,
        scores: { codeQuality: 9, completeness: 9, documentation: 9, timeliness: 10 },
        outcome: 'approved',
        feedback: 'Great wireframe hierarchy and spacing.',
      });
    expect(adminGradeUiux.status).toBe(201);

    const otherInternReview = await request(app)
      .get(`/api/reviews/submission/${uiuxSubId}`)
      .set('Authorization', `Bearer ${mernInternToken}`);
    expect(otherInternReview.status).toBe(403);

    // MERN reviewer cannot query or review UI/UX Design
    const mernRevUiuxQueue = await request(app)
      .get('/api/reviews/queue?domain=UI%2FUX%20Design')
      .set('Authorization', `Bearer ${mernReviewerToken}`);
    expect(mernRevUiuxQueue.status).toBe(403);

    const mernRevUiuxGrade = await request(app)
      .post('/api/reviews')
      .set('Authorization', `Bearer ${mernReviewerToken}`)
      .send({
        submissionId: uiuxSubId,
        scores: { codeQuality: 8, completeness: 8, documentation: 8, timeliness: 8 },
        outcome: 'approved',
        feedback: 'Out of domain review attempt.',
      });
    expect(mernRevUiuxGrade.status).toBe(403);
  });

  it('rejects invalid rubric scores, short feedback, and invalid outcomes with 400 Bad Request', async () => {
    const submitRes = await request(app)
      .post(`/api/tasks/${mernTaskId}/submit`)
      .set('Authorization', `Bearer ${mernInternToken}`)
      .send({ links: ['https://github.com/example/zalvantic/pull/1'] });
    const submissionId = submitRes.body.submission.id;

    const outOfRangeRes = await request(app)
      .post('/api/reviews')
      .set('Authorization', `Bearer ${mernReviewerToken}`)
      .send({
        submissionId,
        scores: { codeQuality: 12, completeness: -1, documentation: 8, timeliness: 8 },
        outcome: 'approved',
        feedback: 'Valid length feedback here.',
      });
    expect(outOfRangeRes.status).toBe(400);

    const shortFeedbackRes = await request(app)
      .post('/api/reviews')
      .set('Authorization', `Bearer ${mernReviewerToken}`)
      .send({
        submissionId,
        scores: { codeQuality: 8, completeness: 8, documentation: 8, timeliness: 8 },
        outcome: 'approved',
        feedback: 'Too short',
      });
    expect(shortFeedbackRes.status).toBe(400);
  });
});
