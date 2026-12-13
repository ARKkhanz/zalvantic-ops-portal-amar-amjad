# Zalvantic Internship Operations Portal — Amar Amjad

Full-stack TypeScript operations portal built for managing internship cohorts, tasks, submissions, reviews, and certificates.

## Repository Layout
- `ops-portal/server` — Express, TypeScript, Mongoose, Zod, bcrypt, and JWT authentication API.
- `ops-portal/client` — React, Vite, and TypeScript single-page application.
- `ops-portal/docs` — Architecture design documentation (`design.md`) and OpenAPI 3.0 specification (`openapi.yaml`).
- `ops-portal/docker-compose.yml` — Local MongoDB 7 service definition.

---

## Local Setup Instructions

### Prerequisites
- Node.js 20+ and npm
- MongoDB 7+ (local installation or Docker via `ops-portal/docker-compose.yml`)

### 1. Start MongoDB (Optional via Docker)
```bash
cd ops-portal
docker compose up -d
```

### 2. Configure Environment Variables
Copy each `.env.example` to `.env` and populate values:

**Backend (`ops-portal/server/.env`)**
```env
PORT=5000
MONGODB_URI=mongodb://127.0.0.1:27017/zalvantic-ops-portal
JWT_ACCESS_SECRET=<strong-random-access-secret>
JWT_REFRESH_SECRET=<strong-random-refresh-secret>
JWT_ACCESS_EXPIRES_IN=15m
JWT_REFRESH_EXPIRES_IN=7d
CLIENT_ORIGIN=http://localhost:5173
```

**Frontend (`ops-portal/client/.env`)**
```env
VITE_API_URL=http://localhost:5000/api
```

### 3. Install & Run the Backend (`ops-portal/server`)
```bash
cd ops-portal/server
npm install
npm run dev
```
The API server starts on `http://localhost:5000` (health check: `GET /api/health`).

To build TypeScript for production:
```bash
npm run build
```

### 4. Install & Run the Frontend (`ops-portal/client`)
```bash
cd ops-portal/client
npm install
npm run dev
```
The Vite dev server starts on `http://localhost:5173`.

To verify the production TypeScript & Vite build:
```bash
npm run build
```

### 5. Seed Synthetic Demo Users (Optional)
Create 1 admin, 1 reviewer, and 3 synthetic `@example.com` interns for local manual testing:
```bash
cd ops-portal/server
npm run seed
```
Demo credentials (all use password `Password123!`):
- Admin: `admin@example.com`
- Reviewer: `reviewer@example.com`
- Interns: `maya.intern@example.com`, `liam.intern@example.com`, `sofia.intern@example.com`

### 6. Run Automated Tests
Integration tests use Jest, Supertest, and `mongodb-memory-server`, so no external MongoDB process is required:
```bash
cd ops-portal/server
npm test
```

---

## Week 1 Learning Log
- **Express App vs Server Separation**: Exporting the configured Express instance from `src/app.ts` separately from `src/server.ts` allows Supertest integration tests to mount the full HTTP pipeline against an in-memory MongoDB instance without binding a network port.
- **Defense-in-Depth on Passwords**: Marking `passwordHash` with `select: false` on the Mongoose schema and stripping `passwordHash` and `__v` in `toJSON` prevents accidental credential leakage even if a user document is serialized directly.
- **Dual-Secret JWT & Silent Refresh**: Signing short-lived access tokens (`15m`) and longer-lived refresh tokens (`7d`) with distinct secrets limits exposure if an access token is compromised, while allowing the React `AuthProvider` to transparently refresh expired access tokens on `401` responses before redirecting to `/login`.

## Week 3 Learning Log
- **Row-Level Partial CSV Import**: Parsing CSV rows with `csv-parse/sync` and validating each row independently with Zod + in-memory `Set` duplicate tracking ensures 55 valid rows still import cleanly when 5 rows fail, returning exact 1-based row numbers and error reasons.
- **Backward-Compatible Schema Evolution**: Adding `cohortId` (`ObjectId` ref to `Cohort`) alongside the existing `cohort` string field on `Intern` allowed Week 3 relational cohort linking and domain validation without breaking Week 2 integration tests.

### CSV Import Format (`POST /api/interns/import`)
```csv
name,email,domain,cohort,status
Alex Rivera,alex.rivera@example.com,MERN / MEAN Stack,Cohort 2026-Q1,active
```

## Week 6 Learning Log
- **Cryptographic Verification Codes**: Using `crypto.randomBytes(24).toString('hex')` produces unguessable 48-character verification codes, preventing enumeration of issued certificates.
- **Event-Driven Certificate Issuance**: Hooking `checkAndIssueCertificate(internId)` into review approval (`outcome === 'approved'`) ensures certificates are issued idempotently the moment an intern's 8th weekly task is approved, without manual admin intervention.

### Public Certificate Verification
- Frontend route: `http://localhost:5173/verify/:code` (no login required)
- API endpoint: `GET /api/certificates/verify/:code`
- **Atomic Status Transitions**: Updating `Submission.status` to `'approved'` or `'changes_requested'` alongside persisting the `Review` rubric ensures the pending review queue (`/api/reviews/queue`) and intern timeline (`/api/interns/me/timeline`) stay in sync.
- **Domain-Scoped Reviewer RBAC**: Enforcing `User.domains[]` on both queue queries and review mutations guarantees reviewers only grade submissions within their assigned domains while admins retain global visibility.
- **Server-Side Release & Deadline Gates**: Enforcing `now < task.releaseAt` (`403 Forbidden`) and `now > task.dueAt` (`allow_late` -> `isLate: true`, `block_late` -> `403 Forbidden`) on the Express API prevents client-side clock manipulation or premature submissions to future weeks.
- **Scoped Visibility**: Automatically scoping `GET /api/tasks` to the authenticated intern's `cohort` and `domain` (and filtering out unreleased tasks) ensures interns only see relevant, active assignments.
- **Server-Side RBAC as Source of Truth**: Hiding UI buttons and redirecting routes in React improves UX, but real security requires `requireRole(...allowedRoles)` on the Express router plus ownership checks (`intern.user._id === req.user.userId`) on `GET /api/interns/:id`.
- **Express Route Ordering (`/me` before `/:id`)**: Registering `/api/interns/me` ahead of `/api/interns/:id` ensures Express does not try to validate `"me"` as a 24-character MongoDB ObjectId.
- **Cross-Collection Search**: Supporting `?search=<term>` across populated user fields (`name`, `email`) and `Intern` fields (`domain`, `cohort`, `status`) via escaped regex matching keeps filtering fast and predictable without adding full-text index complexity prematurely.

---

## Week 7 — Automation, Email Notifications & Security Hardening

- **Automated Task Scheduler (`node-cron`)**: Idempotent background job (`processScheduledTasks`) auto-releases weekly tasks on schedule, notifies active interns, and auto-closes expired `block_late` tasks.
- **Email Notifications (`nodemailer`)**: Sends transactional emails for weekly task releases, completed reviews, and issued certificates (supports SMTP, Ethereal test accounts, and deterministic JSON outbox in tests).
- **Security Hardening**: Configured strict `helmet` security headers, `express-rate-limit` on authentication and API endpoints, recursive NoSQL operator injection sanitization, and an OWASP Top 10 audit ([`ops-portal/docs/security-checklist.md`](ops-portal/docs/security-checklist.md)).
- **Audit Logging**: Admin-only `GET /api/audit-logs` endpoint and `/audit-logs` UI page tracking authentication, intern management, task lifecycles, reviews, and certificate issuances.

### Week 7 Learning Log
- Designed an idempotent `processScheduledTasks(referenceDate)` service decoupled from `node-cron` so an entire 8-week cohort lifecycle can be simulated deterministically in Jest integration tests without sleeping or mocking system timers.
- Layered defense-in-depth protections (`helmet`, rate limiting, input key sanitization, and metadata redaction in audit logs) verified against OWASP Top 10 controls.

---

## Week 8 - Final Capstone Release (v1.0.0), Docker & CI/CD

- Full-Stack Dockerization: Multi-stage Dockerfiles for server and client (Nginx SPA + /api proxy) wired with MongoDB 7 in ops-portal/docker-compose.yml.
- Automated CI/CD: Added .github/workflows/ci.yml to run TypeScript builds, all 8 Jest integration suites, and Vite production builds automatically.
- Deployment Runbook: Documented container and cloud deployment steps in ops-portal/docs/deployment.md.
- Capstone E2E Suite: Added ops-portal/server/tests/capstone-e2e.test.ts covering the complete 8-week lifecycle from CSV onboarding to public certificate verification and audit logging.

---

## Pull Requests & Weekly Milestones (Weeks 1–8)

| Week | Branch | Pull Request | Status |
| :--- | :--- | :--- | :--- |
| **Week 1** | week-1-skeleton-and-auth | [Week 1: Set up the project and log in](https://github.com/amar-amjad/zalvantic-ops-portal-amar-amjad/pull/1) | Merged |
| **Week 2** | week-2-interns-crud-and-roles | [Week 2: Add roles and the first real data](https://github.com/amar-amjad/zalvantic-ops-portal-amar-amjad/pull/2) | Merged |
| **Week 3** | week-3-cohorts-and-import | [Week 3: Organise people into cohorts and domains](https://github.com/amar-amjad/zalvantic-ops-portal-amar-amjad/pull/3) | Merged |
| **Week 4** | week-4-tasks-and-submissions | [Week 4: Weekly tasks and submissions](https://github.com/amar-amjad/zalvantic-ops-portal-amar-amjad/pull/4) | Merged |
| **Week 5** | week-5-reviews-and-feedback | [Week 5: Close the loop with reviews](https://github.com/amar-amjad/zalvantic-ops-portal-amar-amjad/pull/5) | Merged |
| **Week 6** | week-6-certificates-and-verification | [Week 6: Prove a certificate is real](https://github.com/amar-amjad/zalvantic-ops-portal-amar-amjad/pull/6) | Merged |
| **Week 7** | week-7-automation-notifications-security | [Week 7: Automate and harden](https://github.com/amar-amjad/zalvantic-ops-portal-amar-amjad/pull/7) | Merged |
| **Week 8** | week-8-tests-deploy-docs | [Week 8: Make it shippable](https://github.com/amar-amjad/zalvantic-ops-portal-amar-amjad/pull/8) | Merged (1.0.0) |

## Consolidated Learning Log & Reflection
- **What I tried & worked:** Enforcing RBAC at the Express middleware layer (uthMiddleware + equireRole), validating CSV uploads row-by-row with csv-parse and zod, automating weekly task release/closure via 
ode-cron, generating verifiable PDF/QR certificates (pdfkit + qrcode), and testing every layer with Jest, Supertest, and Playwright.
- **What failed & how I fixed it:** Resolved CORS/rate-limit thresholds during simulated multi-week test runs, aligned certificate code verification formats, and standardized multi-stage Docker Nginx reverse-proxy routing (/api -> server:5000).
- **Credits:** Built by **Amar Amjad** as part of the **Zalvantic Internship Programme** (MERN / MEAN Stack).
