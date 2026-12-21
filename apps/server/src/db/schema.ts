import { blob, sqliteTable, text, integer, real, primaryKey, index, uniqueIndex, check } from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";

const now = sql`(strftime('%Y-%m-%dT%H:%M:%fZ','now'))`;

export const plans = sqliteTable(
  "plans",
  {
    id: text("id").primaryKey(),
    slug: text("slug").notNull().unique(),
    adminSecretHash: text("admin_secret_hash").notNull(),
    title: text("title").notNull(),
    note: text("note"),
    locationName: text("location_name"),
    locationAddress: text("location_address"),
    // A31: the exact spot the organiser chose. Null means it's guessed from the words above.
    locationLat: real("location_lat"),
    locationLon: real("location_lon"),
    tz: text("tz").notNull().default("Australia/Sydney"),
    granularity: text("granularity", { enum: ["day", "slot"] }).notNull().default("day"),
    wFree: real("w_free").notNull().default(1),
    wMaybe: real("w_maybe").notNull().default(0.5),
    minPeople: integer("min_people").notNull().default(0),
    showResults: integer("show_results", { mode: "boolean" }).notNull().default(true),
    closeAt: text("close_at"),
    chosenDate: text("chosen_date"),
    lockJoins: integer("lock_joins", { mode: "boolean" }).notNull().default(false),
    lockEdits: integer("lock_edits", { mode: "boolean" }).notNull().default(false),
    // A48: days in a row the event takes, and the weekday it must start on (0 = Sunday, null = any).
    lengthDays: integer("length_days").notNull().default(1),
    startOn: integer("start_on"),
    // A47: which link preview picture, a PREVIEW_PICTURES key or "own" (see plan_pictures).
    preview: text("preview").notNull().default("sun"),
    guests: text("guests"), // JSON array of names for the optional guest list
    // A11: the free account that made this plan (null = made by the site organiser).
    // A13: JSON of switched-off parts, e.g. {"transport":false}. Missing keys mean on.
    features: text("features"),
    // A37: null means no password. The version goes up with every change, which ends earlier unlocks.
    passwordHash: text("password_hash"),
    passwordVersion: integer("password_version").notNull().default(0),
    passwordForAll: integer("password_for_all", { mode: "boolean" }).notNull().default(false),
    ownerAccountId: text("owner_account_id").references(() => accounts.id, { onDelete: "cascade" }),
    createdAt: text("created_at").notNull().default(now),
    updatedAt: text("updated_at").notNull().default(now),
  },
  (t) => [
    check("plans_title_len", sql`length(${t.title}) <= 80`),
    check("plans_note_len", sql`${t.note} IS NULL OR length(${t.note}) <= 500`),
    check("plans_loc_len", sql`(${t.locationName} IS NULL OR length(${t.locationName}) <= 120) AND (${t.locationAddress} IS NULL OR length(${t.locationAddress}) <= 120)`),
  ],
);

/** A37: devices ("d:" and a token hash) and accounts ("a:" and an id) the organiser has removed. `person` groups one person's. */
export const planBlocks = sqliteTable(
  "plan_blocks",
  {
    planId: text("plan_id").notNull().references(() => plans.id, { onDelete: "cascade" }),
    who: text("who").notNull(),
    person: text("person").notNull(),
  },
  (t) => [primaryKey({ columns: [t.planId, t.who] })],
);

export const planDates = sqliteTable(
  "plan_dates",
  {
    planId: text("plan_id").notNull().references(() => plans.id, { onDelete: "cascade" }),
    date: text("date").notNull(),
  },
  (t) => [primaryKey({ columns: [t.planId, t.date] })],
);

export const participants = sqliteTable(
  "participants",
  {
    id: text("id").primaryKey(),
    planId: text("plan_id").notNull().references(() => plans.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    stickerKind: text("sticker_kind", { enum: ["initials", "emoji", "text"] }).notNull().default("initials"),
    stickerValue: text("sticker_value").notNull(),
    stickerColour: text("sticker_colour").notNull(),
    // A15: shape as well as colour, so everyone on a plan looks different.
    stickerShape: text("sticker_shape").notNull().default("circle"),
    ride: text("ride", { enum: ["driving", "need_lift", "public_transport", "own_way"] }),
    seats: integer("seats"),
    postcode: text("postcode"),
    // JSON array of SHA-256 hashes: one per device signed in to this profile.
    deviceTokenHashes: text("device_token_hashes").notNull().default("[]"),
    editTokenHash: text("edit_token_hash").notNull(),
    addedBy: text("added_by"),
    mustCome: integer("must_come", { mode: "boolean" }).notNull().default(false),
    // "Can't make it" (A10): declined the whole plan. Their days are stored as busy.
    declined: integer("declined", { mode: "boolean" }).notNull().default(false),
    // A11: the free account this spot was saved to, so it follows them to other devices.
    accountId: text("account_id").references(() => accounts.id, { onDelete: "set null" }),
    createdAt: text("created_at").notNull().default(now),
    updatedAt: text("updated_at").notNull().default(now),
  },
  (t) => [
    uniqueIndex("participants_plan_name").on(t.planId, sql`lower(${t.name})`),
    check("participants_name_len", sql`length(${t.name}) <= 80`),
    check("participants_seats", sql`${t.seats} IS NULL OR (${t.seats} BETWEEN 1 AND 7)`),
    check("participants_postcode", sql`${t.postcode} IS NULL OR (length(${t.postcode}) = 4 AND ${t.postcode} GLOB '[0-9][0-9][0-9][0-9]')`),
  ],
);

export const responses = sqliteTable(
  "responses",
  {
    participantId: text("participant_id").notNull().references(() => participants.id, { onDelete: "cascade" }),
    date: text("date").notNull(),
    slot: text("slot"),
    state: text("state", { enum: ["free", "maybe", "busy"] }).notNull(),
    note: text("note"),
    // A12: optional time window on a free/maybe day, 'HH:MM' 24-hour. Both null = all day;
    // from only = after; to only = before; both = between.
    fromTime: text("from_time"),
    toTime: text("to_time"),
    updatedAt: text("updated_at").notNull().default(now),
  },
  (t) => [
    primaryKey({ columns: [t.participantId, t.date, t.slot] }),
    check("responses_state", sql`${t.state} IN ('free','maybe','busy')`),
    check("responses_note_len", sql`${t.note} IS NULL OR length(${t.note}) <= 80`),
  ],
);

export const notes = sqliteTable(
  "notes",
  {
    id: text("id").primaryKey(),
    planId: text("plan_id").notNull().references(() => plans.id, { onDelete: "cascade" }),
    participantId: text("participant_id").references(() => participants.id, { onDelete: "cascade" }),
    date: text("date"),
    text: text("text").notNull(),
    colour: text("colour").notNull().default("yellow"),
    createdAt: text("created_at").notNull().default(now),
  },
  (t) => [index("notes_plan").on(t.planId), check("notes_text_len", sql`length(${t.text}) <= 140`)],
);

export const items = sqliteTable(
  "items",
  {
    id: text("id").primaryKey(),
    planId: text("plan_id").notNull().references(() => plans.id, { onDelete: "cascade" }),
    list: text("list", { enum: ["most_wanted", "can_bring"] }).notNull(),
    title: text("title").notNull(),
    qtyNeeded: integer("qty_needed"),
    addedBy: text("added_by").references(() => participants.id, { onDelete: "set null" }),
    sort: integer("sort").notNull().default(0),
    createdAt: text("created_at").notNull().default(now),
  },
  (t) => [index("items_plan").on(t.planId), check("items_title_len", sql`length(${t.title}) <= 60`)],
);

export const itemPledges = sqliteTable(
  "item_pledges",
  {
    itemId: text("item_id").notNull().references(() => items.id, { onDelete: "cascade" }),
    participantId: text("participant_id").notNull().references(() => participants.id, { onDelete: "cascade" }),
    qty: integer("qty").notNull().default(1),
    createdAt: text("created_at").notNull().default(now),
  },
  (t) => [primaryKey({ columns: [t.itemId, t.participantId] })],
);

export const carpoolSeats = sqliteTable("carpool_seats", {
  riderId: text("rider_id").primaryKey().references(() => participants.id, { onDelete: "cascade" }),
  driverId: text("driver_id").notNull().references(() => participants.id, { onDelete: "cascade" }),
  createdAt: text("created_at").notNull().default(now),
});

export const apiTokens = sqliteTable("api_tokens", {
  id: text("id").primaryKey(),
  tokenHash: text("token_hash").notNull().unique(),
  prefix: text("prefix").notNull(),
  label: text("label").notNull(),
  scopes: text("scopes").notNull(), // space-separated
  planId: text("plan_id").references(() => plans.id, { onDelete: "cascade" }),
  // A38: a personal agent link belongs to an account instead of a plan.
  accountId: text("account_id").references(() => accounts.id, { onDelete: "cascade" }),
  lastUsedAt: text("last_used_at"),
  expiresAt: text("expires_at"),
  revokedAt: text("revoked_at"),
  createdAt: text("created_at").notNull().default(now),
});

/** A38: what an account's own AI agent may do on one plan. No row means read only. */
export const agentAccess = sqliteTable(
  "agent_access",
  {
    accountId: text("account_id").notNull().references(() => accounts.id, { onDelete: "cascade" }),
    planId: text("plan_id").notNull().references(() => plans.id, { onDelete: "cascade" }),
    canWrite: integer("can_write", { mode: "boolean" }).notNull().default(false),
    // The password version the agent last entered, like the cookie a browser keeps (A37).
    unlockedVersion: integer("unlocked_version"),
  },
  (t) => [primaryKey({ columns: [t.accountId, t.planId] })],
);

export const auditLog = sqliteTable(
  "audit_log",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    planId: text("plan_id"),
    actor: text("actor").notNull(),
    action: text("action").notNull(),
    at: text("at").notNull().default(now),
  },
  (t) => [index("audit_plan").on(t.planId)],
);

export const postcodeCentroids = sqliteTable("postcode_centroids", {
  postcode: text("postcode").primaryKey(),
  locality: text("locality").notNull(),
  state: text("state").notNull(),
  lat: real("lat").notNull(),
  lon: real("lon").notNull(),
});

/** Organiser passkeys (WebAuthn). Public keys only; nothing secret is stored. */
export const adminPasskeys = sqliteTable("admin_passkeys", {
  id: text("id").primaryKey(), // credential id (base64url)
  publicKey: text("public_key").notNull(), // base64url COSE key
  counter: integer("counter").notNull().default(0),
  transports: text("transports"), // JSON array
  label: text("label").notNull(),
  lastUsedAt: text("last_used_at"),
  createdAt: text("created_at").notNull().default(now),
});

/** A11: free accounts. Passkey only, no password. Email is optional and never shown to others. */
export const accounts = sqliteTable("accounts", {
  id: text("id").primaryKey(),
  displayName: text("display_name").notNull(),
  email: text("email"),
  createdAt: text("created_at").notNull().default(now),
  // A33: the account is deleted 2 years after this. Null (made before A33) counts from createdAt.
  lastLoginAt: text("last_login_at"),
  // A41: the avatar used when this account joins an event. Null means initials.
  preferredSticker: text("preferred_sticker", { mode: "json" }).$type<import("@timefinder/shared").Sticker>(),
  // A43: set only by dist/admin-grant.js on the server, never by a route, page or AI tool.
  isAdmin: integer("is_admin", { mode: "boolean" }).notNull().default(false),
  keepForever: integer("keep_forever", { mode: "boolean" }).notNull().default(false),
});

export const accountPasskeys = sqliteTable(
  "account_passkeys",
  {
    id: text("id").primaryKey(), // credential id (base64url)
    accountId: text("account_id").notNull().references(() => accounts.id, { onDelete: "cascade" }),
    publicKey: text("public_key").notNull(),
    counter: integer("counter").notNull().default(0),
    transports: text("transports"),
    label: text("label").notNull(),
    lastUsedAt: text("last_used_at"),
    createdAt: text("created_at").notNull().default(now),
  },
  (t) => [index("account_passkeys_account").on(t.accountId)],
);

/** Analytics totals (A30). No people, plans, addresses or cities, by design: a test checks these columns. */
export const dailyGeo = sqliteTable(
  "daily_geo",
  {
    day: text("day").notNull(),
    country: text("country").notNull(),
    region: text("region").notNull(),
    kind: text("kind", { enum: ["visit", "join", "plan_created"] }).notNull(),
    count: integer("count").notNull(),
  },
  (t) => [primaryKey({ columns: [t.day, t.country, t.region, t.kind] })],
);

/** How busy the server was, by hour, kept 30 days. Metrics named max_ hold the highest value, the rest add up. */
export const hourlyLoad = sqliteTable(
  "hourly_load",
  { hour: text("hour").notNull(), metric: text("metric").notNull(), count: integer("count").notNull() },
  (t) => [primaryKey({ columns: [t.hour, t.metric] })],
);

/** A40: polls. A vote's choice is a JSON list of option ids, favourite first for ranked polls. */
export const polls = sqliteTable(
  "polls",
  {
    id: text("id").primaryKey(),
    planId: text("plan_id").notNull().references(() => plans.id, { onDelete: "cascade" }),
    question: text("question").notNull(),
    kind: text("kind", { enum: ["single", "multi", "rank"] }).notNull(),
    position: integer("position").notNull().default(0),
    closedAt: text("closed_at"),
    createdAt: text("created_at").notNull().default(now),
  },
  (t) => [index("polls_plan").on(t.planId)],
);

export const pollOptions = sqliteTable(
  "poll_options",
  {
    id: text("id").primaryKey(),
    pollId: text("poll_id").notNull().references(() => polls.id, { onDelete: "cascade" }),
    text: text("text").notNull(),
    position: integer("position").notNull().default(0),
  },
  (t) => [index("poll_options_poll").on(t.pollId)],
);

export const pollVotes = sqliteTable(
  "poll_votes",
  {
    pollId: text("poll_id").notNull().references(() => polls.id, { onDelete: "cascade" }),
    participantId: text("participant_id").notNull().references(() => participants.id, { onDelete: "cascade" }),
    choice: text("choice").notNull(),
    updatedAt: text("updated_at").notNull().default(now),
  },
  (t) => [primaryKey({ columns: [t.pollId, t.participantId] })],
);

/** A47: the organiser's own link preview picture, one per event. Cleaned of hidden details before it's stored. */
export const planPictures = sqliteTable("plan_pictures", {
  id: text("id").primaryKey(),
  planId: text("plan_id").notNull().unique().references(() => plans.id, { onDelete: "cascade" }),
  jpeg: blob("jpeg", { mode: "buffer" }).notNull(),
  createdAt: text("created_at").notNull(),
});

export const proposals = sqliteTable(
  "proposals",
  {
    id: text("id").primaryKey(),
    planId: text("plan_id").notNull().references(() => plans.id, { onDelete: "cascade" }),
    participantId: text("participant_id").notNull().references(() => participants.id, { onDelete: "cascade" }),
    date: text("date").notNull(),
    time: text("time").notNull(),
    accepted: integer("accepted", { mode: "boolean" }).notNull().default(false),
  },
  (t) => [index("proposals_plan").on(t.planId)],
);
