# How the backend fits together

| Layer | Where | Job |
|---|---|---|
| Shared rules | `packages/shared` | Zod schemas, limits, dates, scoring. Used by the server, the web app and the AI tools |
| Entry points | `apps/server/src/routes`, `src/mcp` | Check input, call a service, shape the reply. No database work (lint enforces this) |
| Services | `src/services` | What the app does. Each takes `Services` (`db`, `config`, `now`) and an `Actor` (who is asking) |
| Sign-in | `src/auth` | Organiser sessions, passkeys, device cookies |
| Database | `src/db` | Tables (`schema.ts`), upgrade steps (`migrations/`), safe upgrades (`upgrade.ts`) |
| Settings | `src/config.ts` | The only file that reads environment variables. Bad values stop the start with a clear message |

The web app and AI assistants use the same services, so a rule changed there changes everywhere.

## Common changes

**Add a field to a plan, person or item**
1. Add the column in `src/db/schema.ts`. Give it a default or make it nullable, so old rows still work.
2. Run `pnpm db:generate`, then read the new SQL file. Never edit a step that has already run somewhere.
3. Add it to the schema in `packages/shared/src/schemas.ts`.
4. Save it in the service, and return it from `services/view.ts`.
5. Add a test.

**Add an endpoint:** shared schema, service function, then a short route in `routes/api.ts`. Keep `/api/v1` replies working for pages that are already open: add fields, don't rename or remove them.

**Add an AI tool:** write or reuse a service function, then add a `tool(...)` in `src/mcp/server.ts` with the scope it needs. No deleting.

**Add a setting:** add it to `Env` and `Config` in `config.ts`, and to `.env.example`. A test fails if they don't match.

**Add an optional feature that needs a data file:** follow place search. With no file it says "not installed" and everything else works.

## Upgrade the app

1. Back up: `node dist/backup.mjs <folder>`.
2. Start the new build. It upgrades the database itself, and first saves a copy beside it named `<database>.before-<time>-<step>`. The last 3 are kept. They hold the same personal details as the database, so treat them the same way.
3. Check `/healthz`: `version` is the app and `schema` is the last upgrade step.

**Go back:** stop the app, replace the database with the copy from before (and delete the old `-wal` and `-shm` files), then start the old build. An old build refuses a newer database rather than risk damaging it. Answers added after the upgrade are lost.

## Upgrade a package

Versions are pinned. Change one at a time, then run `pnpm lint`, `pnpm test`, `pnpm build` and the browser tests. `better-sqlite3` is also pinned in `docker/Dockerfile`; keep both the same.
