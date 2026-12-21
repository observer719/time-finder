# Time Finder build tickets

Sixteen tickets in two phases; each ends with green tests and a commit. Copy into `docs/TICKETS.md`.

| ID | Phase | Ticket | Acceptance criteria | Tests |
| --- | --- | --- | --- | --- |
| CL-01 | 1 MVP | Scaffold workspace, lint, CI, Dockerfile | `pnpm lint`, `pnpm test` and `docker build` pass in CI; image under 200 MB; runs as non-root | CI workflow; smoke test hits `/healthz` = 200 |
| CL-02 | 1 MVP | Database schema and migrations | Nine tables from Data model; migrations run on start; WAL mode on | Vitest: migrate fresh DB, insert/read each table, cascade delete |
| CL-03 | 1 MVP | Plan create and read (admin secret) | `POST /plans` returns slug + admin secret once; secret stored hashed; location optional; `GET /plans/{slug}` hides per-person answers unless allowed | API tests: create, wrong secret = 403, unknown slug = 404, 121 dates = 400 |
| CL-04 | 1 MVP | Participant join, sticker, device cookie, personal edit link, Add someone else | Join sets the device cookie and shows the personal edit link once; Add someone else creates an “added by” profile; initials sticker made by default; sticker can be changed; same name prompts “Is this you?”; no IP is stored | API tests for each path, incl. edit link on a second device, on-behalf profiles, rotated link stops working, case-insensitive names, emoji and 2-character limits |
| CL-05 | 1 MVP | Save responses | `PUT …/responses` replaces a person’s answers; no row = unknown; If-Match conflict = 409 | API tests: owner can save, other device = 403, admin can save, conflict |
| CL-06 | 1 MVP | Scoring and best days | Ranking follows the five rules in Best-days view; weights per plan | Unit tests in shared/score.ts with fixed fixtures, incl. ties and must-come |
| CL-07 | 1 MVP | Sticker calendar (friend page) | Tap cycles free, maybe, busy, peel off; stickers overlap with a fixed tilt; “+3” chip after four; autosave | Playwright on 375 px viewport: join, customise sticker, mark 5 days, reload, stickers persist |
| CL-08 | 1 MVP | Sticky notes | Notes on a day or the board; 140-character cap; writer or organiser can remove; 20 per person | API tests for limits and permissions; Playwright: add a note to a day, see the folded corner, open it |
| CL-09 | 1 MVP | Most wanted and Can you bring lists | Organiser adds to both, friends add to Can you bring; “I’ll bring it” with quantity; “still needed” until covered | API tests: friend adding to Most wanted = 403, pledges sum correctly, take-back works; Playwright: pledge and see sticker on item |
| CL-10 | 1 MVP | Location and carpool | Location under the title with Open in Maps; optional carpool prompt with Skip, “I need to be picked up” and “I can drive, I have X seats”; ride options with seats and postcode; postcode map with counts and a pin; Hop in, leave, offer a ride; one car per rider; full car refused | API tests: hop in when full = 409, joining a second car moves the rider, unknown or non-4-digit postcode = 400, three friends in 2560 give one bubble showing ×3; Playwright: driver offers 2 seats, two friends hop in, third sees “full” |
| CL-11 | 1 MVP | Most free overview and organiser page | Top-five strip with stacked stickers for everyone; organiser heat map, names, choose-day, merge and delete profiles, copy or reissue edit links, lock new profiles and edits; chosen-day banner for friends | Playwright: 3 friends answer, top day matches fixture, organiser picks it, banner shows; merging two profiles keeps the newest answer per day; a new join on a locked plan = 423 |
| CL-12 | 1 MVP | Casual look and feel, responsive website | Palette, fonts, words and motion from Look and feel; two columns on desktop, one on phones; reduced motion respected; WCAG AA contrast | Playwright screenshots at 375 px and 1280 px; axe accessibility check passes |
| CL-13 | 1 MVP | Security middleware and rate limits | Headers from Auth section; 32 KB body cap; limits in rate limit table using `CF-Connecting-IP` | API tests: 11th join in an hour = 429; oversized body = 413; CSP header present |
| CL-14 | 2 Claude | API tokens and REST for agents | Admin UI creates token (shown once, hashed), scopes enforced, audit log rows, revoke works | API tests: missing scope = 403, revoked = 401, audit row written |
| CL-15 | 2 Claude | MCP server with bearer auth | Twelve tools from MCP tool definitions; Claude Code connects with header; no delete tool | MCP SDK client test calls each tool; scope denial; friend notes, item names and postcodes returned as data |
| CL-16 | 2 Claude | OAuth 2.1 for Claude.ai connector | Discovery metadata, dynamic client registration, PKCE; consent = admin login; token maps to api\_tokens row | Integration test of full auth-code + PKCE flow; expired token = 401 |

Phase 3 (comfort) and phase 4 (optional) from the Phased plan become CL-17 onward once phase 2 ships.

## Status (updated by Claude, 19 Dec 2026)

| ID | Status | Notes |
| --- | --- | --- |
| CL-01 | [x] Done | CI workflow, Dockerfile (distroless, about 160 MB, non-root), `/healthz` smoke test |
| CL-02 | [x] Done | Drizzle migrations run on start, WAL on. Extra tables: `admin_passkeys`, `postcode_centroids` (see AMENDMENTS I4) |
| CL-03 | [x] Done | 16-character slugs (AMENDMENTS A1) |
| CL-04 | [x] Done | Edit links always reissue (AMENDMENTS I3) |
| CL-05 | [x] Done | |
| CL-06 | [x] Done | `packages/shared/src/score.ts` |
| CL-07 | [x] Done | Long-press drag painting on touch screens |
| CL-08 | [x] Done | |
| CL-09 | [x] Done | |
| CL-10 | [x] Done | Outline map until a PMTiles file is added (AMENDMENTS I10) |
| CL-11 | [x] Done | |
| CL-12 | [x] Done | axe WCAG 2 A/AA check clean on friend and organiser pages, phone and desktop |
| CL-13 | [x] Done | Plus noarchive headers and a same-origin check on writes |
| Extra | [x] Done | Passkey admin sign-in (AMENDMENTS A4); secret-path hosting (A2) |
| A17-A20 | [x] Done | Astra's design, calendar-first layout, map tiles, directions and calendar buttons. Localhost only |
| A21 | [x] API done | Place search with tests. Used for the plan's place through A31 |
| A22, A23, A25 | [x] Done | Landscape Most free band, shared right rail, one Getting there card (`apps/web/e2e/layout.spec.ts`) |
| A43 | [x] Done | Organiser account that is never auto-deleted (`apps/server/test/a43-admin-account.test.ts`, `apps/web/e2e/admin-account.spec.ts`) |
| A44 | [x] Done | Readable name and avatar card, clearer final-day button (`apps/web/e2e/signup.spec.ts`, `apps/web/e2e/friend.spec.ts`) |
| A45 | [x] Done | Event summary and Edit view tabs (`apps/web/e2e/tabs.spec.ts`) |
| A46 | [x] Done. Road routing passed on for now (20 Dec 2026), distances stay estimates | Getting there in separate areas (`apps/web/e2e/layout.spec.ts`) |
| A47 | [x] Done, not live | Link previews, pictures and readable links (`apps/server/test/a47-link-preview.test.ts`, `apps/web/e2e/preview.spec.ts`) |
| A48 | [x] Done, not live | Events longer than a day (`packages/shared/src/runs.test.ts`, `apps/server/test/a48-event-length.test.ts`, `apps/web/e2e/trip.spec.ts`) |
| A42 | [x] Done | Astra's work merged, with a branch and guide (`ASTRA.md`) |
| A41 | [x] Done | Display name and avatar at sign-up, and picks that always save (`apps/server/test/a41-signup-name.test.ts`, `apps/web/e2e/signup.spec.ts`) |
| A40 | [x] Done | Polls: pick one, pick any, rank in order (`packages/shared/src/polls.test.ts`, `apps/server/test/a40-polls.test.ts`, `apps/web/e2e/polls.spec.ts`) |
| A49 | [x] Done | Public repository: README, licence, contributing, security policy, issue forms, generic settings and made-up names |
| A39 | [x] Done | Homepage calendar moves by itself and isn't a button (`apps/web/src/landing/demo.test.ts`, `apps/web/e2e/home.spec.ts`) |
| A38 | [x] Done | Personal agent link per account, read-only per event until allowed (`apps/server/test/a38-agent-link.test.ts`, `apps/web/e2e/agent.spec.ts`) |
| A37 | [x] Done | Optional guest password, changing it, and removing and blocking people (`apps/server/test/a37-plan-password.test.ts`, `apps/web/e2e/password.spec.ts`) |
| A36 | [x] Done | Astra's homepage at `/`, with the sticky note as a code box (`apps/web/e2e/home.spec.ts`) |
| A35 | [x] Done | Start page at `/`, the only page search engines may index (`apps/server/test/a35-start-page.test.ts`, `apps/web/e2e/home.spec.ts`) |
| A34 | [x] Done | Invite code box, which can also take codes for a second service (`apps/server/test/a34-open.test.ts`) |
| A33 | [x] Done | Accounts deleted 2 years after the last sign-in, with the date shown (`apps/server/test/a33-account-expiry.test.ts`, `apps/web/e2e/expiry.spec.ts`) |
| A31 | [x] Done | Place search and movable pin for the plan's place (`apps/server/test/a31-pin.test.ts`, `apps/web/e2e/place.spec.ts`) |
| A30 | [x] Done | Analytics: organiser only, totals by country and Australian state, small states grouped, no addresses stored, "When to scale" (`apps/server/test/a30-analytics.test.ts`, `apps/web/e2e/analytics.spec.ts`) |
| CL-14 | [x] Done for one plan at a time | Tokens, scopes, audit and turning off, through AI access (A26). REST with a bearer token not built |
| CL-15 | [x] Done for one plan at a time | Nine of the twelve tools (A26, A28) |
| CL-16 | [ ] Not started | Phase 2 |
