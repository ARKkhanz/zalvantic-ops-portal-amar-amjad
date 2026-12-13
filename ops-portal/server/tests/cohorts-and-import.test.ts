import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '../src/app';
import { Cohort } from '../src/models/Cohort';
import { Intern } from '../src/models/Intern';
import { User, UserRole } from '../src/models/User';

describe('Cohorts, Domains, CSV Import & Pagination Integration Tests (Week 3)', () => {
  let mongoServer: MongoMemoryServer;
  const accessSecret = 'test-access-secret-week3-suite';
  const refreshSecret = 'test-refresh-secret-week3-suite';

  let adminToken: string;
  let reviewerToken: string;
  let internToken: string;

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

    const internUser = await User.create({
      name: 'Intern Tester',
      email: 'intern@example.com',
      passwordHash,
      role: 'intern',
    });
    internToken = signTestAccessToken(internUser._id.toString(), internUser.email, 'intern');
  });

  afterAll(async () => {
    await mongoose.disconnect();
    await mongoServer.stop();
  });

  describe('Cohort & Domain CRUD and RBAC', () => {
    it('allows admin to create, list, inspect, update domains, and delete a cohort', async () => {
      const createRes = await request(app)
        .post('/api/cohorts')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Cohort 2026-Q4',
          startDate: '2026-10-01',
          domains: ['MERN / MEAN Stack', 'AI / ML', 'UI/UX Design'],
          status: 'active',
        });

      expect(createRes.status).toBe(201);
      expect(createRes.body.cohort.name).toBe('Cohort 2026-Q4');
      expect(createRes.body.cohort.domains).toEqual(['MERN / MEAN Stack', 'AI / ML', 'UI/UX Design']);

      const cohortId = createRes.body.cohort.id;

      const listRes = await request(app)
        .get('/api/cohorts')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(listRes.status).toBe(200);
      expect(listRes.body.cohorts).toHaveLength(1);
      expect(listRes.body.pagination.total).toBe(1);

      const getOneRes = await request(app)
        .get(`/api/cohorts/${cohortId}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(getOneRes.status).toBe(200);
      expect(getOneRes.body.domainCounts).toEqual({
        'MERN / MEAN Stack': 0,
        'AI / ML': 0,
        'UI/UX Design': 0,
      });

      const patchRes = await request(app)
        .patch(`/api/cohorts/${cohortId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          domains: ['MERN / MEAN Stack', 'AI / ML', 'DevOps'],
        });
      expect(patchRes.status).toBe(200);
      expect(patchRes.body.cohort.domains).toEqual(['MERN / MEAN Stack', 'AI / ML', 'DevOps']);

      const deleteRes = await request(app)
        .delete(`/api/cohorts/${cohortId}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(deleteRes.status).toBe(200);
    });

    it('enforces RBAC: reviewer can GET cohorts but gets 403 on write; intern gets 403 on cohorts and import', async () => {
      const cohortRes = await request(app)
        .post('/api/cohorts')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Cohort RBAC',
          startDate: '2026-10-01',
          domains: ['AI / ML'],
        });
      const cohortId = cohortRes.body.cohort.id;

      const revList = await request(app)
        .get('/api/cohorts')
        .set('Authorization', `Bearer ${reviewerToken}`);
      expect(revList.status).toBe(200);

      const revPost = await request(app)
        .post('/api/cohorts')
        .set('Authorization', `Bearer ${reviewerToken}`)
        .send({ name: 'Blocked', startDate: '2026-10-01', domains: ['AI / ML'] });
      expect(revPost.status).toBe(403);

      const revPatch = await request(app)
        .patch(`/api/cohorts/${cohortId}`)
        .set('Authorization', `Bearer ${reviewerToken}`)
        .send({ status: 'completed' });
      expect(revPatch.status).toBe(403);

      const revDelete = await request(app)
        .delete(`/api/cohorts/${cohortId}`)
        .set('Authorization', `Bearer ${reviewerToken}`);
      expect(revDelete.status).toBe(403);

      const internList = await request(app)
        .get('/api/cohorts')
        .set('Authorization', `Bearer ${internToken}`);
      expect(internList.status).toBe(403);

      const internImport = await request(app)
        .post('/api/interns/import')
        .set('Authorization', `Bearer ${internToken}`)
        .attach('file', Buffer.from('name,email,domain,cohort,status\n'), 'test.csv');
      expect(internImport.status).toBe(403);
    });
  });

  describe('60-Row CSV Import & Pagination/Filtering Benchmark', () => {
    it('imports 55 valid rows, rejects 5 invalid rows with row-specific errors, and paginates GET /api/interns', async () => {
      await request(app)
        .post('/api/cohorts')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Cohort 2026-Q4',
          startDate: '2026-10-01',
          domains: ['MERN / MEAN Stack', 'AI / ML', 'UI/UX Design', 'DevOps'],
          status: 'active',
        });

      const rows: string[] = ['name,email,domain,cohort,status'];

      // 55 valid rows (alternating domains so we can test domain filtering)
      for (let i = 1; i <= 55; i += 1) {
        const domain = i % 2 === 0 ? 'AI / ML' : 'MERN / MEAN Stack';
        const status = i <= 50 ? 'active' : 'completed';
        rows.push(`Intern ${i},intern${i}@example.com,${domain},Cohort 2026-Q4,${status}`);
      }

      // 5 intentionally invalid rows (rows 56..60)
      rows.push('Bad Email User,not-an-email,AI / ML,Cohort 2026-Q4,active'); // row 56: invalid email
      rows.push('Duplicate User,intern1@example.com,AI / ML,Cohort 2026-Q4,active'); // row 57: duplicate email
      rows.push('Missing Cohort User,nocohort@example.com,AI / ML,NonExistent Cohort,active'); // row 58: cohort not found
      rows.push('Bad Domain User,baddomain@example.com,Blockchain,Cohort 2026-Q4,active'); // row 59: domain not allowed
      rows.push('A,shortname@example.com,AI / ML,Cohort 2026-Q4,active'); // row 60: name too short

      const csvBuffer = Buffer.from(rows.join('\n'), 'utf-8');

      const importRes = await request(app)
        .post('/api/interns/import')
        .set('Authorization', `Bearer ${adminToken}`)
        .attach('file', csvBuffer, 'batch-60.csv');

      expect(importRes.status).toBe(200);
      expect(importRes.body.summary).toEqual({
        totalRows: 60,
        importedCount: 55,
        failedCount: 5,
      });
      expect(importRes.body.imported).toHaveLength(55);
      expect(importRes.body.errors).toHaveLength(5);

      expect(importRes.body.errors).toEqual([
        { row: 56, email: 'not-an-email', reason: 'Invalid email format' },
        { row: 57, email: 'intern1@example.com', reason: 'Duplicate email' },
        { row: 58, email: 'nocohort@example.com', reason: 'Cohort not found' },
        {
          row: 59,
          email: 'baddomain@example.com',
          reason: 'Domain not allowed in cohort (Cohort 2026-Q4)',
        },
        {
          row: 60,
          email: 'shortname@example.com',
          reason: 'Name must be at least 2 characters',
        },
      ]);

      const storedCount = await Intern.countDocuments({});
      expect(storedCount).toBe(55);

      // Pagination: page 1, page 2, page 6
      const page1 = await request(app)
        .get('/api/interns?page=1&limit=10')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(page1.status).toBe(200);
      expect(page1.body.interns).toHaveLength(10);
      expect(page1.body.pagination).toEqual({
        total: 55,
        page: 1,
        limit: 10,
        totalPages: 6,
      });

      const page2 = await request(app)
        .get('/api/interns?page=2&limit=10')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(page2.status).toBe(200);
      expect(page2.body.interns).toHaveLength(10);

      const page6 = await request(app)
        .get('/api/interns?page=6&limit=10')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(page6.status).toBe(200);
      expect(page6.body.interns).toHaveLength(5);

      // Filtering by domain, status, cohort, and search
      const aiFilter = await request(app)
        .get('/api/interns?domain=AI%20/%20ML&limit=100')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(aiFilter.status).toBe(200);
      expect(aiFilter.body.total).toBe(27);

      const completedFilter = await request(app)
        .get('/api/interns?status=completed&limit=100')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(completedFilter.status).toBe(200);
      expect(completedFilter.body.total).toBe(5);

      const cohortFilter = await request(app)
        .get('/api/interns?cohort=Cohort%202026-Q4&limit=100')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(cohortFilter.status).toBe(200);
      expect(cohortFilter.body.total).toBe(55);

      const searchFilter = await request(app)
        .get('/api/interns?search=intern55@example.com')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(searchFilter.status).toBe(200);
      expect(searchFilter.body.total).toBe(1);
    });
  });
});
