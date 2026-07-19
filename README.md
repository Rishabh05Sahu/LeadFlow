# LeadFlow AI

The AI sales operating system for real estate consultancies.

> **Status: Phase 2 complete (bar tags and uploads).** Authentication, multi-tenancy, RBAC, team
> invitations and lead management are built and tested. Properties, AI, voice
> and the remaining modules are not yet implemented — see [Roadmap](#roadmap).

## Requirements

- Node.js 22+
- pnpm 10+
- A PostgreSQL database (this project targets [Neon](https://neon.tech))

## Getting started

```bash
pnpm install
cp .env.example .env      # then fill in DATABASE_URL, DIRECT_URL, AUTH_SECRET
pnpm db:deploy            # apply migrations
pnpm db:seed              # optional: two orgs, one with a user at every role
pnpm dev
```

`AUTH_SECRET` can be generated with `openssl rand -base64 32`.

### Neon connection strings

Two are required, and they are different:

| Variable       | Endpoint | Used by                                         |
| -------------- | -------- | ----------------------------------------------- |
| `DATABASE_URL` | Pooled   | The running application                         |
| `DIRECT_URL`   | Direct   | Prisma Migrate (DDL through a pooler is unsafe) |

The pooled host contains `-pooler`; the direct host does not.

## Commands

| Command           | Description                    |
| ----------------- | ------------------------------ |
| `pnpm dev`        | Development server             |
| `pnpm build`      | Production build               |
| `pnpm verify`     | Typecheck, lint and unit tests |
| `pnpm test`       | Unit tests (Vitest)            |
| `pnpm test:e2e`   | End-to-end tests (Playwright)  |
| `pnpm db:migrate` | Create and apply a migration   |
| `pnpm db:deploy`  | Apply pending migrations       |
| `pnpm db:seed`    | Seed development data          |
| `pnpm db:studio`  | Browse the database            |

Run `pnpm verify` before every commit.

## Architecture

Data flows in one direction, and each layer has one job:

```
UI component  →  server action  →  service  →  Prisma  →  PostgreSQL
```

- **Components** render. They never query the database and never hold business
  logic.
- **Server actions** (`*.actions.ts`) authorize, validate, and translate errors
  into a typed `ActionResult`. They resolve rather than throw, so a stack trace
  can never reach the browser.
- **Services** (`*.service.ts`) own business rules and are the only layer that
  touches Prisma.

### Multi-tenancy

Every tenant-owned table carries an `organizationId`, and every query is scoped
by it.

The scope comes from `requireOrgContext()` — resolved from the session on the
server — and **never** from request input. A caller cannot reach another
tenant's data by supplying a different id, because no code path reads an
organization id from the client.

`getAuthContext()` re-reads the user row on each request rather than trusting
the session token's claims, so a revoked role or a suspended account takes
effect immediately instead of whenever the token expires.

### Lead visibility

Leads carry a second scope on top of the tenant one. A role without
`lead:read_all` — a sales executive — sees only the leads assigned to them.

Every read path composes `leadScope()` rather than writing its own filter, so
there is one place to get the rule right and one place to audit it. Navigating
straight to another agent's lead URL returns not-found, because the restriction
lives in the query rather than in the rendering.

### Authorization

`src/lib/auth/permissions.ts` holds the role → permission matrix, and it is the
single source of truth. Call sites check _permissions_, never roles, so adding a
role is a matrix edit rather than a hunt through conditionals.

Authorization is enforced at three independent layers:

1. `src/proxy.ts` — decides who may load a route at all
2. Route/layout — `requirePermission()` before rendering
3. Server action — `requirePermission()` before acting

Hiding a nav item is a usability affordance, never a security control.

## Project structure

```
src/
  app/              routes (route groups: (auth), (app))
  components/       shared UI — ui/ is shadcn, layout/ is the app shell
  config/           env validation, navigation
  features/         one folder per domain: components, schemas, server
  lib/              framework-agnostic utilities (auth, errors, logging)
  providers/        React context providers
  server/           auth context, database client, cross-cutting services
  types/            ambient type declarations
```

Features are self-contained. Related code lives together rather than being
scattered across shared folders by file type.

## Testing

- **Unit** (Vitest) — services, schemas and the permission matrix
- **E2E** (Playwright) — critical user flows against a real database

The permission matrix is tested exhaustively: least-privilege expectations for
every role are asserted, so a careless widening of access fails CI.

The seed creates a _second_ organization. Isolation is asserted against it —
a single-tenant database cannot prove that scoping works.

## Roadmap

Phase 1 is partially complete. Remaining work, in order:

| Phase | Scope                                                        | Status         |
| ----- | ------------------------------------------------------------ | -------------- |
| 1     | Auth, organizations, users, RBAC, app shell, theme, settings | ✅ Done        |
| 1     | Team invitations and member management                       | ✅ Done        |
| 1     | Onboarding wizard, branding upload                           | ⬜ Deferred    |
| 2     | Leads: capture, pipeline, assignment, activity history       | ✅ Done        |
| 2     | Properties and projects: inventory, media, filtering         | ✅ Done        |
| 2     | Tags, custom fields, direct file upload                      | ⬜ Deferred    |
| 3     | Pipeline, tasks, appointments, notifications, search         | ⬜ Not started |
| 4     | Knowledge base, AI chat, recommendations, conversations      | ⬜ Not started |
| 5     | Automation engine, analytics, reports, exports               | ⬜ Not started |
| 6     | Voice AI, WhatsApp, calendar, email, billing                 | ⬜ Not started |

## Voice calls

Calls work without any provider: an agent dials from a handset and logs the
outcome, which schedules the follow-up. Connecting Vapi adds dialling from the
app plus automatic transcripts, recordings and summaries.

Set the four `VAPI_*` variables (see `.env.example`), then point the
assistant's Server URL at `/api/webhooks/vapi`.

**Configure the webhook secret as an explicit header**, not `server.secret`.
Vapi accepts `server.secret` with a 200 and silently discards it, so
deliveries arrive unauthenticated and are rejected. Always read the assistant
config back and confirm `server.headers` persisted.

Provider credentials are currently deployment-level rather than
per-organization. That suits a single consultancy or a pilot; a multi-tenant
rollout needs per-organization credentials held encrypted against the
organization, and inbound calls additionally need per-organization number
mapping before they can be attributed to a tenant.

## Deployment

| Concern  | Target           |
| -------- | ---------------- |
| App      | Vercel           |
| Database | Neon PostgreSQL  |
| Storage  | Supabase Storage |
| Cache    | Upstash Redis    |

Set `SKIP_ENV_VALIDATION=true` only in CI. In every deployed environment,
environment validation must run.
