<div align="center">

# Taskly

**Smart Task Management Platform**

A full-stack project management app built with Next.js 16, TypeScript, Prisma and
Socket.io. Taskly ships a Kanban board, list, calendar and Gantt views over one
Prisma model, with workspaces, sprints, rich text comments, attachments and
English/Arabic UI.

[![Next.js](https://img.shields.io/badge/Next.js-16-black?logo=next.js)](https://nextjs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-blue?logo=typescript)](https://typescriptlang.org)
[![Prisma](https://img.shields.io/badge/Prisma-5-2D3748?logo=prisma)](https://prisma.io)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss)](https://tailwindcss.com)
[![Socket.io](https://img.shields.io/badge/Socket.io-4-010101?logo=socket.io)](https://socket.io)
[![License](https://img.shields.io/badge/License-MIT-green)](LICENSE)

</div>

## Screenshots

![](/screenshot/auth.png) | ![](/screenshot/dashboard-overview.png) | ![](/screenshot/project-tasks.png)
:---: | :---: | :---:
**Auth / Login** | **Dashboard** | **Project Tasks**

![](/screenshot/calendar.png) | ![](/screenshot/dashboard-light.png)
:---: | :---:
**Calendar** | **Dashboard (Light Mode)**

---

## Features

- **Kanban board** — drag a task between TODO, IN_PROGRESS, IN_REVIEW and DONE.
- **List / calendar / Gantt** — four views of the same tasks, with dependencies.
- **Sprint planning** — create sprints and track their progress.
- **Live sync** — Socket.io broadcasts task, comment, member and attachment changes;
  open dashboards refresh without polling.
- **Workspaces & roles** — owner/admin/member/viewer permissions checked on the server.
- **Rich text** — Tiptap editor with task lists, links and code blocks.
- **Attachments** — 10 MB uploads, scoped to projects the user can access.
- **Themes & i18n** — dark/light theme, English and Arabic.
- **Reports** — CSV/PDF export of tasks.

---

## Architecture

```
taskly/
├── prisma/                  # PostgreSQL schema, migrations, seed
├── src/
│   ├── app/                 # login, register, (dashboard), API route handlers
│   ├── features/            # task/project/workspace/sprint/export services
│   ├── shared/              # Prisma client, UI, hooks, validation, API client
│   └── __tests__/           # Vitest unit tests
├── e2e/                     # Playwright end-to-end tests
├── server.ts                # Custom Next.js + Socket.io server
├── Dockerfile
├── docker-compose.yml
└── vercel.json              # (removed — see Deployment)
```

- **Frontend:** Next.js 16 App Router, React 19, TypeScript, Tailwind CSS 4
- **Backend:** Next.js route handlers, Prisma 5 ORM
- **Real-time:** Socket.io 4 on a long-running Node server
- **Database:** PostgreSQL only (the schema and migrations are Postgres-specific)

---

## Prerequisites

- Node.js 20+
- npm
- A PostgreSQL database (the included `docker-compose.yml` starts one)

---

## Configuration

Copy `.env.example` to `.env` and set:

| Variable | Required | Description |
|---|---|---|
| `DATABASE_URL` | Yes | PostgreSQL connection string |
| `NEXTAUTH_SECRET` | Yes | Secret used to sign session JWTs (also verifies Socket.io handshakes) |
| `NEXTAUTH_URL` | Yes | App URL, e.g. `http://localhost:3000` |

---

## Local development

```bash
npm install
cp .env.example .env          # then edit DATABASE_URL / NEXTAUTH_SECRET
docker compose up -d postgres  # or point DATABASE_URL at your own Postgres
npm run db:migrate
npm run db:seed
npm run dev                    # http://localhost:3000
```

`npm run dev` and `npm start` both run `server.ts`, so Socket.io is active in
both modes. `npm start` is **not** plain `next start`.

### Demo account

- **Email:** `demo@example.com`
- **Password:** `Demo123!`

This is a seeded demo account, not a real address. It is created automatically
on the live deployment (`prisma/seed.mjs` is idempotent and runs on each start).

---

## Building for production

```bash
npm run build     # prisma generate && next build
npm run db:migrate
npm start         # custom server with Socket.io
```

Migrations are a separate deploy step: the build must not require a live database.

---

## Real-time design

- `server.ts` runs Next.js and Socket.io on the same HTTP server.
- On connect, the session is read from the NextAuth cookie (`getToken`) — a
  `userId` sent by the browser is never trusted.
- `join:project` is accepted only when the signed-in user owns or is a member of
  that project. There is no client-controlled `join:user`.
- Events: `task:created`, `task:updated`, `task:deleted`, `comment:added`,
  `member:changed`, `attachment:created`, `notification`.
- The dashboard subscribes to those events, invalidates the API cache and
  refreshes. Notifications are socket-driven; there is no polling interval.

For more than one server instance, add a Socket.io Redis adapter so rooms fan
out across processes; the in-memory rate limiter in `middleware.ts` should be
externalised for the same reason.

---

## API reference

| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/auth/register` | Register a new user |
| GET / POST | `/api/tasks` | List / create tasks |
| GET / PATCH / DELETE | `/api/tasks/[id]` | Read / update / delete a task |
| GET | `/api/tasks/my` | Current user's assigned tasks |
| GET / POST | `/api/projects` | List / create projects |
| GET / PATCH / DELETE | `/api/projects/[id]` | Read / update / delete a project |
| GET / POST | `/api/projects/[id]/members` | List / add members |
| GET / POST | `/api/projects/[id]/sprints` | List / create sprints |
| GET / POST | `/api/workspaces` | List / create workspaces |
| GET / POST | `/api/attachments` | List a project's/task's files / upload a file |
| DELETE | `/api/attachments/[id]` | Delete an uploaded file |
| GET / PATCH | `/api/notifications` | List / mark notifications read |
| PATCH | `/api/settings/profile` | Update profile |

`GET /api/attachments` requires a `projectId` or `taskId` scope and checks
membership before returning anything. Uploads derive their stored extension from
a server-side MIME allowlist and are served as downloads with `nosniff`.

---

## Testing

```bash
npm run test:run      # Vitest unit tests (schemas, errors, cache, task create/move)
npm run test:e2e      # Playwright E2E (auth, create/move a task, attachment scoping)
npm run test:coverage # Coverage report
npm run test:watch    # Watch mode
```

The E2E suite drives the seeded `demo@example.com` account and asserts real
outcomes (URL changes, created/updated resources, HTTP status codes).

---

## Deployment

### Render (live, recommended)

This repo includes a `render.yaml` Blueprint (Docker web service + managed
Postgres). It is live at **https://taskly-p5h4.onrender.com**.

`render.yaml` already pins `NEXTAUTH_URL` / `NEXT_PUBLIC_SITE_URL` to that URL.
On each start the container runs `prisma migrate deploy`, the idempotent demo
seed, then `server.ts` (Socket.io included). Service health: `/api/health`.

To redeploy after changes, push to `master` and press **Manual Deploy → Deploy
latest commit** in Render (or use **Manual sync** in the Blueprint to apply
`render.yaml` changes).

> Note: on Render's free tier the service sleeps when idle and local uploads in
> `public/uploads` do not persist across deploys/restarts. For durable uploads,
> use a persistent disk or object storage.

### Docker

```bash
docker compose up -d
```

Compose starts Postgres and runs `prisma migrate deploy` before `tsx server.ts`.

### Any long-running Node host

Any host that keeps a Node process alive works (VPS/container). Run migrations,
set `HOSTNAME=0.0.0.0`, then `npm start`.

**Not Vercel serverless:** this app needs a persistent process for Socket.io and
writable local storage for uploads. `vercel.json` was removed intentionally.

---

## License

MIT — see [LICENSE](LICENSE).
