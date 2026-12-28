# Zalvantic Internship Operations Portal — Week 1 Design Document

## 1. Overview & Architecture
Week 1 establishes the foundational monorepo structure (`ops-portal`), Express + TypeScript backend API (`server`), React + Vite + TypeScript frontend (`client`), MongoDB persistence (`User` model), and stateless JWT access/refresh authentication.

```
[ React + Vite Client (localhost:5173) ]
        |  HTTPS / JSON (CORS: CLIENT_ORIGIN)
        |  Authorization: Bearer <accessToken>
        v
[ Express API Server (localhost:5000) ]
        |  Helmet, CORS, Zod validation, JWT middleware
        v
[ MongoDB (127.0.0.1:27017/zalvantic-ops-portal) ]
```

### Separation of Express Concerns
- `src/app.ts` initializes `helmet()`, `cors()`, `express.json()`, routes (`/api/health`, `/api/auth`), 404 handling, and centralized error middleware, exporting `app` without calling `.listen()`. This allows Supertest + `mongodb-memory-server` integration tests to import `app` directly.
- `src/server.ts` loads `.env` via `dotenv`, validates required environment variables (`MONGODB_URI`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`), connects to MongoDB via Mongoose, and starts listening on `PORT`.

## 2. Directory Layout
```
ops-portal/
├── .env.example
├── docker-compose.yml
├── docs/
│   ├── design.md
│   └── openapi.yaml
├── server/
│   ├── .env.example
│   ├── jest.config.ts
│   ├── package.json
│   ├── tsconfig.json
│   ├── src/
│   │   ├── app.ts
│   │   ├── server.ts
│   │   ├── controllers/auth.controller.ts
│   │   ├── jobs/.gitkeep
│   │   ├── middleware/
│   │   │   ├── auth.middleware.ts
│   │   │   └── error.middleware.ts
│   │   ├── models/User.ts
│   │   ├── routes/auth.routes.ts
│   │   └── services/auth.service.ts
│   └── tests/auth.test.ts
└── client/
    ├── .env.example
    ├── index.html
    ├── package.json
    ├── tsconfig.json
    └── src/
        ├── App.tsx
        ├── main.tsx
        ├── routes.tsx
        ├── api/auth.api.ts
        ├── components/ProtectedRoute.tsx
        ├── hooks/useAuth.tsx
        └── pages/
            ├── DashboardPage.tsx
            ├── LoginPage.tsx
            └── RegisterPage.tsx
```

## 3. Data Model: `User` Schema
Defined in `ops-portal/server/src/models/User.ts`:
- `name`: `String`, required, trimmed, minimum 2 characters.
- `email`: `String`, required, unique index, lowercase, trimmed.
- `passwordHash`: `String`, required, `select: false` (never returned by default queries).
- `role`: `String`, enum `['admin', 'reviewer', 'intern']`, default `'intern'` (prepares for Week 2 RBAC without implementing Week 2 endpoints yet).
- `timestamps`: `true` (`createdAt`, `updatedAt`).
- `toJSON` transform: strips `passwordHash` and `__v` from serialized documents.

## 4. Authentication & JWT Access/Refresh Flow
1. **Password Storage**: Passwords are hashed using `bcrypt` with 10 salt rounds during registration (`POST /api/auth/register`) and verified via `bcrypt.compare` during login (`POST /api/auth/login`).
2. **Dual-Secret JWT Issuance**:
   - **Access Token** (`JWT_ACCESS_EXPIRES_IN=15m`): Signed with `JWT_ACCESS_SECRET`. Payload: `{ userId, email, role }`.
   - **Refresh Token** (`JWT_REFRESH_EXPIRES_IN=7d`): Signed with `JWT_REFRESH_SECRET`. Payload: `{ userId }`.
3. **Protected Route Guard (`authMiddleware`)**:
   - Extracts `Authorization: Bearer <token>` header.
   - Verifies signature and expiry using `JWT_ACCESS_SECRET`.
   - Attaches `{ userId, email, role }` to `req.user` or responds with `401 Unauthorized` on missing, non-Bearer, malformed, wrong-secret, or expired tokens.
4. **Silent Refresh Flow (Frontend & Backend)**:
   - On `GET /api/auth/me`, if the client receives `401 Unauthorized` (e.g., expired access token), `useAuth` sends `POST /api/auth/refresh` with the stored `refreshToken`.
   - The server verifies `refreshToken` against `JWT_REFRESH_SECRET`, confirms the user still exists in MongoDB, and issues a fresh `accessToken`.
   - The client persists the new `accessToken`, retries `GET /api/auth/me`, or clears local session tokens and redirects to `/login` if refresh fails.

---

## 5. Week 2: Role-Based Access Control (RBAC) Matrix
Server-side authorization is enforced via `requireRole(...allowedRoles)` (`ops-portal/server/src/middleware/role.middleware.ts`), mounted after `authMiddleware`, plus ownership checks for intern self-service routes:

| Endpoint | `admin` | `reviewer` | `intern` |
| --- | --- | --- | --- |
| `POST /api/interns` | `201 Created` | `403 Forbidden` | `403 Forbidden` |
| `GET /api/interns` | `200 OK` (search/filter) | `200 OK` (search/filter) | `403 Forbidden` |
| `GET /api/interns/me` | `404` (if no intern profile) | `404` (if no intern profile) | `200 OK` (own profile) |
| `GET /api/interns/:id` | `200 OK` | `200 OK` | `200 OK` (own) / `403 Forbidden` (others) |
| `PATCH /api/interns/:id` | `200 OK` | `403 Forbidden` | `403 Forbidden` |
| `DELETE /api/interns/:id` | `200 OK` | `403 Forbidden` | `403 Forbidden` |

## 6. Data Model: `Intern` Schema
Defined in `ops-portal/server/src/models/Intern.ts`:
- `user`: `ObjectId` (`ref: 'User'`), required, unique (1-to-1 link to a `User` record; populated with `name`, `email`, `role` in API responses).
- `cohort`: `String`, trimmed, default `'Unassigned'` (kept string-compatible in Week 2 so Week 3 can introduce dedicated `Cohort` references cleanly).
- `domain`: `String`, required, trimmed, minimum 2 characters (e.g. `'MERN / MEAN Stack'`, `'AI / ML'`, `'UI/UX Design'`, `'DevOps'`).
- `status`: `String`, enum `['active', 'inactive', 'completed', 'dropped']`, default `'active'`.
- `timestamps`: `true` (`createdAt`, `updatedAt`).
- `toJSON` transform: strips `__v`.

---

## 7. Week 3: Cohorts, Domains & CSV Bulk Import
1. **Cohort Data Model (`ops-portal/server/src/models/Cohort.ts`)**:
   - `name`: `String`, required, unique, trimmed (e.g., `'Cohort 2026-Q4'`).
   - `startDate`: `Date`, required.
   - `domains`: `[String]`, required, non-empty array of trimmed domain strings.
   - `status`: `String`, enum `['upcoming', 'active', 'completed']`, default `'active'`.
   - `Intern.cohortId` links optionally to `Cohort` (`ref: 'Cohort'`) while retaining `Intern.cohort` string compatibility.
2. **CSV Bulk Import (`POST /api/interns/import`)**:
   - Uses `multer` (`memoryStorage()`, 2 MB limit, `.csv` filter) and `csv-parse/sync`.
   - Validates every row independently (`name`, `email`, duplicate email in DB or earlier in CSV, existing `Cohort` by name/ID, `domain` allowed in that Cohort's `domains[]`, `status`).
   - Imports valid rows and returns `{ summary: { totalRows, importedCount, failedCount }, imported, errors }` with 1-based row numbers.
3. **Pagination & Multi-Filter Search (`GET /api/interns`)**:
   - Supports `?page=1&limit=10` (max `limit=100`), `?search=`, `?cohort=`, `?domain=`, and `?status=`.
   - Returns `{ interns, total, pagination: { total, page, limit, totalPages } }`.

---

## 8. Week 4: Weekly Tasks & Submissions
1. **Task Model (`ops-portal/server/src/models/Task.ts`)**:
   - Compound unique index `{ cohort: 1, domain: 1, weekNumber: 1 }`.
   - `releaseAt` gates intern visibility (`GET /api/tasks` excludes `releaseAt > now` for interns) and submission access (`POST /api/tasks/:taskId/submit` returns `403 Forbidden` before `releaseAt`).
   - `dueAt`, `latePolicy` (`'allow_late' | 'block_late'`), and `gracePeriodHours` govern deadline enforcement.
2. **Submission Model (`ops-portal/server/src/models/Submission.ts`)**:
   - Compound unique index `{ task: 1, intern: 1 }` supporting clean resubmission before approval.
   - Server computes `isLate = submittedAt > task.dueAt` and sets `status` (`'submitted'` or `'late'`), reserving `'approved'` and `'changes_requested'` for Week 5 reviews.

---

## 9. Week 5: Reviews, Rubric Grading & Intern Timeline
1. **Review Model (`ops-portal/server/src/models/Review.ts`)**:
   - `submission` (`ObjectId`, unique), `reviewer` (`ObjectId`), `scores` (`codeQuality`, `completeness`, `documentation`, `timeliness`, each `0–10`, plus server-computed `totalScore` `0–40`), `outcome` (`'approved' | 'changes_requested'`), `feedback` (min 10 chars), `reviewedAt`.
   - Submitting a review atomically updates `Submission.status` to `'approved'` or `'changes_requested'`.
2. **Reviewer Domain Scoping**:
   - `User.domains[]` optionally scopes `reviewer` users to specific domains (`403 Forbidden` if accessing another domain); `admin` users have unrestricted access.
3. **Intern Progress Timeline (`GET /api/interns/me/timeline`)**:
   - Aggregates all released tasks for the intern's cohort/domain with their submissions, rubric scores, reviewer feedback, and summary metrics (`averageScore`, `approvedCount`).

---

## 10. Week 6: Certificates, PDF/QR & Public Verification
1. **Certificate Model (`ops-portal/server/src/models/Certificate.ts`)**:
   - `intern` (`ObjectId`, unique), `code` (48-char hex from `crypto.randomBytes(24).toString('hex')`, unique, indexed), `holderName`, `domain`, `cohortName`, `issuedAt`.
2. **Automatic 8-Task Issuance (`checkAndIssueCertificate`)**:
   - Triggered automatically inside `submitReview()` whenever `outcome === 'approved'`.
   - Verifies distinct approved tasks for `weekNumber` 1–8 === 8 before issuing (idempotent if already issued).
3. **PDF & QR Generation (`ops-portal/server/src/services/pdf.service.ts`)**:
   - Uses `pdfkit` and `qrcode` to render a landscape A4 completion certificate embedding a QR code pointing to `/verify/:code`.
4. **Public Verification (`GET /api/certificates/verify/:code` & `/verify/:code`)**:
   - Unauthenticated endpoint returning `{ valid: true, certificate }` (`200`) or `{ valid: false, message: 'Certificate not found' }` (`404`).

---

## Week 7 — Automation, Notifications, Security Hardening & Audit Logs

### Scheduled Automation (`node-cron` + `scheduler.service.ts`)
- **`processScheduledTasks(referenceDate)`**: Runs every 5 minutes via `node-cron` (disabled in `NODE_ENV=test` or when `ENABLE_CRON=false`).
  - Automatically releases tasks where `releaseAt <= referenceDate` and `releasedNotifiedAt == null`, sets `isReleased = true`, records `TASK_AUTO_RELEASED`, and emails active interns in the matching cohort & domain.
  - Automatically closes tasks where `dueAt < referenceDate` and `latePolicy === 'block_late'`, sets `closedAt`, and records `TASK_DEADLINE_CLOSED`.

### Transactional Email Notifications (`nodemailer`)
- Supports SMTP (`SMTP_HOST` / `SMTP_USER` / `SMTP_PASS`), Ethereal preview mode (`SMTP_USE_ETHEREAL=true`), and an in-memory JSON outbox in test mode (`getSentEmails()`).
- Sends notifications on **Task Release**, **Review Completion**, and **Certificate Issuance**.

### Security Hardening & Audit Trail
- **Headers & Payloads**: Strict `helmet()` CSP, `X-Frame-Options: DENY`, `nosniff`, `1mb` JSON payload limit, and recursive NoSQL operator (`$` / `.`) sanitization middleware.
- **Rate Limiting**: `authRateLimiter` on `/api/auth/login` and `/api/auth/register` + `apiRateLimiter` on `/api`.
- **Audit Logs**: `AuditLog` collection + `GET /api/audit-logs` (Admin-only) + `/audit-logs` UI viewer.

---

## Week 8 - Final Release (v1.0.0), Containerization, CI/CD & Capstone Verification

- Multi-Stage Production Containers: ops-portal/server/Dockerfile, ops-portal/client/Dockerfile, ops-portal/client/nginx.conf, and ops-portal/docker-compose.yml.
- GitHub Actions CI/CD Pipeline: .github/workflows/ci.yml running server build, all 8 Jest suites, and client Vite build.
- Readiness Probe: /api/health reports live MongoDB connection status, version 1.0.0, and uptime.
- Capstone End-to-End Test Suite: ops-portal/server/tests/capstone-e2e.test.ts.
- Production Deployment Runbook: ops-portal/docs/deployment.md.
