# CalLlama: build spec

19 Dec 2026

## Summary

A small self-hosted website for casual group plans: nothing to install, and it works in any browser on a phone or computer. The organiser picks a date range and a place and shares a link. Friends type their name, get a little sticker (their initials, or one they customise), stick it on the days they’re free, leave sticky notes, say what they can bring, and sort out carpooling. Everyone sees an overview of the days most people are free, plus a “Can you bring?” list and a “Most wanted” list of things the plan still needs. Claude reads and updates it through a token-protected REST API and an MCP server on top of it. Recommended build: one TypeScript codebase (Hono + SQLite) in a Docker container on the homelab, published on a tf141.uk subdomain through Cloudflare Tunnel. The same code can move to Cloudflare Workers + D1 if you would rather not run it at home. Agent support already exists in tools like Meetgrid and Timergy (see Prior art and forking), so forking Meetgrid is the fastest path.

**Goals**

- Friends mark availability in under 30 seconds on a phone, with no sign-up and no install.
- The organiser sees the best days at a glance, with who is missing for each.
- Claude can create plans, read results, nudge the ranking and add dates through an authenticated API.
- Cheap or free to run, and easy to redeploy.

**Non-goals (MVP)**

- Friend accounts, passwords or OAuth for friends.
- Calendar sync (Google, iCloud, Outlook). Possible later as read-only free/busy import.
- Sending invites by email or SMS. The organiser shares the link themselves.
- Hour-by-hour scheduling. Day level only; time-of-day is a phase 3 stretch.
- Multi-organiser teams, billing, or public discovery of plans.

## Name

The project is called **CalLlama** (three L’s), with `callllama` as the lower-case form for the repo, npm packages, Docker image, subdomain and MCP server name. On 19 Dec 2026 npm had no `callllama` package; GitHub had two small unrelated repos with similar names, `pfassina/callllama` (1 star) and `Ayush8795/callLLamaBot` (0 stars). Other names considered:

| Name | Inspired by | GitHub repos with the name | npm package |
| --- | --- | --- | --- |
| Dayllama | Ollama’s llama pun | 0 | Free |
| Daydle | Wordle and Doodle | 7, all 0 stars | Free |
| Hanggg | Rallly’s extra letter | 13, all 0 stars | Free |
| Quokkal | Crab Fit’s animal mascot, made Australian | 31, mostly unrelated “Quokka Labs” repos | Free |
| Daysy | Daisy + days | 93 small repos | Free |

Checked with GitHub repository search and the npm registry; no trademark search was done.

## Roles and flows

There are two human roles and one machine role. Only the organiser has a secret; friends are identified by a name they type and a device token stored in their browser.

| Role | Holds | Can do |
| --- | --- | --- |
| Organiser (The owner) | Admin link per plan, plus a global admin token | Create, edit, close and delete plans; see all answers; remove or rename participants |
| Friend | Public plan link; a device token in localStorage after first save | Add their name and sticker, mark days, leave sticky notes, add to Can you bring and pledge items, set how they’re getting there and hop in a car, edit their own things from the same device |
| Claude | API token with scopes | Everything the organiser can do through the API, limited by scope |

**Organiser flow**

1. Opens the admin page on tf141.uk (protected by the admin token or Cloudflare Access).
2. Creates a plan: title, optional note, date range (or a list of picked dates), optional weekday filter (for example, weekends only), optional close date.
3. Gets two links: a public link to send to friends and a private admin link.
4. Shares the public link in the group chat.
5. Watches the best-days view fill in, then marks one day as chosen. Friends see the chosen day on the plan page.

**Friend flow**

1. Opens the link on their phone or computer. No sign-in and nothing to install.
2. Types their name (or taps it, if the organiser pre-filled a guest list), or taps Add someone else to fill in for a friend who isn’t on the link. A sticker is made from their initials in a pastel colour; “Customise” lets them swap in an emoji, another colour or two characters of their own.
3. Taps days on the calendar to stick their sticker on: once for free, twice for maybe, three times for busy, a fourth time to peel it off.
4. Optionally drops a sticky note on a day or on the plan’s board (“can do after 3”, “who’s got an esky?”).
5. Says how they’re getting there: “I can drive” (with free seats and their postcode), “I need a lift”, or “Making my own way”. Drivers and anyone needing a lift give a postcode only, which puts them on the map. Riders tap “Hop in” on a driver with seats left.
6. Checks “Most wanted” and “Can you bring?” and taps “I’ll bring it” on anything they can cover, or adds something new.
7. Changes save as they go. The first save shows their personal edit link to keep. They see the overview of the most-free days and, later, the chosen day.

**Edge cases to handle**

- Same name typed twice: offer “Is this you?” with the personal edit link as the way back in; never merge silently. The organiser can merge the two profiles later.
- Friend on a new phone or computer: opening their personal edit link signs that device into their profile.
- Lost edit link: the organiser copies or reissues it from the admin page and sends it to them.
- Plan locked or closed: the page shows the chosen day and is read-only.

**Profiles, edit links and organiser controls**

| Feature | How it works |
| --- | --- |
| Add someone else | Anyone on the link can tap Add someone else and fill in a name, sticker, days, ride and pledges for a friend who isn’t online (a partner, a mate without a phone). The profile shows “added by CG”. The adder’s device can edit it, and so can the organiser |
| Taking over a profile | The organiser copies that profile’s edit link from the admin page and sends it to the friend; opening it moves the profile to their device and drops the “added by” badge |
| Remembering a device | A first-party cookie (HttpOnly, SameSite=Lax, one year, scoped to the plan) holds the device token, so the same browser goes straight back to their profile |
| Personal edit link | On the first save the page shows a link like `callllama.tf141.uk/p/k3Rf9xQ2aB/me/<edit token>` with a Copy button. The token is 128 bits and stored only as a hash. Opening it on any device signs that device into the profile |
| IP addresses | Not used to recognise people (shared Wi-Fi and mobile networks change and share addresses) and never stored. They are only held in memory for rate limiting |
| Merge profiles | The organiser picks two profiles and which name and sticker to keep. Answers merge day by day (the newest wins), pledges and carpool seats move across, and every device of both profiles keeps access |
| Delete a profile | The organiser removes a profile and everything it added; the audit log keeps who did it |
| Lock new profiles | A switch on the admin page stops new names and Add someone else; existing friends can still edit |
| Lock edits | A second switch makes the plan read-only for everyone except the organiser |

## Look and feel

CalLlama should feel like a group chat plan stuck on a fridge, not a work poll: warm, playful and quick.

| Element | Direction |
| --- | --- |
| Background and colour | Warm paper background, eight pastel sticker colours, one accent colour; a matching dark mode |
| Type | A rounded sans-serif (for example Nunito) for the interface; a handwritten face (for example Caveat) only on sticky notes. Fonts are self-hosted |
| Calendar | Month grid with big tap targets (44 px or more). Stickers overlap like real ones, each tilted a few degrees (the angle is fixed per person so it never jumps). Up to four show per day, then a “+3” chip |
| Overview | A strip at the top of the plan: “Most free”, showing the top five days with a stack of the stickers of who is free and a count |
| Words | Casual Australian English: “Who’s keen?”, “Chuck your sticker on the days you’re free”, “Can you bring?”, “Most wanted”, “Sweet, saved!” |
| Motion | A small press-down animation when a sticker lands; confetti when the organiser picks the day; all motion off when the phone asks for reduced motion |
| Accessibility | Every sticker has a text label for screen readers; maybe and busy differ by shape as well as colour; contrast meets WCAG AA |

*Diagram: CalLlama website: who's free, who's driving and what to bring (Friend page draft · calendar and bring lists)*

A visual draft of the friend page as a website in a desktop browser. The place and dates sit under the title; Sat 16 Jan leads the Most free strip and is highlighted on the calendar; a faded, tilted sticker means maybe, a grey cross means busy, and the folded corner on the 16th is a sticky note. The right column holds Carpool, Most wanted and Can you bring. On a phone the same page shows as one column. Names, places and items are examples.

## Stickers, sticky notes and bring lists

These are the casual extras that sit around the calendar. All text is plain text; nothing friends type is rendered as HTML.

**Stickers**

- Default: the first letters of up to two words of the name (“the owner Gu” becomes “CG”), on a pastel colour chosen from the name so it is the same every time.
- Customise: one emoji, a colour from the palette, or up to two characters of their own. Changing the sticker updates it everywhere on the plan.
- No image uploads in the first build, so there is nothing to moderate or store. A small finger-drawn sticker (64 by 64 pixels) is a phase 3 idea.

**Sticky notes**

- Up to 140 characters, in one of six note colours, shown in the handwritten font with the writer’s sticker in the corner.
- A note sits either on a day (the day shows a folded corner; tap to read) or on the plan’s board under the calendar.
- The writer or the organiser can remove a note. Limit 20 notes per person per plan.

**Overview**

- Everyone sees the “Most free” strip: the top five days by score, with stickers stacked for who is free and faded stickers for maybe.
- When “show results to friends” is off, friends see counts only and the organiser still sees names.

**Bring lists**

|  | Most wanted | Can you bring? |
| --- | --- | --- |
| What it is for | Things the plan needs to happen (for example a car, a BBQ, a speaker) | Nice-to-haves (snacks, chairs, a footy) |
| Who adds items | Organiser | Organiser and friends |
| Where it shows | Pinned at the top in a highlighted strip until covered | Below Most wanted |
| Quantity | Optional number needed (“chairs × 6”) | Optional number needed |
| Friends’ action | “I’ll bring it” with how many; their sticker appears on the item | Same |
| Status | “Still needed” until the number is covered, then a tick | Same |

- The organiser can move an item between the two lists, rename it, or remove it.
- A friend can take back their “I’ll bring it” at any time, and can remove an item they added if nobody has signed up for it yet.
- Claude can read both lists and add items through the MCP server, for example “add ice to Most wanted”.

**Location and carpool**

- The organiser sets a place name and address. The page shows it under the title with an “Open in Maps” button that opens Apple Maps or Google Maps with the address.
- Each friend can pick one of three ride options: “I can drive” with free seats (1 to 7), “I need a lift”, or “Making my own way”. Drivers and anyone needing a lift enter a postcode (4 digits). Nobody is asked for a street address or suburb.
- A “Who’s coming from where” map shows one bubble per postcode with a count (“×3”), plus a pin on the plan’s location, and dashed lines from each bubble to the pin. A postcode with nobody in it shows nothing.
- Tapping a bubble lists the stickers of the people in that postcode and whether they drive or need a lift. When “show results to friends” is off, friends see counts only.
- Bubbles sit at the postcode’s centre point from a bundled lookup table, so a person’s real location is never stored or shown.
- The Carpool card lists drivers with their postcode, riders’ stickers and seats left. Riders tap “Hop in”; a rider sits in one car at a time, and a driver can take someone out. Friends who need a lift are grouped by postcode so drivers can tap “Offer a ride”.
- The map uses MapLibre GL with a self-hosted Protomaps PMTiles file (an extract of Greater Sydney or NSW) served by the CalLlama container, so loading the map sends nothing to third parties. The map shows the required “© OpenStreetMap contributors” credit. If the tiles file is missing, the map falls back to a plain outline with the same bubbles.
- Claude can read the carpool and the per-postcode counts through the MCP server, for example “who still needs a lift from 2560?”.

**Carpool prompt**

After a friend’s first days are saved, a small card asks about getting there. It is friendly, clearly optional and never blocks saving.

| Part | Wording and behaviour |
| --- | --- |
| Heading | “Need a ride, or got room in your car?” |
| Small print | “Just for carpooling, and totally optional” |
| Postcode field | 4 digits, numeric keyboard on phones; only asked once a ride button is tapped |
| Button 1 | “I need to be picked up” (saved as `need_lift`) |
| Button 2 | “I can drive, I have \[−\] 3 \[+\] seats”; the stepper runs 1 to 7 and starts at 3 (saved as `driving` with `seats`) |
| Skip | “Skip” closes the card; the Carpool card keeps a “Change how I’m getting there” button for later |
| After saving | “Sweet, you’re on the map” and their bubble count goes up |

## Availability model

Each friend gives each day in the plan one of four states. Unknown is the default and is stored by the absence of a row, so the table stays small.

| State | Tap order | Score | How it looks on the calendar |
| --- | --- | --- | --- |
| Unknown | default | 0, counted as missing | Empty day |
| Free | 1st tap | 1.0 | Their sticker, full colour |
| Maybe | 2nd tap | 0.5 | Their sticker, faded, tilted, dashed outline, small “?” |
| Busy | 3rd tap (4th peels it off) | 0 | Small grey cross with their initials |

- Weights for free and maybe are per plan settings, so the organiser can treat maybe as 0.3 if people over-use it.
- A friend can add a short note per day (max 80 characters), for example “after 3 pm”.
- Bulk actions: “all weekends free”, “clear all”, and long-press drag to paint a run of days on mobile.
- All dates are calendar dates (`YYYY-MM-DD`) with no time zone. The plan stores a display time zone (default `Australia/Sydney`) only for “today” and close-date logic.

**Stretch: time of day (phase 3)**

Split each day into three fixed slots: morning (before 12 pm), afternoon (12 to 5 pm) and evening (after 5 pm). A plan opts in with `granularity = 'slot'`. Storage gains a `slot` column; the day score becomes the best slot score, and the ranking shows which slot wins. Free-form hour grids (Crab Fit style) stay out of scope because they are slow to fill on a phone.

## Creating and sharing a plan

A plan is created by the organiser (web form or API) and shared as a link; nothing is emailed by the app.

**Plan settings**

| Field | Example | Notes |
| --- | --- | --- |
| Title | Beach day | Required, max 80 characters |
| Note | Bondi or Cronulla, BYO food | Optional, max 500 characters, plain text |
| Location | Cronulla Beach, Cronulla NSW | Optional place name and address; shown under the title with an “Open in Maps” button and used as the carpool destination |
| Dates | 2027-01-04 to 2027-02-28, or a picked list | Max 120 days per plan |
| Weekday filter | Sat, Sun | Optional; hides other days |
| Guest list | Alex, Sam, Priya | Optional; friends tap their name instead of typing |
| Show results to friends | On | Off hides other people’s answers |
| Close date | 2027-01-02 | Optional; after it the plan is read-only |
| Minimum people | 3 | Days below this are greyed in the ranking |

**Links**

- Public link: `https://callllama.tf141.uk/p/{slug}` where `slug` is 10 random base62 characters (about 59 bits), so links cannot be guessed or listed.
- Admin link: `https://callllama.tf141.uk/a/{slug}#{admin_secret}`. The secret sits in the URL fragment so it never reaches server logs or Cloudflare analytics; the page sends it as a header.
- Share helpers: copy button, QR code, and a native share sheet on mobile (Web Share API).
- Open Graph tags give the link a title and date range when pasted into Messenger, WhatsApp or iMessage.
- The organiser can rotate the public slug if a link leaks; the old one returns 404.

## Best-days view

The organiser page shows a ranked list on top and a month heat map below; both come from one scoring function shared with the API.

**Score per day**

```latex
\text{score}(d) = \sum_{p} w(s_{p,d}) \qquad w(\text{free}) = 1,\; w(\text{maybe}) = 0.5,\; w(\text{busy}) = w(\text{unknown}) = 0
```

Ranking order, highest first:

1. Days with zero busy among “must-come” people (organiser can star friends).
2. Highest score.
3. Most free (fewer maybes wins a tie).
4. Fewest unknowns.
5. Earliest date.

**What the organiser sees**

- Top 5 days as cards: date, weekday, “6 free, 1 maybe, 1 busy, 2 not answered”, and the names under each state.
- Month grid heat map: cell shade = score as a share of participants; a dot marks days that meet the minimum-people rule.
- Per-person matrix (people as rows, days as columns) for detail, scrollable sideways on a phone.
- “Who hasn’t answered” list with a copy-message button for a nudge.
- Filters: weekends only, must-come only, hide past days.
- Pick button on any day to set it as chosen; friends then see a banner and an .ics download.

Friends see the same heat map without names when “show results to friends” is off.

## Data model

Nine tables in SQLite (D1 uses the same SQL). IDs are random strings; secrets are stored only as SHA-256 hashes.

| Table | Key columns | Notes |
| --- | --- | --- |
| `plans` | `id`, `slug` (unique), `admin_secret_hash`, `title`, `note`, `location_name`, `location_address`, `tz`, `granularity` (`day`/`slot`), `w_free`, `w_maybe`, `min_people`, `show_results`, `close_at`, `chosen_date`, lock\_joins, lock\_edits, `created_at`, `updated_at` | One row per event idea; location fields optional, max 120 characters each |
| `plan_dates` | `plan_id`, `date` (`YYYY-MM-DD`) | Explicit list of days on offer; built from range + weekday filter at create time |
| `participants` | `id`, `plan_id`, `name`, `sticker_kind` (`initials`/`emoji`/`text`), `sticker_value`, `sticker_colour`, `ride` (`driving`/`need_lift`/`own_way`/null), `seats`, `postcode`, `device_token_hash`, `edit_token_hash, added_by`, `must_come`, `created_at` | Unique (`plan_id`, lower(`name`)); `sticker_value` max 2 characters or one emoji; `seats` 1 to 7 when driving; `postcode` exactly 4 digits and must exist in the postcode lookup |
| `responses` | `participant_id`, `date`, `slot` (null for day mode), `state` (`free`/`maybe`/`busy`), `note`, `updated_at` | Primary key (`participant_id`, `date`, `slot`); no row = unknown |
| `notes` | `id`, `plan_id`, `participant_id` (null = organiser), `date` (null = board), `text`, `colour`, `created_at` | Sticky notes; `text` max 140 characters |
| `items` | `id`, `plan_id`, `list` (`most_wanted`/`can_bring`), `title`, `qty_needed` (null = any), `added_by` (participant id or null), `sort`, `created_at` | `title` max 60 characters; 50 items per plan |
| `item_pledges` | `item_id`, `participant_id`, `qty`, `created_at` | Primary key (`item_id`, `participant_id`); “I’ll bring it” |
| `carpool_seats` | `rider_id` (primary key), `driver_id`, `created_at` | One car per rider; insert fails when the driver’s seats are full |
| `api_tokens` | `id`, `token_hash`, `label`, `scopes`, `plan_id` (null = all plans), `last_used_at`, `expires_at`, `revoked_at` | For Claude and other agents |

Reference data: a read-only `postcode_centroids` table (`postcode`, `locality`, `lat`, `lon`), loaded at build time from [Matthew Proctor’s Australian postcodes dataset](https://matthewproctor.com/australian_postcodes), which its author describes as public domain with no accuracy guarantee. It is used only to place map bubbles and to reject postcodes that do not exist.

Optional `audit_log` (`id`, `plan_id`, `actor` (`organiser`/`friend:{id}`/`token:{id}`), `action`, `at`) records who changed what, which helps when an agent edits a plan.

```sql
CREATE TABLE responses (
  participant_id TEXT NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  slot TEXT,
  state TEXT NOT NULL CHECK (state IN ('free','maybe','busy')),
  note TEXT CHECK (length(note) <= 80),
  updated_at TEXT NOT NULL,
  PRIMARY KEY (participant_id, date, slot)
);
```

## API

One JSON API under `/api/v1`, used by the web pages, Claude and any other client. Three ways to authenticate, checked in this order.

| Credential | Header | Grants |
| --- | --- | --- |
| API token | `Authorization: Bearer cll_…` | Scoped organiser access (see Claude access) |
| Plan admin secret | `X-Admin-Secret: …` | Organiser access to one plan |
| Device token | `X-Device-Token: …` | One participant's own row |
| None | — | Read a plan by slug; create a participant |

**Endpoints**

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| `POST` | `/plans` | token or admin UI session | Create a plan; returns `slug`, `admin_secret` (shown once), links |
| `GET` | `/plans` | token | List plans (title, dates, answer count, chosen date) |
| `GET` | `/plans/{slug}` | none | Plan settings, location, dates, stickers, notes, carpool, map counts per postcode and bring lists; per-person answers only if `show_results` or admin |
| `PATCH` | `/plans/{slug}` | admin | Edit title, note, location, weights, close date, `chosen_date` |
| `POST` | `/plans/{slug}/dates` | admin | Add dates (`{"dates": ["2027-01-10"]}`) |
| `DELETE` | `/plans/{slug}/dates/{date}` | admin | Remove a date and its responses |
| `POST` | `/plans/{slug}/rotate` | admin | New public slug; old one stops working |
| `DELETE` | `/plans/{slug}` | admin | Delete plan and all data |
| `POST` | `/plans/{slug}/participants` | none | Join with a name and optional sticker; `sets the device cookie and returns the personal edit link (shown once); on_behalf: true adds a profile for someone else; 423 when joins are locked` |
| `POST` | `/plans/{slug}/claim` | none | `Replaced by the personal edit link: GET /p/{slug}/me/{edit_token} sets the device cookie for that profile` |
| `PATCH` | `/plans/{slug}/participants/{id}` | device or admin | Change sticker, ride option, seats and postcode; admin can also rename and set `must_come` |
| `DELETE` | `/plans/{slug}/participants/{id}` | device or admin | Remove a person |
| `PUT` | `/plans/{slug}/participants/{id}/responses` | device or admin | Replace that person's answers: `[{"date","state","note"}]` |
| `PUT` | `/plans/{slug}/carpool/{driverId}` | rider's device, or driver's device to offer a ride `{rider_id}` | Hop in; moves the rider out of any other car; 409 when full |
| `DELETE` | `/plans/{slug}/carpool/{driverId}/riders/{riderId}` | rider's or driver's device, or admin | Leave a car or take a rider out |
| `POST` | `/plans/{slug}/notes` | device or admin | Add a sticky note `{date?, text, colour}` |
| `DELETE` | `/plans/{slug}/notes/{id}` | writer's device or admin | Remove a sticky note |
| `POST` | `/plans/{slug}/items` | device or admin | Add an item `{title, qty_needed?, list}`; friends can only add to `can_bring` |
| `PATCH` | `/plans/{slug}/items/{id}` | admin | Rename, change quantity, move between lists, reorder |
| `DELETE` | `/plans/{slug}/items/{id}` | admin, or adder's device if nobody has pledged | Remove an item |
| `PUT` | `/plans/{slug}/items/{id}/pledge` | device or admin | "I'll bring it" `{qty}`; `qty: 0` takes it back |
| `GET` | `/plans/{slug}/best-days?limit=5&min=3` | admin, or none if results are public | Ranked days with counts and names |
| `GET` | `/plans/{slug}/export.csv` | admin | Matrix export |
| `GET` | `/plans/{slug}/chosen.ics` | none | Calendar file for the chosen day, with the location |
| `GET` | `/openapi.json` | none | OpenAPI 3.1 spec, generated from the Zod schemas |

Organiser endpoints for profiles:

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| `POST` | `/plans/{slug}/participants/merge` | admin | `{keep_id, merge_id, keep_name_from, keep_sticker_from}`; merges answers (newest per day), pledges, notes and carpool seats |
| `POST` | `/plans/{slug}/participants/{id}/edit-link` | admin | Returns the profile’s edit link; `rotate: true` issues a new one and stops the old |
| `PATCH` | `/plans/{slug}` | admin | `lock_joins` and `lock_edits` switches |

Responses use `{ "data": …, "error": null }`; errors return a stable `code` (`not_found`, `forbidden`, `plan_closed`, `rate_limited`, `validation_failed`). Writes accept an `If-Match` header carrying `updated_at` so two editors (or an agent and a person) do not overwrite each other.

## Claude access

Claude talks to the app through a remote MCP server at `/mcp` that wraps the same REST API, so there is one permission model. The MCP server is a thin layer: each tool calls one endpoint.

**MCP tools**

| Tool | Scope needed | Maps to |
| --- | --- | --- |
| `list_plans` | `plans:read` | `GET /plans` |
| `get_plan` | `plans:read` | `GET /plans/{slug}` (with admin view) |
| `best_days` | `plans:read` | `GET /plans/{slug}/best-days` |
| `who_is_missing` | `plans:read` | Derived from `get_plan` |
| `bring_list` | `plans:read` | Most wanted and Can you bring items, with who is bringing what and what is still needed |
| `carpool` | `plans:read` | Drivers with postcode and seats left, riders in each car, counts per postcode, and who still needs a lift |
| `create_plan` | `plans:write` | `POST /plans` |
| `update_plan` | `plans:write` | `PATCH /plans/{slug}` (incl. location), add or remove dates |
| `choose_day` | `plans:write` | `PATCH /plans/{slug}` with `chosen_date` |
| `set_response` | `responses:write` | `PUT …/responses` (for when a friend texts the owner their days) |
| `add_item` | `items:write` | `POST /plans/{slug}/items` (either list) |
| `add_note` | `notes:write` | `POST /plans/{slug}/notes` as the organiser |

**Token handling**

- Tokens are created on an admin page: label (for example “Claude”), scopes, optional single plan, expiry (default 90 days). The full token is shown once; the server keeps only its SHA-256 hash and the first 8 characters for display.
- Format: `cll_` + 32 random bytes in base62, so leaked tokens are easy to spot and can be added to GitHub secret scanning patterns.
- For Claude.ai and Claude Duet custom connectors, the MCP endpoint uses OAuth 2.1 (the MCP authorisation spec): the consent screen is the admin login, and the issued access token maps to an `api_tokens` row with the chosen scopes. For Claude Code or scripts, a static bearer token in the client config works.
- Every token write lands in `audit_log`, and the admin page shows `last_used_at` with a one-click revoke.
- Deletes are not exposed as MCP tools in the MVP, so an agent cannot wipe a plan.

**Example**

> Claude, which Saturday in January works for the beach day? → `best_days(slug, limit=3)` → “Sat 16 Jan: 7 free, 1 maybe. Sam hasn’t answered.”

## Auth, privacy and abuse protection

Friends never get accounts; safety comes from unguessable links, hashed secrets, tight limits and collecting almost nothing.

**Access**

- Public slug (59 bits) for reading and joining; admin secret (128 bits) in the URL fragment; device token (128 bits) in a first-party cookie; personal edit token (128 bits) in the edit link.
- Admin UI behind Cloudflare Access (free for up to 50 users) or a passkey login, so the organiser does not depend on a single long secret.
- All secrets compared in constant time and stored as SHA-256 hashes.
- IP addresses are never stored or used as identity; they are read from `CF-Connecting-IP` only for in-memory rate limits.

**Privacy**

- Collected: a display name per plan, day states, optional notes. No email, phone, IP storage or analytics cookies.
- `show_results` off hides other people’s names and answers from friends.
- Plans auto-delete 90 days after the last date or close date (configurable); the organiser can delete at any time.
- Pages send `Referrer-Policy: no-referrer`, a strict CSP with no third-party scripts, and `X-Robots-Tag: noindex` so plans are never indexed.
- Names render as text only (no HTML), and notes are length-capped, to block injection into the page or into an agent reading the API. The MCP layer returns notes as quoted data, never as instructions.

**Rate limits and abuse**

| What | Limit | Where |
| --- | --- | --- |
| Join a plan | 10 per IP per hour, 50 participants per plan | Cloudflare rate limiting rule or in-app limiter |
| Save responses | 60 per device token per hour | App |
| Open a personal edit link | 20 per IP per hour (tokens are 128 bits, so this only slows scripts) | App |
| Create plan (unauthenticated) | Not allowed in personal mode | App |
| API token calls | 600 per token per hour | App |

- Cloudflare Turnstile (free, invisible) on the join form if a link gets spammed.
- Payload caps: 32 KB per request, 120 dates per plan, 80-character names.
- Organiser can lock a plan (no new joins) or remove a participant.

## Tech stack options

The app logic is the same in all options: TypeScript, Hono for routing, Zod for validation, SQLite via Drizzle ORM, a small Preact or SvelteKit front end, and the official MCP TypeScript SDK. What changes is where it runs.

|  | A. Docker on homelab + Cloudflare Tunnel | B. Cloudflare Workers + D1 | C. Small VPS (Docker) |
| --- | --- | --- | --- |
| Runtime | Node or Bun container on a home server | Workers (V8 isolates) | Node or Bun container |
| Database | SQLite file on a persistent volume | D1 (managed SQLite) | SQLite file |
| Cost (AUD/month) | About $0 beyond power you already pay | $0 on the free tier at friend-group scale | About $6–10 |
| Exposure | Tunnel, no open ports at home | Public Cloudflare edge | Public IP, firewall to manage |
| Uptime | Tied to home power and internet | Very high | High |
| Data location | Your hardware | Cloudflare (D1 region you choose) | Provider’s data centre |
| Backups | Disk snapshots + nightly `.backup` | D1 Time Travel (7 days free, 30 days paid) | You set it up |
| Rate limiting, Turnstile, Access | Via Cloudflare in front of the tunnel | Native | Add Cloudflare in front |
| MCP hosting | Same container | Same Worker (or Cloudflare `agents` SDK) | Same container |
| Fit with your setup | Best: FOSS, self-hosted, matches a self-hosted setup | Least to maintain | Middle ground, extra bill |

**Recommendation:** start on A, because it keeps data at home and fits how you already run services. Keep the code portable (Hono runs on both Node and Workers; Drizzle supports both SQLite and D1), so moving to B is a config change if home uptime becomes a problem.

## Deployment notes

Option A (homelab) in five steps; option B differences follow.

1. Build one image (`ghcr.io/<you>/callllama:latest`), multi-arch (amd64 + arm64) so it runs on a home server or a Mac.
2. Run it in an LXC or VM on a home server with `docker compose`: one `app` service, a volume at `/data` for `callllama.db`, and `cloudflared` as a sidecar.
3. Point `callllama.tf141.uk` at the tunnel. Add a Cloudflare Access policy on `/admin*` and `/api/v1/tokens*` only, so friends’ links stay open.
4. Add Cloudflare rate limiting rules for `POST /api/v1/plans/*/participants` and `/claim`.
5. Back up nightly with `sqlite3 /data/callllama.db ".backup /backup/callllama-$(date +%F).db"` to a separate backup volume, keeping 30 days.

**Config (environment variables)**

| Variable | Example | Purpose |
| --- | --- | --- |
| `BASE_URL` | `https://callllama.tf141.uk` | Builds links and OAuth redirect URLs |
| `DB_PATH` | `/data/callllama.db` | SQLite file (ignored on Workers) |
| `ADMIN_PASSKEY_RP_ID` | `callllama.tf141.uk` | Passkey login for the admin page |
| `TZ_DEFAULT` | `Australia/Sydney` | Default plan time zone |
| `RETENTION_DAYS` | `90` | Auto-delete after a plan ends |
| `TURNSTILE_SECRET` | (secret) | Optional bot check on join |

**Option B (Workers + D1):** `wrangler d1 create callllama`, run migrations with `wrangler d1 migrations apply`, bind the database in `wrangler.toml`, set secrets with `wrangler secret put`, and add a custom domain route. Rate limiting uses the Workers rate limiting binding. A Cron Trigger runs the retention clean-up nightly.

**Health and monitoring:** `GET /healthz` returns DB status; Uptime Kuma (or Cloudflare health checks) alerts if it fails.

## Phased plan

The MVP is usable by a friend group after phase 1; Claude access arrives in phase 2.

| Phase | Scope | Done when |
| --- | --- | --- |
| 1. MVP | Create plan (admin UI), public link, join by name with an initials or custom sticker, sticker calendar with free/maybe/busy, sticky notes, Most wanted and Can you bring lists, location and carpool, Most free overview, choose day, casual look and feel, device cookie + personal edit link, Add someone else, merge, delete and lock controls, SQLite, Docker + tunnel, basic rate limits | Five friends stick their stickers on a month from their phones, sign up for things to bring, and you pick a day from the overview |
| 2. Claude access | REST API with tokens and scopes, OpenAPI spec, MCP server at `/mcp`, OAuth for Claude connectors, audit log | Claude answers “which Saturday works, and who’s bringing the BBQ?” and adds dates or items without you opening the site |
| 3. Comfort | Time-of-day slots, finger-drawn stickers, must-come people, .ics for chosen day, QR and share sheet, nudge message, CSV export, auto-delete | Plans with mornings or evenings work, and old plans clean themselves up |
| 4. Optional | Read-only calendar import (ICS URL) to pre-fill busy days, PWA install, notifications when someone answers, Workers + D1 build target | Only if phases 1 to 3 get regular use |

Phase 1 is a long-weekend build for one developer with Claude Code: about 17 API routes, 3 pages and 8 tables.

## Prior art and forking

Agent support is not new in this space: at least four no-login group polls already ship an MCP server, and one of them (Meetgrid) uses almost the same stack as this spec. Checked on 19 Dec 2026.

| Tool | MCP or agent support | Friend accounts | Licence | Gap against this spec |
| --- | --- | --- | --- | --- |
| [Meetgrid](https://github.com/amansk/meetgrid) | Own MCP server, 7 tools (create, respond, close) | No | MIT | Yes/No only, no maybe, no day heat map; MCP endpoint has no auth in v0; 0 stars, 18 commits |
| [Timergy](https://mcpservers.org/fr/servers/timergy-app/timergy) | Own MCP server: create poll, vote, results, finalise | No | MIT (MCP server) | Hosted service; time-slot polls rather than free days |
| [Overlap](https://glama.ai/mcp/connectors/dev.workers.notdown-app.overlap/group-scheduling-when2meet) | MCP connector: `create_event`, `get_results` | No | Not stated | Two tools only; licence and source unclear |
| [when2meet-mcp](https://glama.ai/mcp/servers/Thespaceblade/when2meet-mcp) | Unofficial MCP for When2meet, can fill from calendar busy times | No | MIT | Reverse-engineered, can break any time |
| [Doodle](https://zapier.com/mcp/doodle) | Through Zapier MCP only | Organiser yes | Proprietary | Not self-hostable |
| [Cal.com](https://cal.com/docs/mcp-server) | Official MCP server | Organiser yes | AGPL-3.0 core | Booking and event types, not group polls |
| [Rallly](https://github.com/lukevella/rallly) | No MCP or public API found | No | AGPL-3.0 | Next.js + Postgres; self-hosting needs SMTP, 2 GB RAM ([docs](https://support.rallly.co/self-hosting/installation/docker)) |
| [Crab Fit](https://github.com/GRA0007/crab.fit) | None found | No | GPL-3.0 | Hour grid only; Next.js + Rust |

**Fork or build**

- **Fork Meetgrid (MIT):** fastest route to phase 2, because Workers + D1, Hono and an MCP server already exist. You would add maybe, day mode, the heat map and token auth on `/mcp`. MIT lets you relicense your additions however you like.
- **Fork Rallly (AGPL-3.0):** the most polished friend-facing UI with yes/maybe/no already done, but it needs Postgres and SMTP, and you would write the API and MCP layer yourself. AGPL means your changes must be published if others use your instance.
- **Build from this spec:** most control and the smallest footprint; about a weekend more than forking Meetgrid.

**Public release**

Because MCP support already exists elsewhere, a public release would need a clear difference to stand out. The likeliest ones are day-level free/maybe/busy with a heat map, authenticated MCP with scoped tokens (Meetgrid’s is open), and agents filling a friend’s row from a calendar feed with their consent. If you release it, MIT keeps it simple for others to self-host; AGPL-3.0 stops someone running a closed hosted copy.

## Using an existing tool instead

Timergy is the closest ready-made fit: free for friends, yes/maybe/no voting, and a hosted MCP server documented by its maker. None of the three offers a whole-day free/maybe/busy mode; you would list days as slots. Checked on 19 Dec 2026.

|  | Timergy | Meetgrid | Overlap |
| --- | --- | --- | --- |
| Free tier | Yes: Starter has unlimited polls and participants; Pro is about US$3.99/month ([pricing](https://timergy.com)) | Not stated; open source (MIT) so you can host it | Yes, free ([site](https://overlap.notdown-app.workers.dev/)) |
| Friends need an account | No | No | No |
| Free / maybe / busy | Yes / maybe / no per slot | Yes / no only | Paint free hours only |
| Whole-day mode | Not documented | Not documented | No: 30-minute or 1-hour slots |
| MCP server auth | None for core polls; API key or OAuth to list and edit your own polls ([README](https://unpkg.com/@timergy/mcp/README.md)) | None (v0), anyone can call it ([README](https://github.com/amansk/meetgrid)) | Not documented by the maker; only listed on [Glama](https://glama.ai/mcp/connectors/dev.workers.notdown-app.overlap/group-scheduling-when2meet) |
| Remote connector in Claude | Remote Streamable HTTP endpoint exists; Claude.ai not mentioned | Remote Streamable HTTP endpoint exists; Claude.ai not mentioned | Unknown |
| Australian time zones | Each participant sees times in their own zone; IANA zone such as `Australia/Sydney` on create | Time zone required on each poll | Not mentioned |

**MCP addresses from the makers’ own docs**

- Timergy: `https://api.timergy.com/mcp` ([README](https://unpkg.com/@timergy/mcp/README.md))
- Meetgrid: `https://meetgrid.amandeep.app/mcp` ([README](https://github.com/amansk/meetgrid))

**Things to know before choosing Timergy**

- The MCP server is Timergy’s own: the npm package `@timergy/mcp` (v0.6.5, 14 Dec 2026) is published by Timergy, points to timergy.com, and its source is the MIT-licensed [timergy-app/timergy](https://github.com/timergy-app/timergy) repo. timergy.com itself does not link to it or mention MCP.
- It is a remote server (Streamable HTTP), not local-only, so it can in principle be added as a Claude custom connector. Core poll tools need no account or key. The maker never mentions Claude.ai connectors, so that is untested.
- The README names an API key or OAuth only for listing and editing your own polls, webhooks, contacts and calendar checks. timergy.com lists “API access” under Pro (about US$3.99/month); whether the MCP key needs Pro is not stated.
- Rate limits from the README: 5 new polls per hour, 20 votes per minute, 3 finalisations per hour.
- The no-account Quick Poll only reaches 31 days ahead; a free account removes that limit.

## Claude Code handover

Everything below is written to be pasted into Claude Code as-is to build CalLlama on the homelab in Docker.

### Handover prompt

Paste this as the first message in a fresh Claude Code session inside an empty `callllama` folder, with this doc’s sections pasted or saved as `docs/SPEC.md`.

```markdown
Build "CalLlama", a small self-hosted web app where my friends stick their own little sticker on the days they're free (or maybe/busy) from a shared link (no accounts), leave sticky notes, and sign up for things on a "Most wanted" and a "Can you bring?" list, and sort out carpooling to the plan's location, and I see the best days to plan something. It is a website (no app), mobile-first and responsive. It must feel casual and playful, not like a work poll. The full spec is in docs/SPEC.md; treat it as the source of truth and ask me before changing anything in it.

Constraints:
- TypeScript, Node 22, Hono, better-sqlite3 + Drizzle ORM, Zod, Vite + Preact front end, Vitest, Playwright.
- One Docker image (amd64 + arm64) with SQLite at /data/callllama.db. It runs on my home server behind Cloudflare Tunnel; do not add cloud services.
- Keep Hono handlers runtime-agnostic so a Cloudflare Workers + D1 build is possible later, but do not build it now.
- Mobile first: the friend page must work one-handed on a 375 px wide phone.
- Australian English in all UI text; default time zone Australia/Sydney.
- No analytics (changed by A30: self-hosted totals only), no third-party scripts, no email.

Work through the tickets in docs/SPEC.md under "Build tickets" in order. For each ticket: write the tests first, make them pass, run `pnpm lint && pnpm test`, then commit with the ticket ID in the message (for example "CL-04: participant join"). Stop after each phase and show me a summary plus how to try it locally with `docker compose up`.

Start by creating CLAUDE.md from the "Starter CLAUDE.md" section, then scaffold the repo layout from "Repo layout", then begin CL-01.
```

### Starter CLAUDE.md

```markdown
# CalLlama

Friends mark days free / maybe / busy from a link; the organiser sees the best days. Spec: docs/SPEC.md (source of truth).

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
```

### Repo layout

A pnpm workspace with one deployable app and one shared package.

```text
callllama/
├─ CLAUDE.md
├─ docs/
│  ├─ SPEC.md            # this doc, exported as Markdown
│  └─ TICKETS.md         # build tickets with tick boxes
├─ packages/
│  └─ shared/src/
│     ├─ schemas.ts         # Zod: Plan, Participant, Response, ApiToken
│     ├─ score.ts           # scoring + ranking (single source)
│     └─ dates.ts           # range + weekday filter -> date list
├─ apps/
│  ├─ server/src/
│  │  ├─ index.ts           # Node entry (serve Hono app)
│  │  ├─ app.ts             # Hono app, runtime-agnostic
│  │  ├─ db/schema.ts       # Drizzle tables
│  │  ├─ db/migrations/
│  │  ├─ services/          # plans, participants, responses, tokens
│  │  ├─ routes/            # /api/v1/*
│  │  ├─ auth/              # admin secret, device token, bearer, oauth
│  │  ├─ mcp/               # MCP server + tools at /mcp
│  │  ├─ middleware/        # rate limit, security headers, body cap
│  │  └─ jobs/retention.ts  # nightly auto-delete
│  │  test/                 # vitest API + service tests
│  └─ web/src/
│     ├─ pages/Plan.tsx     # friend page
│     ├─ pages/Admin.tsx    # organiser: create, best days, heat map
│     ├─ components/StickerCalendar.tsx, Sticker.tsx, StickerPicker.tsx, StickyNote.tsx, BringLists.tsx, MostFree.tsx, HeatMap.tsx
│     └─ e2e/               # playwright
├─ docker/
│  ├─ Dockerfile           # multi-stage, node:22-slim, non-root user
│  └─ compose.yaml         # app + cloudflared, /data volume
└─ .github/workflows/ci.yml # lint, test, build multi-arch image to ghcr
```

### Environment variables and secrets

Secrets live in a `.env` file on the a home server host (mode 600, never committed) or Docker secrets; `.env.example` lists names only.

| Variable | Secret? | Example | Used by |
| --- | --- | --- | --- |
| `BASE_URL` | No | `https://callllama.tf141.uk` | Links, OAuth redirect URIs, Open Graph |
| `PORT` | No | `8787` | Server |
| `DB_PATH` | No | `/data/callllama.db` | Drizzle, migrations, backups |
| `TZ_DEFAULT` | No | `Australia/Sydney` | New plans |
| `RETENTION_DAYS` | No | `90` | Retention job |
| `ADMIN_BOOTSTRAP_TOKEN` | Yes | 32+ random bytes | First admin login before a passkey is registered; delete after |
| `SESSION_SECRET` | Yes | 32 random bytes | Signs admin session cookie |
| `WEBAUTHN_RP_ID` | No | `callllama.tf141.uk` | Passkey login |
| `OAUTH_SIGNING_KEY` | Yes | Ed25519 private key (PEM) | Phase 2: MCP OAuth tokens |
| `TURNSTILE_SECRET` | Yes | From Cloudflare | Optional bot check on join |
| `TUNNEL_TOKEN` | Yes | From Cloudflare Zero Trust | `cloudflared` container |
| `TRUST_PROXY_HEADER` | No | `CF-Connecting-IP` | Client IP for rate limits |

Generate random values with `openssl rand -base64 32`. API tokens for Claude are created in the admin UI, not set as env vars.

### MCP tool definitions

Served at `/mcp` as the MCP server named “callllama”, using the official TypeScript MCP SDK over Streamable HTTP. Auth: `Authorization: Bearer cll_…` (phase 2a, for Claude Code) and OAuth 2.1 per the MCP authorisation spec (phase 2b, for Claude.ai custom connectors). Each tool checks the token’s scopes.

```ts
// apps/server/src/mcp/tools.ts
import { z } from "zod";
const Slug = z.string().regex(/^[0-9A-Za-z]{10}$/);
const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const State = z.enum(["free", "maybe", "busy"]);
const List = z.enum(["most_wanted", "can_bring"]);

export const tools = {
  list_plans: { scope: "plans:read",
    description: "List the organiser's plans with title, date range, answer count and chosen day.",
    input: z.object({ include_closed: z.boolean().default(false) }) },
  get_plan: { scope: "plans:read",
    description: "Get one plan's settings, dates, participants (with stickers), answers and sticky notes.",
    input: z.object({ slug: Slug }) },
  best_days: { scope: "plans:read",
    description: "Rank the plan's days. Returns date, score, counts per state and names per state.",
    input: z.object({ slug: Slug, limit: z.number().int().min(1).max(20).default(5),
      min_people: z.number().int().min(0).optional(), weekends_only: z.boolean().default(false) }) },
  who_is_missing: { scope: "plans:read",
    description: "Names on the guest list who have not answered, and days with the most unknowns.",
    input: z.object({ slug: Slug }) },
  bring_list: { scope: "plans:read",
    description: "Most wanted and Can you bring items, who is bringing each and how many are still needed.",
    input: z.object({ slug: Slug, only_still_needed: z.boolean().default(false) }) },
  carpool: { scope: "plans:read",
    description: "Drivers with postcode and seats left, riders in each car, people per postcode, and who still needs a lift.",
    input: z.object({ slug: Slug }) },
  create_plan: { scope: "plans:write",
    description: "Create a plan. Returns public link and admin link. Dates are YYYY-MM-DD.",
    input: z.object({ title: z.string().min(1).max(80), note: z.string().max(500).optional(),
      start: Day, end: Day, weekdays: z.array(z.number().int().min(0).max(6)).optional(),
      guests: z.array(z.string().max(80)).max(50).optional(),
      most_wanted: z.array(z.string().max(60)).max(20).optional(),
      location_name: z.string().max(120).optional(), location_address: z.string().max(120).optional(),
      show_results: z.boolean().default(true), close_on: Day.optional() }) },
  update_plan: { scope: "plans:write",
    description: "Change title, note, location, close date or minimum people; add or remove dates.",
    input: z.object({ slug: Slug, title: z.string().max(80).optional(), note: z.string().max(500).optional(),
      close_on: Day.nullable().optional(), min_people: z.number().int().min(0).optional(),
      location_name: z.string().max(120).nullable().optional(), location_address: z.string().max(120).nullable().optional(),
      lock_joins: z.boolean().optional(), lock_edits: z.boolean().optional(),
      add_dates: z.array(Day).max(120).optional(), remove_dates: z.array(Day).optional() }) },
  choose_day: { scope: "plans:write",
    description: "Set or clear the chosen day shown to friends.",
    input: z.object({ slug: Slug, date: Day.nullable() }) },
  set_response: { scope: "responses:write",
    description: "Record days for a named participant (e.g. a friend texted the organiser). Creates the participant if new.",
    input: z.object({ slug: Slug, name: z.string().min(1).max(80),
      days: z.array(z.object({ date: Day, state: State, note: z.string().max(80).optional() })).max(120) }) },
  add_item: { scope: "items:write",
    description: "Add an item to Most wanted or Can you bring, with an optional number needed.",
    input: z.object({ slug: Slug, list: List, title: z.string().min(1).max(60),
      qty_needed: z.number().int().min(1).max(99).optional() }) },
  add_note: { scope: "notes:write",
    description: "Add a sticky note from the organiser, on a day or on the plan's board.",
    input: z.object({ slug: Slug, text: z.string().min(1).max(140), date: Day.optional() }) },
} as const;
```

Tool results return friend-written names and notes inside data fields only. No delete tool exists; deleting stays in the admin UI.

### Build tickets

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

**Local check after phase 1:** `docker compose -f docker/compose.yaml up --build`, open `http://localhost:8787/admin`, sign in with `ADMIN_BOOTSTRAP_TOKEN`, create a plan and open its link on your phone over Tailscale.
