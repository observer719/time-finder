<div align="center">

<img src="apps/web/public/assets/icon-180.png" width="88" alt="" />

# Time Finder

**Find a day that clicks.** Friends tap the days they're free, and everyone sees the best day, who's driving and who's bringing what. Guests don't need an account.

[![CI](https://github.com/observer719/time-finder/actions/workflows/ci.yml/badge.svg)](https://github.com/observer719/time-finder/actions/workflows/ci.yml)
[![Licence: AGPL-3.0](https://img.shields.io/badge/licence-AGPL--3.0-6341e1.svg)](LICENSE)
![Node 22+](https://img.shields.io/badge/node-22%2B-3c873a.svg)
![Self-hosted](https://img.shields.io/badge/self--hosted-one%20Docker%20image-1d63ed.svg)

**[Try it at tf141.uk](https://tf141.uk)** · [Report a bug](https://github.com/observer719/time-finder/issues/new?template=bug_report.yml) · [Suggest a feature](https://github.com/observer719/time-finder/issues/new?template=feature_request.yml)

<img src="docs/images/event-summary.png" alt="An event page: Most free days, a guest list, a calendar of stickers and a group bring list" width="900" />

</div>

## Why Time Finder

Group chats are a poor way to pick a date. Messages get buried, and someone always asks "wait, which day?".

Time Finder gives the group a single link. Everyone sticks their sticker on the days that work, and the best days rise to the top. The same page sorts out lifts and the shopping list, so the plan stays in one place.

## Features

<table>
<tr>
<td width="50%" valign="top">

**Stickers on a calendar**<br/>
Tap a date and pick free, maybe or busy, or select several dates and answer them in one go. Most free ranks the best days, and the organiser locks one in with **Finalise this day**.

</td>
<td width="50%"><img src="docs/images/calendar.png" alt="Calendar with guests' stickers on each day" /></td>
</tr>
<tr>
<td valign="top"><img src="docs/images/getting-there.png" alt="Getting there: a map of postcodes, drivers with seats, and who needs a lift" /></td>
<td valign="top">

**Getting there**<br/>
Drivers offer seats and passengers hop in. A map shows how far everyone is coming, using postcodes only, never addresses. One tap opens directions in your maps app.

</td>
</tr>
<tr>
<td valign="top">

**Group bring list and polls**<br/>
Add what the day needs and claim what you'll bring. Polls can be single choice, multiple choice or ranked.

</td>
<td><img src="docs/images/poll.png" alt="A poll with votes per option" /></td>
</tr>
<tr>
<td valign="top"><img src="docs/images/link-preview.png" alt="Link preview picture of a beach" /></td>
<td valign="top">

**Link previews that look good in the chat**<br/>
Choose one of nine pictures or upload your own. The preview shows the event's name and dates. Events with a password stay generic.

</td>
</tr>
<tr>
<td valign="top">

**Bring your own AI agent**<br/>
Connect Claude or any MCP client to your account. Your agent can read your events, but it changes one only after you turn that on for that event. It has no delete tools.

</td>
<td><img src="docs/images/ai-agent.png" alt="The instructions to give an AI agent, with its link hidden" /></td>
</tr>
</table>

Also included:
- **Suggested times.** Guests can propose another date and start time, and the organiser decides whether to add it.
- **Trips of 1 to 14 days.** A weekend trip ranks whole runs of days.
- **Event passwords.** Guests need the password to see anything, and the organiser can remove guests.
- **Calendar files** for any calendar app.
- **Dark mode.**
- **Accessibility:** the browser tests run axe checks, light and dark, on phone and computer sizes.

<p align="center"><img src="docs/images/phone.png" alt="The guest page on a phone" width="300" /></p>

## Privacy

- **Postcodes only.** Time Finder never asks for a street address or suburb.
- **No third-party requests.** Map tiles, fonts and place search are all served from your own server.
- **No ads and no ad tracking.** Site analytics keep daily totals by country and Australian state, and nothing per person. Visitor IP addresses aren't stored.
- **Accounts are optional and use passkeys.** There are no passwords to leak. Idle accounts are deleted, and people are told when.
- **Secrets are stored as hashes.** That covers edit links, agent links and tokens.

## Self-hosting

Time Finder is one Docker image, about 160 MB, with SQLite inside. It runs as a non-root user on a read-only filesystem.

```sh
git clone https://github.com/observer719/time-finder.git
cd time-finder
cp .env.example docker/.env      # then set BASE_URL and SESSION_SECRET
docker compose -f docker/compose.yaml up -d --build
```

Open your `BASE_URL`, make a free account and create a plan. Every setting is explained in [`.env.example`](.env.example). These are the main ones:

| Setting | What it does |
|---|---|
| `BASE_URL` | The public address. It can include a path, for example `https://example.com/plans`. |
| `SESSION_SECRET` | Signs cookies. Generate one with `openssl rand -base64 32`. |
| `WEBAUTHN_RP_ID` | The domain that passkeys belong to. It defaults to the `BASE_URL` host. |
| `TRUST_PROXY_HEADER` | The visitor IP header, if a proxy sits in front (for example `CF-Connecting-IP`). Leave it blank otherwise. |
| `ADMIN_BOOTSTRAP_TOKEN` | Optional. It turns on the site organiser pages at `/admin`, such as analytics. Sign in there with the token, then add a passkey. |

Optional extras:
- **Map tiles.** Without them, maps are a plain outline. To get a real map, cut an [OpenStreetMap](https://www.openstreetmap.org/copyright) extract with [Protomaps](https://protomaps.com) (`pmtiles extract … basemap.pmtiles --maxzoom=8`) and mount the folder at `/app/dist/public/tiles`.
- **Place search.** Build it from [GeoNames](https://www.geonames.org) data (CC BY 4.0) with `pnpm places`, then set `PLACES_DB`. Add a [DB-IP Lite](https://db-ip.com/db/download/ip-to-city-lite) file as `IP_DB` to put nearby places first.
- **Backups.** Run `docker exec timefinder /usr/local/bin/node dist/backup.mjs /backup 30` from cron. It keeps 30 days.

## Development

You'll need Node 22+ and pnpm 10 (`corepack enable`).

```sh
pnpm install
pnpm dev          # API on :8787 and the web app on :5173, with hot reload
pnpm lint         # eslint and TypeScript
pnpm test         # unit and API tests (Vitest)
pnpm test:e2e     # browser tests on a phone viewport (Playwright), with accessibility checks
```

| Part | Built with |
|---|---|
| Server | [Hono](https://hono.dev), [better-sqlite3](https://github.com/WiseLibs/better-sqlite3) and [Drizzle](https://orm.drizzle.team), with [Zod](https://zod.dev) checking every request |
| Web app | [Preact](https://preactjs.com), [Vite](https://vitejs.dev) and [MapLibre](https://maplibre.org) |
| AI agents | [Model Context Protocol](https://modelcontextprotocol.io) over Streamable HTTP |
| Sign-in | Passkeys (WebAuthn) through [SimpleWebAuthn](https://simplewebauthn.dev) |

[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) explains how the parts fit together. [`docs/SPEC.md`](docs/SPEC.md) is the original spec, and [`docs/AMENDMENTS.md`](docs/AMENDMENTS.md) lists every change agreed since.

## Roadmap

Plans and ideas live in [Issues](https://github.com/observer719/time-finder/issues). Give an idea a 👍 to vote for it.

## Contributing

Bug reports, ideas and pull requests are all welcome. Please read [CONTRIBUTING.md](CONTRIBUTING.md) first. Report security problems privately, as [SECURITY.md](SECURITY.md) explains, not in a public issue.

## Credits

- **Design:** Astra
- **Postcode centres:** [Matthew Proctor's Australian postcodes](https://matthewproctor.com/australian_postcodes), public domain
- **Map data:** © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, via [Protomaps](https://protomaps.com)
- **Place names:** [GeoNames](https://www.geonames.org), CC BY 4.0
- **IP geolocation:** [DB-IP](https://db-ip.com), CC BY 4.0

## Licence

Copyright (C) 2026 Time Finder contributors. Time Finder is released under the [GNU Affero General Public License v3.0](LICENSE). You can use, change and share it. If you run a changed version as a website, you must make your source code available to its users.
