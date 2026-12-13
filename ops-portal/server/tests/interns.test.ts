import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '../src/app';
import { Intern } from '../src/models/Intern';
import { User, UserRole } from '../src/models/User';

describe('Interns API & RBAC Integration Tests (Week 2)', () => {
  let mongoServer: MongoMemoryServer;
  const accessSecret = 'test-access-secret-week2-suite';
  const refreshSecret = 'test-refresh-secret-week2-suite';

  let adminToken: string;
  let reviewerToken: string;
  let intern1UserId: string;
  let intern1Token: string;
  let intern1ProfileId: string;
  let intern2UserId: string;
  let intern2Token: string;
  let intern2ProfileId: string;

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

    const intern1User = await User.create({
      name: 'Maya Lin',
      email: 'maya.intern@example.com',
      passwordHash,
      role: 'intern',
    });
    intern1UserId = intern1User._id.toString();
    intern1Token = signTestAccessToken(intern1UserId, intern1User.email, 'intern');

    const intern1Profile = await Intern.create({
      user: intern1User._id,
      domain: 'MERN / MEAN Stack',
      cohort: 'Cohort 2026-Q1',
      status: 'active',
    });
    intern1ProfileId = intern1Profile._id.toString();

    const intern2User = await User.create({
      name: 'Liam Patel',
      email: 'liam.intern@example.com',
      passwordHash,
      role: 'intern',
    });
    intern2UserId = intern2User._id.toString();
    intern2Token = signTestAccessToken(intern2UserId, intern2User.email, 'intern');

    const intern2Profile = await Intern.create({
      user: intern2User._id,
      domain: 'AI / ML',
      cohort: 'Cohort 2026-Q1',
      status: 'completed',
    });
    intern2ProfileId = intern2Profile._id.toString();
  });

  afterAll(async () => {
    await mongoose.disconnect();
    await mongoServer.stop();
  });

  describe('Authentication & RBAC Enforcement', () => {
    it('returns 401 Unauthorized for unauthenticated requests to /api/interns', async () => {
      const listRes = await request(app).get('/api/interns');
      expect(listRes.status).toBe(401);

      const meRes = await request(app).get('/api/interns/me');
      expect(meRes.status).toBe(401);

      const createRes = await request(app).post('/api/interns').send({});
      expect(createRes.status).toBe(401);
    });

    it('denies intern role from POST, GET list, PATCH, and DELETE on /api/interns with 403 Forbidden', async () => {
      const postRes = await request(app)
        .post('/api/interns')
        .set('Authorization', `Bearer ${intern1Token}`)
        .send({
          name: 'Blocked Intern',
          email: 'blocked@example.com',
          domain: 'DevOps',
        });
      expect(postRes.status).toBe(403);
      expect(postRes.body.message).toBe('Forbidden: insufficient permissions');

      const listRes = await request(app)
        .get('/api/interns')
        .set('Authorization', `Bearer ${intern1Token}`);
      expect(listRes.status).toBe(403);
      expect(listRes.body.message).toBe('Forbidden: insufficient permissions');

      const patchRes = await request(app)
        .patch(`/api/interns/${intern1ProfileId}`)
        .set('Authorization', `Bearer ${intern1Token}`)
        .send({ status: 'completed' });
      expect(patchRes.status).toBe(403);

      const deleteRes = await request(app)
        .delete(`/api/interns/${intern1ProfileId}`)
        .set('Authorization', `Bearer ${intern1Token}`);
      expect(deleteRes.status).toBe(403);
    });

    it('allows reviewer to GET /api/interns and GET /api/interns/:id, but forbids POST, PATCH, and DELETE with 403', async () => {
      const listRes = await request(app)
        .get('/api/interns')
        .set('Authorization', `Bearer ${reviewerToken}`);
      expect(listRes.status).toBe(200);
      expect(listRes.body.total).toBe(2);

      const getOneRes = await request(app)
        .get(`/api/interns/${intern1ProfileId}`)
        .set('Authorization', `Bearer ${reviewerToken}`);
      expect(getOneRes.status).toBe(200);
      expect(getOneRes.body.intern.user.email).toBe('maya.intern@example.com');

      const postRes = await request(app)
        .post('/api/interns')
        .set('Authorization', `Bearer ${reviewerToken}`)
        .send({
          name: 'Reviewer Attempt',
          email: 'revattempt@example.com',
          domain: 'DevOps',
        });
      expect(postRes.status).toBe(403);

      const patchRes = await request(app)
        .patch(`/api/interns/${intern1ProfileId}`)
        .set('Authorization', `Bearer ${reviewerToken}`)
        .send({ domain: 'DevOps' });
      expect(patchRes.status).toBe(403);

      const deleteRes = await request(app)
        .delete(`/api/interns/${intern1ProfileId}`)
        .set('Authorization', `Bearer ${reviewerToken}`);
      expect(deleteRes.status).toBe(403);
    });
  });

  describe('Self-Access Isolation (Intern Role)', () => {
    it('allows an intern to read their own profile via GET /api/interns/me and GET /api/interns/:ownId', async () => {
      const meRes = await request(app)
        .get('/api/interns/me')
        .set('Authorization', `Bearer ${intern1Token}`);
      expect(meRes.status).toBe(200);
      expect(meRes.body.intern.id).toBe(intern1ProfileId);
      expect(meRes.body.intern.user.id).toBe(intern1UserId);
      expect(meRes.body.intern.domain).toBe('MERN / MEAN Stack');

      const ownRes = await request(app)
        .get(`/api/interns/${intern1ProfileId}`)
        .set('Authorization', `Bearer ${intern1Token}`);
      expect(ownRes.status).toBe(200);
      expect(ownRes.body.intern.user.email).toBe('maya.intern@example.com');
    });

    it('forbids an intern from viewing another intern via GET /api/interns/:otherInternId with 403', async () => {
      const otherRes = await request(app)
        .get(`/api/interns/${intern2ProfileId}`)
        .set('Authorization', `Bearer ${intern1Token}`);
      expect(otherRes.status).toBe(403);
      expect(otherRes.body.message).toBe('Forbidden: insufficient permissions');
    });

    it('returns 404 when an authenticated user has no intern profile on GET /api/interns/me', async () => {
      const adminMeRes = await request(app)
        .get('/api/interns/me')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(adminMeRes.status).toBe(404);
    });
  });

  describe('Admin CRUD Lifecycle & Search', () => {
    it('allows admin to create an intern with a new user (201), hashes password, and never exposes passwordHash', async () => {
      const payload = {
        name: 'Sofia Gomez',
        email: 'sofia.intern@example.com',
        password: 'StrongPassword123!',
        domain: 'UI/UX Design',
        cohort: 'Cohort 2026-Q2',
        status: 'active',
      };

      const res = await request(app)
        .post('/api/interns')
        .set('Authorization', `Bearer ${adminToken}`)
        .send(payload);

      expect(res.status).toBe(201);
      expect(res.body.intern).toBeDefined();
      expect(res.body.intern.domain).toBe(payload.domain);
      expect(res.body.intern.cohort).toBe(payload.cohort);
      expect(res.body.intern.status).toBe('active');
      expect(res.body.intern.user.name).toBe(payload.name);
      expect(res.body.intern.user.email).toBe(payload.email);
      expect(res.body.intern.user.role).toBe('intern');
      expect(res.body.intern.user.passwordHash).toBeUndefined();

      const storedUser = await User.findOne({ email: payload.email }).select('+passwordHash');
      expect(storedUser).not.toBeNull();
      expect(storedUser!.passwordHash).not.toBe(payload.password);
      expect(await bcrypt.compare(payload.password, storedUser!.passwordHash)).toBe(true);
    });

    it('allows admin to create an intern profile linked to an existing userId and rejects duplicates with 409', async () => {
      const hash = await bcrypt.hash('Password123!', 10);
      const standaloneUser = await User.create({
        name: 'Noah Chen',
        email: 'noah.intern@example.com',
        passwordHash: hash,
        role: 'intern',
      });

      const createRes = await request(app)
        .post('/api/interns')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          userId: standaloneUser._id.toString(),
          domain: 'DevOps',
          cohort: 'Cohort 2026-Q1',
        });
      expect(createRes.status).toBe(201);
      expect(createRes.body.intern.user.id).toBe(standaloneUser._id.toString());

      const dupUserRes = await request(app)
        .post('/api/interns')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          userId: standaloneUser._id.toString(),
          domain: 'DevOps',
        });
      expect(dupUserRes.status).toBe(409);

      const dupEmailRes = await request(app)
        .post('/api/interns')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'Duplicate Email',
          email: 'maya.intern@example.com',
          domain: 'DevOps',
        });
      expect(dupEmailRes.status).toBe(409);
    });

    it('lists and searches interns by name, email, domain, and status', async () => {
      const allRes = await request(app)
        .get('/api/interns')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(allRes.status).toBe(200);
      expect(allRes.body.total).toBe(2);
      expect(allRes.body.interns).toHaveLength(2);

      const byNameRes = await request(app)
        .get('/api/interns?search=Maya')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(byNameRes.status).toBe(200);
      expect(byNameRes.body.total).toBe(1);
      expect(byNameRes.body.interns[0].user.email).toBe('maya.intern@example.com');

      const byDomainRes = await request(app)
        .get('/api/interns?search=AI')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(byDomainRes.status).toBe(200);
      expect(byDomainRes.body.total).toBe(1);
      expect(byDomainRes.body.interns[0].user.name).toBe('Liam Patel');

      const byStatusFilterRes = await request(app)
        .get('/api/interns?status=completed')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(byStatusFilterRes.status).toBe(200);
      expect(byStatusFilterRes.body.total).toBe(1);
      expect(byStatusFilterRes.body.interns[0].id).toBe(intern2ProfileId);
    });

    it('allows admin to update an intern (PATCH) and returns updated record', async () => {
      const patchRes = await request(app)
        .patch(`/api/interns/${intern1ProfileId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          domain: 'Full-Stack TypeScript',
          cohort: 'Cohort 2026-Q2',
          status: 'completed',
          name: 'Maya Lin-Updated',
        });

      expect(patchRes.status).toBe(200);
      expect(patchRes.body.intern.domain).toBe('Full-Stack TypeScript');
      expect(patchRes.body.intern.cohort).toBe('Cohort 2026-Q2');
      expect(patchRes.body.intern.status).toBe('completed');
      expect(patchRes.body.intern.user.name).toBe('Maya Lin-Updated');
    });

    it('allows admin to delete an intern (DELETE) and returns 404 on subsequent GET', async () => {
      const deleteRes = await request(app)
        .delete(`/api/interns/${intern2ProfileId}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(deleteRes.status).toBe(200);
      expect(deleteRes.body.id).toBe(intern2ProfileId);

      const getAfterDeleteRes = await request(app)
        .get(`/api/interns/${intern2ProfileId}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(getAfterDeleteRes.status).toBe(404);

      // Verify clean up of intern-only user
      const deletedUser = await User.findById(intern2UserId);
      expect(deletedUser).toBeNull();
    });
  });

  describe('Validation & Not Found Handling', () => {
    it('returns 400 Bad Request for invalid payloads and malformed ObjectIds', async () => {
      const invalidPayloadRes = await request(app)
        .post('/api/interns')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: 'A',
          email: 'invalid-email',
          domain: '',
        });
      expect(invalidPayloadRes.status).toBe(400);

      const invalidIdGet = await request(app)
        .get('/api/interns/not-a-valid-object-id')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(invalidIdGet.status).toBe(400);

      const invalidIdPatch = await request(app)
        .patch('/api/interns/12345')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: 'active' });
      expect(invalidIdPatch.status).toBe(400);

      const invalidIdDelete = await request(app)
        .delete('/api/interns/invalid-id')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(invalidIdDelete.status).toBe(400);

      const emptyPatchRes = await request(app)
        .patch(`/api/interns/${intern1ProfileId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({});
      expect(emptyPatchRes.status).toBe(400);
    });

    it('returns 404 Not Found for valid non-existent ObjectIds', async () => {
      const nonExistentId = new mongoose.Types.ObjectId().toString();

      const getRes = await request(app)
        .get(`/api/interns/${nonExistentId}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(getRes.status).toBe(404);

      const patchRes = await request(app)
        .patch(`/api/interns/${nonExistentId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: 'inactive' });
      expect(patchRes.status).toBe(404);

      const deleteRes = await request(app)
        .delete(`/api/interns/${nonExistentId}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(deleteRes.status).toBe(404);
    });
  });
});
