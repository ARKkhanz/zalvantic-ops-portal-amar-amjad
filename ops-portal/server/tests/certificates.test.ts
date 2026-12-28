import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '../src/app';
import { Certificate } from '../src/models/Certificate';
import { Cohort } from '../src/models/Cohort';
import { Intern } from '../src/models/Intern';
import { Review } from '../src/models/Review';
import { Submission } from '../src/models/Submission';
import { Task } from '../src/models/Task';
import { User, UserRole } from '../src/models/User';

describe('Certificates, PDF/QR & Public Verification Integration Tests (Week 6)', () => {
  let mongoServer: MongoMemoryServer;
  const accessSecret = 'test-access-secret-week6-suite';
  const refreshSecret = 'test-refresh-secret-week6-suite';

  let adminToken: string;
  let reviewerToken: string;
  let intern1Token: string;
  let intern2Token: string;
  const taskIds: string[] = [];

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
    taskIds.length = 0;
    await Certificate.deleteMany({});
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

    const reviewerUser = await User.create({
      name: 'Jordan Lee',
      email: 'reviewer@example.com',
      passwordHash,
      role: 'reviewer',
      domains: ['MERN / MEAN Stack'],
    });
    reviewerToken = signTestAccessToken(
      reviewerUser._id.toString(),
      reviewerUser.email,
      'reviewer'
    );

    const cohort = await Cohort.create({
      name: 'Cohort 2026-Q1',
      startDate: new Date('2026-01-15'),
      domains: ['MERN / MEAN Stack'],
      status: 'active',
    });

    const intern1User = await User.create({
      name: 'Maya Lin',
      email: 'maya.intern@example.com',
      passwordHash,
      role: 'intern',
    });
    intern1Token = signTestAccessToken(intern1User._id.toString(), intern1User.email, 'intern');
    await Intern.create({
      user: intern1User._id,
      cohort: cohort.name,
      cohortId: cohort._id,
      domain: 'MERN / MEAN Stack',
      status: 'active',
    });

    const intern2User = await User.create({
      name: 'Liam Patel',
      email: 'liam.intern@example.com',
      passwordHash,
      role: 'intern',
    });
    intern2Token = signTestAccessToken(intern2User._id.toString(), intern2User.email, 'intern');
    await Intern.create({
      user: intern2User._id,
      cohort: cohort.name,
      cohortId: cohort._id,
      domain: 'MERN / MEAN Stack',
      status: 'active',
    });

    const now = Date.now();
    for (let week = 1; week <= 8; week += 1) {
      const task = await Task.create({
        cohort: cohort._id,
        domain: 'MERN / MEAN Stack',
        weekNumber: week,
        title: `Week ${week} Milestone`,
        brief: `Complete Week ${week} deliverables.`,
        releaseAt: new Date(now - 10 * 24 * 3600 * 1000),
        dueAt: new Date(now + 10 * 24 * 3600 * 1000),
        latePolicy: 'allow_late',
      });
      taskIds.push(task._id.toString());
    }
  });

  afterAll(async () => {
    await mongoose.disconnect();
    await mongoServer.stop();
  });

  it('does not issue certificate for 7/8 approved tasks, then auto-issues on 8th approval, verifies publicly, and streams %PDF-', async () => {
    // Submit and approve Weeks 1..7
    for (let i = 0; i < 7; i += 1) {
      const subRes = await request(app)
        .post(`/api/tasks/${taskIds[i]}/submit`)
        .set('Authorization', `Bearer ${intern1Token}`)
        .send({ links: [`https://github.com/example/week-${i + 1}/pull/1`] });
      expect(subRes.status).toBe(201);

      const revRes = await request(app)
        .post('/api/reviews')
        .set('Authorization', `Bearer ${reviewerToken}`)
        .send({
          submissionId: subRes.body.submission.id,
          scores: { codeQuality: 9, completeness: 9, documentation: 9, timeliness: 10 },
          outcome: 'approved',
          feedback: `Week ${i + 1} approved with strong code quality.`,
        });
      expect(revRes.status).toBe(201);
    }

    // 7/8 -> NOT issued yet
    const partialCertRes = await request(app)
      .get('/api/certificates/me')
      .set('Authorization', `Bearer ${intern1Token}`);
    expect(partialCertRes.status).toBe(200);
    expect(partialCertRes.body.issued).toBe(false);
    expect(partialCertRes.body.certificate).toBeNull();
    expect(partialCertRes.body.progress).toEqual({
      approvedCount: 7,
      requiredCount: 8,
    });

    // Submit and approve Week 8 -> triggers automatic certificate issuance
    const week8SubRes = await request(app)
      .post(`/api/tasks/${taskIds[7]}/submit`)
      .set('Authorization', `Bearer ${intern1Token}`)
      .send({ links: ['https://github.com/example/week-8/pull/1'] });
    expect(week8SubRes.status).toBe(201);

    const week8RevRes = await request(app)
      .post('/api/reviews')
      .set('Authorization', `Bearer ${reviewerToken}`)
      .send({
        submissionId: week8SubRes.body.submission.id,
        scores: { codeQuality: 10, completeness: 10, documentation: 9, timeliness: 10 },
        outcome: 'approved',
        feedback: 'Week 8 capstone approved. Great work across the entire cohort!',
      });
    expect(week8RevRes.status).toBe(201);

    // 8/8 -> Certificate issued
    const issuedCertRes = await request(app)
      .get('/api/certificates/me')
      .set('Authorization', `Bearer ${intern1Token}`);
    expect(issuedCertRes.status).toBe(200);
    expect(issuedCertRes.body.issued).toBe(true);
    expect(issuedCertRes.body.certificate).toBeDefined();
    expect(issuedCertRes.body.certificate.holderName).toBe('Maya Lin');
    expect(issuedCertRes.body.certificate.domain).toBe('MERN / MEAN Stack');
    expect(issuedCertRes.body.certificate.issuedAt).toBeDefined();

    const code: string = issuedCertRes.body.certificate.code;
    expect(typeof code).toBe('string');
    expect(code.length).toBeGreaterThanOrEqual(32);

    // Public verification WITHOUT Authorization header -> 200 OK
    const publicValidRes = await request(app).get(`/api/certificates/verify/${code}`);
    expect(publicValidRes.status).toBe(200);
    expect(publicValidRes.body.valid).toBe(true);
    expect(publicValidRes.body.certificate.holderName).toBe('Maya Lin');
    expect(publicValidRes.body.certificate.domain).toBe('MERN / MEAN Stack');
    expect(publicValidRes.body.certificate.issuedAt).toBeDefined();

    // Public verification with wrong code -> 404 Not Found
    const publicInvalidRes = await request(app).get(
      '/api/certificates/verify/nonexistent-fake-code-1234567890'
    );
    expect(publicInvalidRes.status).toBe(404);
    expect(publicInvalidRes.body.valid).toBe(false);
    expect(publicInvalidRes.body.message).toBe('Certificate not found');

    // PDF download as owner intern -> 200 OK, application/pdf, %PDF- magic bytes
    const ownerPdfRes = await request(app)
      .get(`/api/certificates/${code}/pdf`)
      .set('Authorization', `Bearer ${intern1Token}`)
      .buffer(true)
      .parse(binaryParser);
    expect(ownerPdfRes.status).toBe(200);
    expect(ownerPdfRes.headers['content-type']).toContain('application/pdf');
    const pdfBuf = ownerPdfRes.body as Buffer;
    expect(pdfBuf.subarray(0, 5).toString('utf-8')).toBe('%PDF-');
    expect(pdfBuf.length).toBeGreaterThan(1000);

    // PDF download as Admin -> 200 OK
    const adminPdfRes = await request(app)
      .get(`/api/certificates/${code}/pdf`)
      .set('Authorization', `Bearer ${adminToken}`)
      .buffer(true)
      .parse(binaryParser);
    expect(adminPdfRes.status).toBe(200);

    // PDF download as another intern -> 403 Forbidden
    const otherInternPdfRes = await request(app)
      .get(`/api/certificates/${code}/pdf`)
      .set('Authorization', `Bearer ${intern2Token}`);
    expect(otherInternPdfRes.status).toBe(403);
  });
});
