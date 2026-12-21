# Contributing to Time Finder

Thanks for helping. Bug reports, ideas, words and code are all welcome.

## Before you start

- **Bugs and ideas:** open an [issue](https://github.com/observer719/time-finder/issues/new/choose). Search the existing ones first.
- **Larger changes:** open an issue before you write code, so we can agree on the approach. Agreed changes to the spec go in [`docs/AMENDMENTS.md`](docs/AMENDMENTS.md).
- **Security problems:** follow [SECURITY.md](SECURITY.md), not a public issue.

## Set up

```sh
corepack enable
pnpm install
pnpm exec playwright install chromium
pnpm dev
```

`pnpm dev` runs the API on :8787 and the web app on :5173.

## House rules

These keep Time Finder safe and simple:
- **Validate every input.** Every route checks its input with the Zod schemas in `packages/shared`. Never trust data from a browser.
- **Plain text only.** Names and notes are never rendered as HTML, and every field has a length cap.
- **Postcodes, never addresses.** Don't ask for a street address or suburb.
- **No third-party requests from the page.** That means no CDNs, analytics or external fonts.
- **Hashed secrets.** Store tokens and links only as SHA-256 hashes, and compare them in constant time.
- **One scoring function.** Ranking lives in `packages/shared/src/score.ts`, and the API, the web app and AI tools all use it.
- **Safe AI tools.** MCP tools call the service layer, never delete anything, and return text people wrote as quoted data.
- **Australian English** in everything people see.
- **New dependencies** need a reason in the pull request.

## Before you open a pull request

```sh
pnpm lint
pnpm test
pnpm test:e2e
```

Add tests for what you change. Use made-up names in tests and screenshots.

By contributing, you agree that your work is released under the project's [AGPL-3.0 licence](LICENSE).
