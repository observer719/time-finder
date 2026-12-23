import { z } from "zod";
import { isValidDay, MAX_PLAN_DAYS } from "./dates";
import { STICKER_SHAPES, STICKER_COLOUR_NAMES, NOTE_COLOURS, graphemes, isSingleEmoji, type StickerColour } from "./sticker";

export const LIMITS = {
  name: 80,
  dayNote: 80,
  stickyNote: 140,
  itemTitle: 60,
  planTitle: 80,
  planNote: 500,
  location: 120,
  notesPerPerson: 20,
  itemsPerPlan: 50,
  participantsPerPlan: 50,
  bodyBytes: 32 * 1024,
} as const;

/** Plain text: strip control characters (keeps newlines in long notes), trim. Never rendered as HTML. */
export function cleanText(s: string, keepNewlines = false): string {
  // eslint-disable-next-line no-control-regex
  const re = keepNewlines ? /[\u0000-\u0009\u000b-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g : /[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g;
  return s.replace(re, "").trim();
}

const text = (max: number, min = 0, keepNewlines = false) =>
  z.string().transform((s) => cleanText(s, keepNewlines)).pipe(z.string().min(min).max(max));

export const SLUG_LENGTH = 16;
/** Ready-made link preview pictures (A47). "logo" is the small one; "own" is a picture the organiser uploaded. */
export const PREVIEW_PICTURES = { sun: "When are you free?", beach: "Beach", bbq: "BBQ", dinner: "Dinner", drinks: "Drinks", birthday: "Birthday", games: "Games night", hike: "Hike", roadtrip: "Road trip", logo: "Small logo" } as const;
export const PreviewPicture = z.enum(Object.keys(PREVIEW_PICTURES) as [keyof typeof PREVIEW_PICTURES]);
/** Goes up when the pictures are redrawn, because chat apps keep the old file. */
export const PREVIEW_VERSION = 1;
export const PREVIEW_MAX_BYTES = 300_000;

/** "Beach Day @ Cronulla!" → "beach-day-cronulla". Empty when the name has no plain letters or digits. */
export function slugName(title: string): string {
  const s = title.normalize("NFKD").replace(/[\u0300-\u036f'’]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  if (s.length <= 24) return s;
  const cut = s.slice(0, 25).lastIndexOf("-");
  return cut > 0 ? s.slice(0, cut) : s.slice(0, 24);
}
/**
 * The last part of an event's link (A47). The name in front is decoration: only the random part finds the event, so
 * old links and renamed events keep working. With a password, the link never carries the name.
 */
export const linkName = (p: { slug: string; title: string; locked: boolean }) => [p.locked ? "" : slugName(p.title), p.slug].filter(Boolean).join("-");

export const Slug = z.string().regex(/^[0-9A-Za-z]{10,22}$/);
export const Day = z.string().refine(isValidDay, "Expected a real date as YYYY-MM-DD");
export const State = z.enum(["free", "maybe", "busy"]);
export type State = z.infer<typeof State>;
export const ListName = z.enum(["most_wanted", "can_bring"]);
export type ListName = z.infer<typeof ListName>;
/** How someone gets there (A14). "own_way" is shown to others as "getting there on their own", with no names. */
export const Ride = z.enum(["driving", "need_lift", "public_transport", "own_way"]);
export type Ride = z.infer<typeof Ride>;
export const Postcode = z.string().regex(/^\d{4}$/, "Postcode must be 4 digits");
export const Id = z.string().regex(/^[0-9A-Za-z_-]{6,40}$/);
export const StickerColourS = z.enum(STICKER_COLOUR_NAMES as [StickerColour, ...StickerColour[]]);
export const NoteColourS = z.enum(NOTE_COLOURS);

export const Sticker = z
  .object({
    kind: z.enum(["initials", "emoji", "text"]),
    value: z.string().max(16).optional(),
    colour: StickerColourS.optional(),
    shape: z.enum(STICKER_SHAPES).optional(),
  })
  .superRefine((s, ctx) => {
    if (s.kind === "emoji" && !(s.value && isSingleEmoji(s.value)))
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Pick one emoji", path: ["value"] });
    if (s.kind === "text") {
      const v = cleanText(s.value ?? "");
      const g = graphemes(v);
      if (g.length < 1 || g.length > 2 || g.some((x) => /\p{Extended_Pictographic}/u.test(x)))
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Use one or two characters", path: ["value"] });
    }
  });
export type Sticker = z.infer<typeof Sticker>;

/**
 * A13: parts of the plan page the organiser switches on. Days and "can't make it" are always on.
 * transport = carpool + public transport + own way; bring_list = "Can you bring?" and most-wanted;
 * board = sticky notes; map = postcode map and "How far is it?"; calendar = add/sync to calendar.
 */
export const FEATURES = ["transport", "bring_list", "board", "map", "calendar", "proposals"] as const;
export type Feature = (typeof FEATURES)[number];
export const Features = z.object(Object.fromEntries(FEATURES.map((f) => [f, z.boolean().optional()])) as Record<Feature, z.ZodOptional<z.ZodBoolean>>).strict();
export type Features = Record<Feature, boolean>;
/** The board is off unless a plan turns it on (A28). Nothing in the app shows it for now. */
export const DEFAULT_FEATURES: Features = { transport: true, bring_list: true, board: false, map: true, calendar: true, proposals: true };

/** The exact spot for a plan's place, set by its organiser (A31). */
export const Pin = z.object({ lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) });
export type Pin = z.infer<typeof Pin>;

/** A48: how many days in a row the event takes, and which weekday it has to start on (0 = Sunday, null = any). */
export const MAX_LENGTH_DAYS = 14;
const LengthDays = z.number().int().min(1).max(MAX_LENGTH_DAYS);
const StartOn = z.number().int().min(0).max(6).nullable();

const planCore = {
  length_days: LengthDays.default(1),
  start_on: StartOn.default(null),
  preview: PreviewPicture.optional(),
  features: Features.optional(),
  title: text(LIMITS.planTitle, 1),
  note: text(LIMITS.planNote, 0, true).optional(),
  location_name: text(LIMITS.location).optional(),
  location_address: text(LIMITS.location).optional(),
  location_pin: Pin.nullable().optional(),
  tz: z.string().max(64).optional(),
  show_results: z.boolean().default(true),
  close_on: Day.optional(),
  min_people: z.number().int().min(0).max(LIMITS.participantsPerPlan).default(0),
  w_free: z.number().min(0).max(1).default(1),
  w_maybe: z.number().min(0).max(1).default(0.5),
  guests: z.array(text(LIMITS.name, 1)).max(LIMITS.participantsPerPlan).optional(),
  most_wanted: z.array(text(LIMITS.itemTitle, 1)).max(20).optional(),
};

/** A plan's optional password (A37). Guests share it, so it can be short. */
export const PlanPassword = z.string().trim().min(4, "Use at least 4 characters").max(100, "Use 100 characters or fewer");
export const SetPassword = z.object({ password: PlanPassword.nullable(), ask_everyone: z.boolean().default(false) });
/** Whether someone's own AI agent may change things on a plan (A38). */
export const AgentAccess = z.object({ can_write: z.boolean() });
export const Unlock = z.object({ password: z.string().trim().min(1, "Enter the password").max(100) });

export const CreatePlan = z
  .object({
    ...planCore,
    password: PlanPassword.optional(),
    start: Day.optional(),
    end: Day.optional(),
    weekdays: z.array(z.number().int().min(0).max(6)).max(7).optional(),
    dates: z.array(Day).min(1).max(MAX_PLAN_DAYS).optional(),
  })
  .refine((p) => p.dates || (p.start && p.end), { message: "Give a date range or a list of dates", path: ["dates"] });
export type CreatePlan = z.infer<typeof CreatePlan>;

export const PatchPlan = z.object({
  length_days: LengthDays.optional(),
  start_on: StartOn.optional(),
  preview: PreviewPicture.optional(),
  title: text(LIMITS.planTitle, 1).optional(),
  note: text(LIMITS.planNote, 0, true).nullable().optional(),
  location_name: text(LIMITS.location).nullable().optional(),
  location_address: text(LIMITS.location).nullable().optional(),
  location_pin: Pin.nullable().optional(),
  tz: z.string().max(64).optional(),
  show_results: z.boolean().optional(),
  close_on: Day.nullable().optional(),
  min_people: z.number().int().min(0).max(LIMITS.participantsPerPlan).optional(),
  w_free: z.number().min(0).max(1).optional(),
  w_maybe: z.number().min(0).max(1).optional(),
  chosen_date: Day.nullable().optional(),
  lock_joins: z.boolean().optional(),
  lock_edits: z.boolean().optional(),
  features: Features.optional(),
});
export type PatchPlan = z.infer<typeof PatchPlan>;

export const AddDates = z.object({ dates: z.array(Day).min(1).max(MAX_PLAN_DAYS) });

/** Change the first and last day guests can pick from. Days that would go are only removed once the organiser confirms. */
export const SetDateRange = z
  .object({ start: Day, end: Day, weekdays: z.array(z.number().int().min(0).max(6)).max(7).optional(), confirm: z.boolean().default(false) })
  .refine((r) => r.end >= r.start, { message: "The last day can't be before the first day", path: ["end"] });
export type SetDateRange = z.infer<typeof SetDateRange>;

export const Join = z.object({
  name: text(LIMITS.name, 1),
  sticker: Sticker.optional(),
  on_behalf: z.boolean().default(false),
  /** "Can't make it" (A10): join and decline every day in one go. */
  declined: z.boolean().default(false),
});
export type Join = z.infer<typeof Join>;

export const PatchParticipant = z
  .object({
    name: text(LIMITS.name, 1).optional(),
    sticker: Sticker.optional(),
    ride: Ride.nullable().optional(),
    seats: z.number().int().min(1).max(7).nullable().optional(),
    postcode: Postcode.nullable().optional(),
    must_come: z.boolean().optional(),
    declined: z.boolean().optional(),
  })
  .strict();
export type PatchParticipant = z.infer<typeof PatchParticipant>;

/** 'HH:MM', 24-hour (A12). */
export const Time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Times look like 17:30");
export const ProposeTime = z.object({ participant_id: Id, date: Day, time: Time }).strict();
export const ResponseItem = z
  .object({
    date: Day,
    state: State,
    note: text(LIMITS.dayNote).optional().nullable(),
    /** A12: free/maybe only. Neither = all day, from = after, to = before, both = between. */
    from: Time.optional().nullable(),
    to: Time.optional().nullable(),
  })
  .refine((r) => r.state !== "busy" || (!r.from && !r.to), { message: "Busy days don't take times", path: ["from"] })
  .refine((r) => !r.from || !r.to || r.from < r.to, { message: "The end time has to be after the start time", path: ["to"] });
export const PutResponses = z.array(ResponseItem).max(MAX_PLAN_DAYS);
export type ResponseItem = z.infer<typeof ResponseItem>;

export const AddNote = z.object({
  date: Day.nullable().optional(),
  text: text(LIMITS.stickyNote, 1, true),
  colour: NoteColourS.default("yellow"),
  participant_id: Id.optional(),
});

export const AddItem = z.object({
  title: text(LIMITS.itemTitle, 1),
  qty_needed: z.number().int().min(1).max(99).nullable().optional(),
  list: ListName.default("can_bring"),
  participant_id: Id.optional(),
});

export const PatchItem = z.object({
  title: text(LIMITS.itemTitle, 1).optional(),
  qty_needed: z.number().int().min(1).max(99).nullable().optional(),
  list: ListName.optional(),
  sort: z.number().int().min(0).max(10000).optional(),
});

export const Pledge = z.object({ qty: z.number().int().min(0).max(99), participant_id: Id.optional() });

export const Hop = z.object({ rider_id: Id.optional() });

export const Merge = z.object({
  keep_id: Id,
  merge_id: Id,
  keep_name_from: Id.optional(),
  keep_sticker_from: Id.optional(),
});

export const EditLink = z.object({ rotate: z.boolean().default(false) });

export const AdminLogin = z.object({ token: z.string().min(1).max(512) });

export type ApiError = { code: "not_found" | "forbidden" | "unauthorised" | "plan_closed" | "rate_limited" | "validation_failed" | "conflict" | "locked" | "password_needed" | "wrong_password" | "removed" | "name_taken" | "car_full" | "too_large"; message: string; details?: unknown };

/** POST /plans/:slug/mcp (AMENDMENTS A26). Read-only unless the organiser says otherwise. */
export const EnableAi = z.object({ access: z.enum(["read", "edit"]).default("read") });

/** POST /open (A34): an invite code or link. */
export const OpenCode = z.object({ code: z.string().trim().min(1).max(300) });

/** GET /admin/stats (A30) */
export const StatsQuery = z.object({ days: z.enum(["7", "30"]).default("30") });

// ---- Polls (A40) ----
const PollOption = text(60, 1);
const different = (list: string[]) => new Set(list.map((t) => t.toLowerCase())).size === list.length;
export const CreatePoll = z.object({
  question: text(140, 1),
  kind: z.enum(["single", "multi", "rank"]),
  options: z.array(PollOption).min(2, "Give at least 2 options").max(12, "Use 12 options or fewer").refine(different, "Two options are the same"),
});
export type CreatePoll = z.infer<typeof CreatePoll>;
export const PatchPoll = z.object({
  question: text(140, 1).optional(),
  closed: z.boolean().optional(),
  options: z.array(z.object({ id: Id.optional(), text: PollOption })).min(2, "Give at least 2 options").max(12, "Use 12 options or fewer")
    .refine((l) => different(l.map((o) => o.text)), "Two options are the same")
    .refine((l) => new Set(l.flatMap((o) => (o.id ? [o.id] : []))).size === l.filter((o) => o.id).length, "An option is listed twice").optional(),
});
export type PatchPoll = z.infer<typeof PatchPoll>;
/** Chosen options. For a ranked poll, all of them with the favourite first. Empty takes the vote back. */
export const PollVote = z.object({ participant_id: Id, choice: z.array(Id).max(12) });

/** A41: accounts made before sign-up asked for a name got a made-up one, like "Time Finder 1a2b3c4d". */
export const isMadeUpName = (name: string) => /^Time Finder [0-9a-f]{8}$/.test(name);
