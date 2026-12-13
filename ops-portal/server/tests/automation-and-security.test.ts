import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '../src/app';
import { AuditLog } from '../src/models/AuditLog';
import { Certificate } from '../src/models/Certificate';
import { Cohort } from '../src/models/Cohort';
import { Intern } from '../src/models/Intern';
import { Review } from '../src/models/Review';
import { Submission } from '../src/models/Submission';
import { Task } from '../src/models/Task';
import { User, UserRole } from '../src/models/User';
import { clearSentEmails, getSentEmails } from '../src/services/email.service';
import { processScheduledTasks } from '../src/services/scheduler.service';

describe('Week 7 Automation, Email Notifications, Security Hardening & Audit Logs', () => {
  let mongoServer: MongoMemoryServer;
  const accessSecret = 'test-access-secret-week7-suite';
  const refreshSecret = 'test-refresh-secret-week7-suite';

  let adminToken: string;
  let reviewerToken: string;
  let internToken: string;
  let cohortId: mongoose.Types.ObjectId;
  let internId: mongoose.Types.ObjectId;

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
    clearSentEmails();
    delete process.env.AUTH_RATE_LIMIT_MAX;

    await AuditLog.deleteMany({});
    await Certificate.deleteMany({});
    await Review.deleteMany({});
    await Submission.deleteMany({});
    await Task.deleteMany({});
    await Intern.deleteMany({});
    await Cohort.deleteMany({});
    await User.deleteMany({});

    const passwordHash = await bcrypt.hash('Password123!', 10);

    const adminUser = await User.create({
      name: 'Admin User',
      email: 'admin.w7@example.com',
      passwordHash,
      role: 'admin',
    });
    adminToken = signTestAccessToken(adminUser._id.toString(), adminUser.email, 'admin');

    const reviewerUser = await User.create({
      name: 'Reviewer User',
      email: 'reviewer.w7@example.com',
      passwordHash,
      role: 'reviewer',
      domains: ['Full-Stack Web Development'],
    });
    reviewerToken = signTestAccessToken(
      reviewerUser._id.toString(),
      reviewerUser.email,
      'reviewer'
    );

    const cohort = await Cohort.create({
      name: 'Cohort 2026-W7',
      startDate: new Date('2026-03-01T00:00:00.000Z'),
      domains: ['Full-Stack Web Development'],
      status: 'active',
    });
    cohortId = cohort._id;

    const internUser = await User.create({
      name: 'Amina Khan',
      email: 'amina.w7@example.com',
      passwordHash,
      role: 'intern',
    });
    internToken = signTestAccessToken(internUser._id.toString(), internUser.email, 'intern');

    const intern = await Intern.create({
      user: internUser._id,
      cohort: cohort.name,
      cohortId: cohort._id,
      domain: 'Full-Stack Web Development',
      status: 'active',
    });
    internId = intern._id;
  });

  afterAll(async () => {
    await mongoose.disconnect();
    await mongoServer.stop();
  });

  it('executes a simulated 8-week automated run: scheduled releases, emails, deadline closure, reviews, and Week 8 certificate issuance', async () => {
    const baseTime = Date.now() + 24 * 3600 * 1000;
    const weekMs = 7 * 24 * 3600 * 1000;
    const tasks = [];

    for (let week = 1; week <= 8; week += 1) {
      const releaseAt = new Date(baseTime + (week - 1) * weekMs);
      const dueAt = new Date(releaseAt.getTime() + 5 * 24 * 3600 * 1000);
      const task = await Task.create({
        cohort: cohortId,
        domain: 'Full-Stack Web Development',
        weekNumber: week,
        title: `Week ${week} Engineering Deliverable`,
        brief: `Deliverable specification for Week ${week}.`,
        releaseAt,
        dueAt,
        latePolicy: week === 3 ? 'block_late' : 'allow_late',
        isReleased: false,
      });
      tasks.push(task);
    }

    for (let week = 1; week <= 8; week += 1) {
      const task = tasks[week - 1];
      const releaseSimTime = new Date(task.releaseAt.getTime() + 60 * 1000);

      // 1. Trigger scheduled release at simulated Week N release timestamp
      const relResult = await processScheduledTasks(releaseSimTime);
      expect(relResult.releasedCount).toBe(1);
      expect(relResult.emailsSent).toBe(1);

      // Verify idempotency: running again at same timestamp does not re-send
      const repeatResult = await processScheduledTasks(releaseSimTime);
      expect(repeatResult.releasedCount).toBe(0);
      expect(repeatResult.emailsSent).toBe(0);

      // Align wall-clock releaseAt so HTTP submit endpoint sees task as currently released
      await Task.updateOne(
        { _id: task._id },
        { $set: { releaseAt: new Date(Date.now() - 60 * 1000) } }
      );

      // 2. Intern submits task
      const submitRes = await request(app)
        .post(`/api/tasks/${task._id.toString()}/submit`)
        .set('Authorization', `Bearer ${internToken}`)
        .send({
          links: [`https://github.com/zalvantic-intern/week-${week}-solution`],
          notes: `Completed all Week ${week} requirements.`,
        });
      expect(submitRes.status).toBe(201);
      const submissionId = submitRes.body.submission?.id || submitRes.body.submission?._id;
      expect(submissionId).toBeDefined();

      // 3. Reviewer approves submission
      const reviewRes = await request(app)
        .post('/api/reviews')
        .set('Authorization', `Bearer ${reviewerToken}`)
        .send({
          submissionId,
          scores: {
            codeQuality: 9,
            completeness: 9,
            documentation: 8,
            timeliness: 10,
          },
          outcome: 'approved',
          feedback: `Solid work on Week ${week}!`,
        });
      expect([200, 201]).toContain(reviewRes.status);
    }

        // 4. Verify Week 3 (block_late) was auto-closed once simulated time passed its dueAt (during Week 4 tick) and is idempotent
    const week3Task = tasks[2];
    const afterWeek3Due = new Date(week3Task.dueAt.getTime() + 3600 * 1000);
    const closeResult = await processScheduledTasks(afterWeek3Due);
    expect(closeResult.closedCount).toBe(0);

    const updatedWeek3 = await Task.findById(week3Task._id).lean();
    expect(updatedWeek3?.closedAt).toBeTruthy();

    // 5. Verify emails sent: 8 task releases + 8 review completions + 1 certificate issued = 17 emails
    const sentEmails = getSentEmails();
    expect(sentEmails.length).toBe(17);
    expect(sentEmails.filter((e) => e.subject.includes('Task Released')).length).toBe(8);
    expect(sentEmails.filter((e) => e.subject.includes('Review Completed')).length).toBe(8);
    const certEmails = sentEmails.filter((e) => e.subject.includes('Certificate is Ready'));
    expect(certEmails.length).toBe(1);
    expect(certEmails[0].to).toBe('amina.w7@example.com');
    expect(certEmails[0].text).toContain('/verify/');

    // 6. Verify Certificate exists in DB
    const cert = await Certificate.findOne({ intern: internId }).lean();
    expect(cert).toBeTruthy();
    expect(certEmails[0].text).toContain(cert!.code);
  });

  it('enforces Helmet security headers and strips NoSQL injection operators', async () => {
    const healthRes = await request(app).get('/api/health');
    expect(healthRes.status).toBe(200);
    expect(healthRes.headers['x-content-type-options']).toBe('nosniff');
    expect(healthRes.headers['x-frame-options']).toBe('DENY');
    expect(healthRes.headers['x-powered-by']).toBeUndefined();

    // Attempt NoSQL operator injection on login
    const injectionRes = await request(app)
      .post('/api/auth/login')
      .send({
        email: { $gt: '' },
        password: { $ne: null },
      });
    expect([400, 401]).toContain(injectionRes.status);
  });

  it('enforces auth rate limiting and returns 429 Too Many Requests when threshold is exceeded', async () => {
    process.env.AUTH_RATE_LIMIT_MAX = '5';

    for (let i = 0; i < 4; i += 1) {
      const res = await request(app)
        .post('/api/auth/login')
        .send({ email: 'nobody@example.com', password: 'WrongPassword1!' });
      expect(res.status).toBe(401);
    }

    const limitedRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'nobody@example.com', password: 'WrongPassword1!' });
    expect(limitedRes.status).toBe(429);
    expect(limitedRes.body.error).toMatch(/too many/i);
  });

  it('records audit logs and restricts GET /api/audit-logs to admin role only', async () => {
    // Trigger a failed login to create an audit event
    await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin.w7@example.com', password: 'WrongPassword!' });

    // Trigger a successful login
    await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin.w7@example.com', password: 'Password123!' });

    // Reviewer and Intern must be blocked (403 Forbidden)
    const revRes = await request(app)
      .get('/api/audit-logs')
      .set('Authorization', `Bearer ${reviewerToken}`);
    expect(revRes.status).toBe(403);

    const internRes = await request(app)
      .get('/api/audit-logs')
      .set('Authorization', `Bearer ${internToken}`);
    expect(internRes.status).toBe(403);

    // Admin can query and filter audit logs
    const adminRes = await request(app)
      .get('/api/audit-logs?action=AUTH_LOGIN_SUCCESS')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminRes.status).toBe(200);
    expect(Array.isArray(adminRes.body.data)).toBe(true);
    expect(adminRes.body.data.length).toBeGreaterThanOrEqual(1);
    expect(adminRes.body.data[0].action).toBe('AUTH_LOGIN_SUCCESS');
  });
});
