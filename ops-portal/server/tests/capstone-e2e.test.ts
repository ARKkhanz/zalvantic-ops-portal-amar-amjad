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

describe('Week 8 Capstone End-to-End Lifecycle Verification', () => {
  let mongoServer: MongoMemoryServer;
  const accessSecret = 'test-access-secret-week8-capstone';
  const refreshSecret = 'test-refresh-secret-week8-capstone';

  let adminToken: string;
  let reviewerToken: string;

  function signTestAccessToken(userId: string, email: string, role: UserRole): string {
    return jwt.sign({ userId, email, role }, accessSecret, { expiresIn: '15m' });
  }

  function binaryParser(
    res: request.Response,
    callback: (err: Error | null, body: Buffer) => void
  ) {
    const data: Buffer[] = [];
    res.on('data', (chunk: Buffer) => data.push(chunk));
    res.on('end', () => callback(null, Buffer.concat(data)));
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
      name: 'Zalvantic Director',
      email: 'director@zalvantic.local',
      passwordHash,
      role: 'admin',
    });
    adminToken = signTestAccessToken(adminUser._id.toString(), adminUser.email, 'admin');

    const reviewerUser = await User.create({
      name: 'Lead Engineer Reviewer',
      email: 'lead.reviewer@zalvantic.local',
      passwordHash,
      role: 'reviewer',
      domains: ['MERN / MEAN Stack'],
    });
    reviewerToken = signTestAccessToken(
      reviewerUser._id.toString(),
      reviewerUser.email,
      'reviewer'
    );
  });

  afterAll(async () => {
    await mongoose.disconnect();
    await mongoServer.stop();
  });

  it('executes full capstone journey: healthcheck -> cohort -> CSV intern onboarding -> 8-week tasks/submissions/reviews -> PDF certificate -> public verify -> audit trail', async () => {
    // 1. Health & readiness probe
    const healthRes = await request(app).get('/api/health');
    expect(healthRes.status).toBe(200);
    expect(healthRes.body.status).toBe('ok');
    expect(healthRes.body.database).toBe('connected');
    expect(healthRes.body.version).toBe('1.0.0');

    // 2. Admin creates Cohort
    const cohortRes = await request(app)
      .post('/api/cohorts')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Capstone Cohort 2026',
        startDate: '2026-01-01',
        domains: ['MERN / MEAN Stack'],
        status: 'active',
      });
    expect(cohortRes.status).toBe(201);
    const cohortId = cohortRes.body.cohort.id || cohortRes.body.cohort._id;

    // 3. Admin bulk-imports Intern via CSV
    const csvContent = [
      'name,email,domain,cohort',
      'Sara Tariq,sara.capstone@example.com,MERN / MEAN Stack,Capstone Cohort 2026',
    ].join('\n');

    const importRes = await request(app)
      .post('/api/interns/import')
      .set('Authorization', `Bearer ${adminToken}`)
      .attach('file', Buffer.from(csvContent, 'utf-8'), 'interns.csv');
    expect(importRes.status).toBe(200);
    expect(importRes.body.summary.importedCount).toBe(1);

    const internUser = await User.findOne({ email: 'sara.capstone@example.com' }).lean();
    expect(internUser).toBeTruthy();
    const internToken = signTestAccessToken(
      internUser!._id.toString(),
      internUser!.email,
      'intern'
    );

    // 4. Admin creates all 8 weekly tasks & Intern completes + Reviewer approves all 8
    const now = Date.now();
    for (let week = 1; week <= 8; week += 1) {
      const taskRes = await request(app)
        .post('/api/tasks')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          cohort: cohortId,
          domain: 'MERN / MEAN Stack',
          weekNumber: week,
          title: `Week ${week} Capstone Sprint`,
          brief: `Complete Week ${week} deliverables.`,
          releaseAt: new Date(now - 24 * 3600 * 1000).toISOString(),
          dueAt: new Date(now + 7 * 24 * 3600 * 1000).toISOString(),
          latePolicy: 'allow_late',
        });
      expect(taskRes.status).toBe(201);
      const taskId = taskRes.body.task.id || taskRes.body.task._id;

      const submitRes = await request(app)
        .post(`/api/tasks/${taskId}/submit`)
        .set('Authorization', `Bearer ${internToken}`)
        .send({
          links: [`https://github.com/sara-tariq/capstone-week-${week}`],
          notes: `Submitted Week ${week} sprint.`,
        });
      expect(submitRes.status).toBe(201);
      const submissionId = submitRes.body.submission.id || submitRes.body.submission._id;

      const reviewRes = await request(app)
        .post('/api/reviews')
        .set('Authorization', `Bearer ${reviewerToken}`)
        .send({
          submissionId,
          scores: {
            codeQuality: 9,
            completeness: 10,
            documentation: 9,
            timeliness: 10,
          },
          outcome: 'approved',
          feedback: `Excellent execution on Week ${week}.`,
        });
      expect(reviewRes.status).toBe(201);
    }

    // 5. Intern fetches issued certificate & downloads binary PDF
    const myCertRes = await request(app)
      .get('/api/certificates/me')
      .set('Authorization', `Bearer ${internToken}`);
    expect(myCertRes.status).toBe(200);
    expect(myCertRes.body.issued).toBe(true);
    const certCode = myCertRes.body.certificate.code;
    expect(certCode).toMatch(/^CERT-\d{4}-[A-Z0-9]{6}$/);

    const pdfRes = await request(app)
      .get(`/api/certificates/${certCode}/pdf`)
      .set('Authorization', `Bearer ${internToken}`)
      .buffer(true)
      .parse(binaryParser);
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers['content-type']).toContain('application/pdf');
    expect((pdfRes.body as Buffer).subarray(0, 5).toString('ascii')).toBe('%PDF-');

    // 6. Public verification without authentication succeeds
    const verifyRes = await request(app).get(`/api/certificates/verify/${certCode}`);
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.valid).toBe(true);
    expect(verifyRes.body.certificate.holderName).toBe('Sara Tariq');

    // 7. Transactional emails & Admin Audit Logs captured the lifecycle
    expect(getSentEmails().some((e) => e.subject.includes('Certificate is Ready'))).toBe(true);

    const auditRes = await request(app)
      .get('/api/audit-logs?action=CERTIFICATE_ISSUED')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(auditRes.status).toBe(200);
    expect(auditRes.body.data.length).toBe(1);
    expect(auditRes.body.data[0].metadata.code).toBe(certCode);
  });
});
