import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '../src/app';
import { User } from '../src/models/User';

describe('Auth API Integration Tests (Week 1)', () => {
  let mongoServer: MongoMemoryServer;

  const accessSecret = 'test-access-secret-key-for-jest-suite';
  const refreshSecret = 'test-refresh-secret-key-for-jest-suite';

  const validUser = {
    name: 'Amar Amjad',
    email: 'amar@zalvantic.dev',
    password: 'StrongPassword123!',
  };

  beforeAll(async () => {
    process.env.JWT_ACCESS_SECRET = accessSecret;
    process.env.JWT_REFRESH_SECRET = refreshSecret;
    process.env.JWT_ACCESS_EXPIRES_IN = '15m';
    process.env.JWT_REFRESH_EXPIRES_IN = '7d';

    mongoServer = await MongoMemoryServer.create();
    const uri = mongoServer.getUri();
    await mongoose.connect(uri);
  });

  afterEach(async () => {
    await User.deleteMany({});
  });

  afterAll(async () => {
    await mongoose.disconnect();
    await mongoServer.stop();
  });

  describe('GET /api/health', () => {
    it('returns 200 OK with service status', async () => {
      const res = await request(app).get('/api/health');
      expect(res.status).toBe(200);
      expect(res.body.status).toBe('ok');
      expect(res.body.timestamp).toBeDefined();
    });
  });

  describe('POST /api/auth/register', () => {
    it('creates a user (201), stores a bcrypt hash in MongoDB, and never exposes passwordHash', async () => {
      const res = await request(app).post('/api/auth/register').send(validUser);

      expect(res.status).toBe(201);
      expect(res.body.user).toBeDefined();
      expect(res.body.user.id).toBeDefined();
      expect(res.body.user.name).toBe(validUser.name);
      expect(res.body.user.email).toBe(validUser.email);
      expect(res.body.user.role).toBe('intern');
      expect(res.body.user.passwordHash).toBeUndefined();
      expect(res.body.user.password).toBeUndefined();
      expect(typeof res.body.accessToken).toBe('string');
      expect(typeof res.body.refreshToken).toBe('string');

      const storedUser = await User.findOne({ email: validUser.email }).select('+passwordHash');
      expect(storedUser).not.toBeNull();
      expect(storedUser!.passwordHash).toBeDefined();
      expect(storedUser!.passwordHash).not.toBe(validUser.password);
      expect(storedUser!.passwordHash.startsWith('$2')).toBe(true);
      const matches = await bcrypt.compare(validUser.password, storedUser!.passwordHash);
      expect(matches).toBe(true);
    });

    it('rejects duplicate email with 409 Conflict', async () => {
      await request(app).post('/api/auth/register').send(validUser);
      const duplicateRes = await request(app).post('/api/auth/register').send(validUser);

      expect(duplicateRes.status).toBe(409);
      expect(duplicateRes.body.message).toBeDefined();
    });

    it('rejects invalid registration payload with 400 Bad Request', async () => {
      const invalidRes = await request(app).post('/api/auth/register').send({
        name: 'A',
        email: 'not-an-email',
        password: 'short',
      });

      expect(invalidRes.status).toBe(400);
      expect(invalidRes.body.message).toBe('Validation failed');
      expect(invalidRes.body.details).toBeDefined();
      expect(invalidRes.body.details.name).toBeDefined();
      expect(invalidRes.body.details.email).toBeDefined();
      expect(invalidRes.body.details.password).toBeDefined();
    });
  });

  describe('POST /api/auth/login', () => {
    beforeEach(async () => {
      await request(app).post('/api/auth/register').send(validUser);
    });

    it('returns 200 with valid accessToken, refreshToken, and user info for valid credentials', async () => {
      const res = await request(app).post('/api/auth/login').send({
        email: validUser.email,
        password: validUser.password,
      });

      expect(res.status).toBe(200);
      expect(res.body.user).toMatchObject({
        name: validUser.name,
        email: validUser.email,
        role: 'intern',
      });
      expect(res.body.user.passwordHash).toBeUndefined();
      expect(typeof res.body.accessToken).toBe('string');
      expect(typeof res.body.refreshToken).toBe('string');

      const decodedAccess = jwt.verify(res.body.accessToken, accessSecret) as jwt.JwtPayload;
      expect(decodedAccess.userId).toBe(res.body.user.id);
      expect(decodedAccess.email).toBe(validUser.email);
      expect(decodedAccess.role).toBe('intern');
    });

    it('returns 401 for wrong password', async () => {
      const res = await request(app).post('/api/auth/login').send({
        email: validUser.email,
        password: 'WrongPassword999!',
      });

      expect(res.status).toBe(401);
      expect(res.body.message).toBe('Invalid email or password');
    });

    it('returns 401 for unknown email', async () => {
      const res = await request(app).post('/api/auth/login').send({
        email: 'nobody@zalvantic.dev',
        password: validUser.password,
      });

      expect(res.status).toBe(401);
      expect(res.body.message).toBe('Invalid email or password');
    });
  });

  describe('GET /api/auth/me', () => {
    let accessToken: string;
    let userId: string;

    beforeEach(async () => {
      const regRes = await request(app).post('/api/auth/register').send(validUser);
      accessToken = regRes.body.accessToken;
      userId = regRes.body.user.id;
    });

    it('returns 200 with the current user when given a valid Bearer access token', async () => {
      const res = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${accessToken}`);

      expect(res.status).toBe(200);
      expect(res.body.user).toMatchObject({
        id: userId,
        name: validUser.name,
        email: validUser.email,
        role: 'intern',
      });
      expect(res.body.user.createdAt).toBeDefined();
      expect(res.body.user.passwordHash).toBeUndefined();
    });

    it('returns 401 when Authorization header is missing', async () => {
      const res = await request(app).get('/api/auth/me');
      expect(res.status).toBe(401);
    });

    it('returns 401 when Authorization header is not Bearer format', async () => {
      const res = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Basic ${accessToken}`);
      expect(res.status).toBe(401);
    });

    it('returns 401 when token is malformed', async () => {
      const res = await request(app)
        .get('/api/auth/me')
        .set('Authorization', 'Bearer not.a.valid.jwt.token');
      expect(res.status).toBe(401);
    });

    it('returns 401 when token is signed with a wrong secret', async () => {
      const badToken = jwt.sign(
        { userId, email: validUser.email, role: 'intern' },
        'completely-wrong-secret',
        { expiresIn: '15m' }
      );

      const res = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${badToken}`);
      expect(res.status).toBe(401);
    });

    it('returns 401 when token is expired', async () => {
      const expiredToken = jwt.sign(
        { userId, email: validUser.email, role: 'intern' },
        accessSecret,
        { expiresIn: '-1s' }
      );

      const res = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${expiredToken}`);
      expect(res.status).toBe(401);
    });
  });

  describe('POST /api/auth/refresh', () => {
    let refreshToken: string;

    beforeEach(async () => {
      const regRes = await request(app).post('/api/auth/register').send(validUser);
      refreshToken = regRes.body.refreshToken;
    });

    it('returns 200 with a new working accessToken when given a valid refreshToken', async () => {
      const refreshRes = await request(app)
        .post('/api/auth/refresh')
        .send({ refreshToken });

      expect(refreshRes.status).toBe(200);
      expect(typeof refreshRes.body.accessToken).toBe('string');

      const meRes = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${refreshRes.body.accessToken}`);

      expect(meRes.status).toBe(200);
      expect(meRes.body.user.email).toBe(validUser.email);
    });

    it('returns 401 when refreshToken is missing or invalid', async () => {
      const missingRes = await request(app).post('/api/auth/refresh').send({});
      expect(missingRes.status).toBe(401);

      const invalidRes = await request(app)
        .post('/api/auth/refresh')
        .send({ refreshToken: 'invalid.refresh.token' });
      expect(invalidRes.status).toBe(401);

      const wrongSecretRefresh = jwt.sign({ userId: '123' }, 'wrong-refresh-secret', {
        expiresIn: '7d',
      });
      const wrongSecretRes = await request(app)
        .post('/api/auth/refresh')
        .send({ refreshToken: wrongSecretRefresh });
      expect(wrongSecretRes.status).toBe(401);
    });
  });
});
