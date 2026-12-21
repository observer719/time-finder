export type State = "free" | "maybe" | "busy";
export type Ride = "driving" | "need_lift" | "public_transport" | "own_way" | null;

export interface StickerT { kind: "initials" | "emoji" | "text"; value: string; colour: string; shape?: string }

export interface Person {
  id: string;
  name: string;
  sticker: StickerT;
  ride: Ride;
  seats: number | null;
  postcode: string | null;
  must_come: boolean;
  declined: boolean;
  added_by: string | null;
  added_by_sticker: string | null;
  updated_at: string;
  answered: boolean;
}

export interface Resp { participant_id: string; date: string; state: State; note: string | null; from?: string | null; to?: string | null; updated_at: string }

export interface Day {
  date: string; /** A48: the last day of a run. */ end?: string; score: number; free: number; maybe: number; busy: number; unknown: number;
  must_come_busy: number; meets_min: boolean; shared_window?: { from: string; to: string } | null;
  people?: { free: string[]; maybe: string[]; busy: string[]; unknown: string[] };
}

export interface Note { id: string; participant_id: string | null; date: string | null; text: string; colour: string; created_at: string }

export interface Item {
  id: string; list: "most_wanted" | "can_bring"; title: string; qty_needed: number | null; added_by: string | null; sort: number;
  pledges: { participant_id: string; qty: number }[]; pledged: number; covered: boolean; still_needed: number;
}

export interface Bubble { postcode: string; locality: string; lat: number; lon: number; count: number; driving: number; need_lift: number; people?: { id: string; ride: Ride }[]; distance?: { straight_km: number; road_km: number; drive_min: number } | null }

export interface Carpool {
  drivers: { id: string; postcode: string | null; seats: number; riders: string[]; seats_left: number }[];
  need_lift: { id: string; postcode: string | null; driver_id: string | null }[];
  still_need_lift: string[];
  transport: { public_transport: string[]; public_transport_count: number; own_way_count: number };
  suggestions: { rider_id: string; options: { driver_id: string; km_from_rider: number; detour_km: number | null }[] }[];
  summary: { driving: number; seats_free: number; need_lift: number; public_transport: number; own_way: number };
  map: { bubbles: Bubble[]; destination: { lat: number; lon: number; label: string } | null };
}

export interface PlanView {
  admin: boolean;
  me: { participant_ids: string[]; editable_ids: string[]; signed_in: boolean; name: string | null; saved_ids: string[]; agent: { can_write: boolean } | null };
  plan: {
    slug: string; title: string; note: string | null; location_name: string | null; location_address: string | null;
    location_point: { lat: number; lon: number } | null; location_pinned: boolean; tz: string; today: string; dates: string[];
    w_free: number; w_maybe: number; min_people: number; show_results: boolean;
    features: Record<"transport" | "bring_list" | "board" | "map" | "calendar" | "proposals", boolean>; close_on: string | null; closed: boolean;
    chosen_date: string | null; chosen_end: string | null; length_days: number; start_on: number | null; lock_joins: boolean; lock_edits: boolean; has_password: boolean; preview: string; preview_url: string | null; feed_key: string | null; removed_people: number; guests_waiting: string[]; updated_at: string;
  };
  participants: Person[];
  responses: Resp[];
  proposals: { id: string; date: string; time: string; participant_id: string | null; accepted: boolean }[];
  overview: Day[]; runs: Day[] | null;
  days: Day[];
  notes: Note[];
  items: Item[];
  carpool: Carpool;
  polls: Poll[];
}
export interface Poll {
  id: string; question: string; kind: "single" | "multi" | "rank"; closed: boolean; voters: number; leaders: string[];
  options: { id: string; text: string; votes: number; points: number; average: number | null }[];
  votes: { participant_id: string; choice: string[] }[];
}
