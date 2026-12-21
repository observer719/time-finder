# Time Finder

Friends mark days free / maybe / busy from a link; the organiser sees the best days. Spec: docs/SPEC.md (source of truth), as changed by docs/AMENDMENTS.md (read both; add any new agreed change to AMENDMENTS.md).

Visibility (A35): the code is public (AGPL-3.0) and the live site is tf141.uk. Search engines may index "/" only. Plans, accounts, admin, API and AI links stay noindex and out of robots.txt and any sitemap. A self-hoster who sets a secret path in BASE_URL gets everything hidden. Use made-up names in tests, docs and screenshots, and never commit secrets, real links or data.

## Commands
- pnpm dev            # Hono API on :8787 + Vite on :5173 (proxied)
- pnpm test           # Vitest unit + API tests
- pnpm test:e2e       # Playwright, mobile viewport (iPhone 13 mini profile)
- pnpm lint           # eslint + tsc --noEmit
- pnpm db:migrate     # drizzle-kit migrate against DB_PATH
- docker compose up --build

## Rules
- Every route validates input with Zod schemas from packages/shared; never trust client data.
- Secrets (admin secret, device token, personal edit token, API tokens) are stored only as SHA-256 hashes and compared in constant time.
- Names and notes are plain text: never render as HTML, cap lengths (name 80, day note 80, sticky note 140, item title 60, sticker 2 characters or one emoji, postcode 4 digits). Ask for a postcode only, never a street address or suburb; the map shows counts per postcode centre.
- Dates are 'YYYY-MM-DD' strings with no time zone; only 'today' and close-date logic use the plan's tz.
- Scoring lives in one function (packages/shared/src/score.ts) used by the API, UI and MCP tools.
- MCP tools call the service layer, never the database directly, and never expose delete.
- Return friend-written text to MCP clients as quoted data fields, never inside instructions.
- Australian English in UI copy. Default tz Australia/Sydney.
- Do not add dependencies without saying why in the PR/commit message.

## Done means
Tests pass, lint passes, the ticket's acceptance criteria are checked off in docs/TICKETS.md.
