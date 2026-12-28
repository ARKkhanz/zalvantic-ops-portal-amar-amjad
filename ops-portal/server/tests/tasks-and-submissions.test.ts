import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '../src/app';
import { Cohort } from '../src/models/Cohort';
import { Intern } from '../src/models/Intern';
import { Submission } from '../src/models/Submission';
import { Task } from '../src/models/Task';
import { User, UserRole } from '../src/models/User';

describe('Weekly Tasks & Submissions Integration Tests (Week 4)', () => {
  let mongoServer: MongoMemoryServer;
  const accessSecret = 'test-access-secret-week4-suite';
  const refreshSecret = 'test-refresh-secret-week4-suite';

  let adminToken: string;
  let reviewerToken: string;
  let internAToken: string;
  let cohortAId: string;
  let cohortBId: string;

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

    const reviewerUser = await User.create({
      name: 'Reviewer Tester',
      email: 'reviewer@example.com',
      passwordHash,
      role: 'reviewer',
    });
    reviewerToken = signTestAccessToken(
      reviewerUser._id.toString(),
      reviewerUser.email,
      'reviewer'
    );

    const cohortA = await Cohort.create({
      name: 'Cohort A',
      startDate: new Date('2026-01-01'),
      domains: ['MERN / MEAN Stack', 'AI / ML'],
      status: 'active',
    });
    cohortAId = cohortA._id.toString();

    const cohortB = await Cohort.create({
      name: 'Cohort B',
      startDate: new Date('2026-02-01'),
      domains: ['MERN / MEAN Stack'],
      status: 'active',
    });
    cohortBId = cohortB._id.toString();

    const internAUser = await User.create({
      name: 'Maya Lin',
      email: 'maya.intern@example.com',
      passwordHash,
      role: 'intern',
    });
    internAToken = signTestAccessToken(internAUser._id.toString(), internAUser.email, 'intern');

    await Intern.create({
      user: internAUser._id,
      cohort: cohortA.name,
      cohortId: cohortA._id,
      domain: 'MERN / MEAN Stack',
      status: 'active',
    });
  });

  afterAll(async () => {
    await mongoose.disconnect();
    await mongoServer.stop();
  });

  it('enforces Task CRUD RBAC, future task lockout, cross-cohort/domain isolation, and late-submission policies', async () => {
    const now = Date.now();
    const pastRelease = new Date(now - 7 * 24 * 3600 * 1000).toISOString();
    const futureDue = new Date(now + 7 * 24 * 3600 * 1000).toISOString();
    const pastDue = new Date(now - 2 * 3600 * 1000).toISOString();
    const futureRelease = new Date(now + 7 * 24 * 3600 * 1000).toISOString();
    const farFutureDue = new Date(now + 14 * 24 * 3600 * 1000).toISOString();

    // 1. Admin creates Week 1 (open), Week 2 (past due, allow_late), Week 3 (past due, block_late), Week 4 (future release)
    const w1Res = await request(app)
      .post('/api/tasks')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        cohort: cohortAId,
        domain: 'MERN / MEAN Stack',
        weekNumber: 1,
        title: 'Week 1: Auth & Setup',
        brief: 'Build JWT auth.',
        releaseAt: pastRelease,
        dueAt: futureDue,
        latePolicy: 'allow_late',
      });
    expect(w1Res.status).toBe(201);
    const currentTaskId = w1Res.body.task.id;

    const w2Res = await request(app)
      .post('/api/tasks')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        cohort: cohortAId,
        domain: 'MERN / MEAN Stack',
        weekNumber: 2,
        title: 'Week 2: Interns CRUD',
        brief: 'Build RBAC.',
        releaseAt: pastRelease,
        dueAt: pastDue,
        latePolicy: 'allow_late',
      });
    expect(w2Res.status).toBe(201);
    const lateAllowedTaskId = w2Res.body.task.id;

    const w3Res = await request(app)
      .post('/api/tasks')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        cohort: cohortAId,
        domain: 'MERN / MEAN Stack',
        weekNumber: 3,
        title: 'Week 3: Cohorts',
        brief: 'Build CSV import.',
        releaseAt: pastRelease,
        dueAt: pastDue,
        latePolicy: 'block_late',
        gracePeriodHours: 0,
      });
    expect(w3Res.status).toBe(201);
    const lateBlockedTaskId = w3Res.body.task.id;

    const w4Res = await request(app)
      .post('/api/tasks')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        cohort: cohortAId,
        domain: 'MERN / MEAN Stack',
        weekNumber: 4,
        title: 'Week 4: Future Task',
        brief: 'Unreleased task.',
        releaseAt: futureRelease,
        dueAt: farFutureDue,
        latePolicy: 'allow_late',
      });
    expect(w4Res.status).toBe(201);
    const futureTaskId = w4Res.body.task.id;

    // Cross-cohort and cross-domain tasks
    const otherCohortTaskRes = await request(app)
      .post('/api/tasks')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        cohort: cohortBId,
        domain: 'MERN / MEAN Stack',
        weekNumber: 1,
        title: 'Cohort B Task',
        brief: 'Other cohort.',
        releaseAt: pastRelease,
        dueAt: futureDue,
      });
    expect(otherCohortTaskRes.status).toBe(201);
    const otherCohortTaskId = otherCohortTaskRes.body.task.id;

    const otherDomainTaskRes = await request(app)
      .post('/api/tasks')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        cohort: cohortAId,
        domain: 'AI / ML',
        weekNumber: 1,
        title: 'AI/ML Task',
        brief: 'Other domain.',
        releaseAt: pastRelease,
        dueAt: futureDue,
      });
    expect(otherDomainTaskRes.status).toBe(201);
    const otherDomainTaskId = otherDomainTaskRes.body.task.id;

    // 2. RBAC: intern & reviewer cannot create/update/delete tasks
    for (const token of [internAToken, reviewerToken]) {
      const p = await request(app)
        .post('/api/tasks')
        .set('Authorization', `Bearer ${token}`)
        .send({
          cohort: cohortAId,
          domain: 'MERN / MEAN Stack',
          weekNumber: 5,
          title: 'Blocked',
          brief: 'Blocked',
          releaseAt: pastRelease,
          dueAt: futureDue,
        });
      expect(p.status).toBe(403);

      const u = await request(app)
        .patch(`/api/tasks/${currentTaskId}`)
        .set('Authorization', `Bearer ${token}`)
        .send({ title: 'Blocked' });
      expect(u.status).toBe(403);

      const d = await request(app)
        .delete(`/api/tasks/${currentTaskId}`)
        .set('Authorization', `Bearer ${token}`)
        .send();
      expect(d.status).toBe(403);
    }

    // 3. Future Task Lockout: intern sees only released tasks in their cohort+domain (Weeks 1, 2, 3)
    const internListRes = await request(app)
      .get('/api/tasks')
      .set('Authorization', `Bearer ${internAToken}`);
    expect(internListRes.status).toBe(200);
    expect(internListRes.body.tasks).toHaveLength(3);
    expect(internListRes.body.tasks.map((t: { id: string }) => t.id)).not.toContain(futureTaskId);

    const futureGetRes = await request(app)
      .get(`/api/tasks/${futureTaskId}`)
      .set('Authorization', `Bearer ${internAToken}`);
    expect(futureGetRes.status).toBe(403);

    const futureSubmitRes = await request(app)
      .post(`/api/tasks/${futureTaskId}/submit`)
      .set('Authorization', `Bearer ${internAToken}`)
      .send({ links: ['https://github.com/example/pr/1'] });
    expect(futureSubmitRes.status).toBe(403);
    expect(futureSubmitRes.body.message).toBe('Task has not been released yet');

    // 4. Cross-Cohort & Cross-Domain Isolation
    const otherCohortGet = await request(app)
      .get(`/api/tasks/${otherCohortTaskId}`)
      .set('Authorization', `Bearer ${internAToken}`);
    expect(otherCohortGet.status).toBe(403);

    const otherDomainSubmit = await request(app)
      .post(`/api/tasks/${otherDomainTaskId}/submit`)
      .set('Authorization', `Bearer ${internAToken}`)
      .send({ links: ['https://github.com/example/pr/2'] });
    expect(otherDomainSubmit.status).toBe(403);

    // 5. Validation on links[]
    const emptyLinksRes = await request(app)
      .post(`/api/tasks/${currentTaskId}/submit`)
      .set('Authorization', `Bearer ${internAToken}`)
      .send({ links: [] });
    expect(emptyLinksRes.status).toBe(400);

    const badUrlRes = await request(app)
      .post(`/api/tasks/${currentTaskId}/submit`)
      .set('Authorization', `Bearer ${internAToken}`)
      .send({ links: ['not-a-valid-url'] });
    expect(badUrlRes.status).toBe(400);

    // 6. On-time submission to current released task -> 201, isLate: false, status: 'submitted'
    const onTimeRes = await request(app)
      .post(`/api/tasks/${currentTaskId}/submit`)
      .set('Authorization', `Bearer ${internAToken}`)
      .send({
        links: ['https://github.com/example/repo/pull/1'],
        note: 'Completed Week 1.',
      });
    expect(onTimeRes.status).toBe(201);
    expect(onTimeRes.body.submission.isLate).toBe(false);
    expect(onTimeRes.body.submission.status).toBe('submitted');

    // 7. Late submission on allow_late -> 201, isLate: true, status: 'late'
    const lateAllowedRes = await request(app)
      .post(`/api/tasks/${lateAllowedTaskId}/submit`)
      .set('Authorization', `Bearer ${internAToken}`)
      .send({
        links: ['https://github.com/example/repo/pull/2'],
        note: 'Submitted late.',
      });
    expect(lateAllowedRes.status).toBe(201);
    expect(lateAllowedRes.body.submission.isLate).toBe(true);
    expect(lateAllowedRes.body.submission.status).toBe('late');

    // 8. Late submission on block_late -> 403 Forbidden
    const lateBlockedRes = await request(app)
      .post(`/api/tasks/${lateBlockedTaskId}/submit`)
      .set('Authorization', `Bearer ${internAToken}`)
      .send({
        links: ['https://github.com/example/repo/pull/3'],
      });
    expect(lateBlockedRes.status).toBe(403);

    // 9. Submission visibility (/my for intern, / for admin & reviewer)
    const mySubsRes = await request(app)
      .get('/api/submissions/my')
      .set('Authorization', `Bearer ${internAToken}`);
    expect(mySubsRes.status).toBe(200);
    expect(mySubsRes.body.submissions).toHaveLength(2);

    const internAllSubsRes = await request(app)
      .get('/api/submissions')
      .set('Authorization', `Bearer ${internAToken}`);
    expect(internAllSubsRes.status).toBe(403);

    const revAllSubsRes = await request(app)
      .get('/api/submissions')
      .set('Authorization', `Bearer ${reviewerToken}`);
    expect(revAllSubsRes.status).toBe(200);
    expect(revAllSubsRes.body.total).toBe(2);
  });
});
