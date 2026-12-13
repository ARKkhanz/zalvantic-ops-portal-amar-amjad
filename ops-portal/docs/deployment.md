# Production Deployment & Operations Guide - Zalvantic Internship Operations Portal

## 1. Full-Stack Container Deployment (Docker Compose)

Multi-stage Dockerfiles for Express/TypeScript API (ops-portal/server/Dockerfile) and Vite/React SPA served via Nginx (ops-portal/client/Dockerfile), orchestrated with MongoDB 7 in ops-portal/docker-compose.yml.

Run from ops-portal/:
  docker compose up --build -d
  docker compose exec server node dist/scripts/seed.js

- Frontend SPA + Reverse Proxy: http://localhost:8080
- Backend REST API & Health Probe: http://localhost:5000/api/health

## 2. Required Production Environment Variables

| Variable | Service | Description |
|---|---|---|
| NODE_ENV | server | Set to production |
| PORT | server | API port (5000 default) |
| MONGODB_URI | server | MongoDB 7+ connection URI |
| JWT_ACCESS_SECRET | server | 32+ byte secret for access tokens |
| JWT_REFRESH_SECRET | server | 32+ byte secret for refresh tokens |
| CLIENT_ORIGIN | server | Allowed CORS origin |
| SMTP_HOST / SMTP_PORT / SMTP_USER / SMTP_PASS | server | SMTP credentials |
| SMTP_FROM | server | Verified sender address |
| VITE_API_BASE_URL | client | API base path (/api) |

## 3. Post-Deployment Smoke-Test Checklist
1. GET /api/health returns 200 OK with database connected.
2. Admin logs in, creates a cohort, and imports interns via CSV.
3. Intern submits a weekly task and views /timeline.
4. Reviewer approves all 8 weekly deliverables.
5. Intern downloads PDF certificate and verifies QR code link at /verify/:code.
6. Admin inspects /audit-logs to confirm audit events and security headers.
