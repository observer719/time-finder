import { eq, inArray, sql } from "drizzle-orm";
import { suggestRides } from "@timefinder/shared";
import { distanceBetween } from "./distance";
import { carpoolSeats, participants } from "../db/schema";
import { AppError, forbidden, invalid } from "../lib/errors";
import type { Actor, Services } from "./context";
import { audit } from "./audit";
import { assertFriendCanWrite, type PlanRow, touchPlan } from "./plans";
import { canEdit, getParticipant, type ParticipantRow } from "./participants";
import { lookupPostcode, planPoint } from "./postcodes";

/**
 * Hop in. Called by the rider's device (rider_id optional: defaults to the device's own profile)
 * or by the driver's device offering a ride (rider_id required).
 */
export function hopIn(s: Services, plan: PlanRow, driverId: string, riderId: string | undefined, actor: Actor) {
  assertFriendCanWrite(s, plan, actor);
  const driver = getParticipant(s, plan.id, driverId);
  if (driver.ride !== "driving") throw invalid(`${driver.name} isn't driving`);
  const rider = getParticipant(s, plan.id, riderId ?? actor.deviceParticipantIds[0] ?? "");
  if (rider.id === driver.id) throw invalid("You can't ride in your own car");
  if (!canEdit(actor, rider) && !canEdit(actor, driver)) throw forbidden("That isn't yours to change");
  if (rider.ride === "driving") throw invalid(`${rider.name} is driving their own car`);
  s.db.transaction((tx) => {
    const current = tx.select().from(carpoolSeats).where(eq(carpoolSeats.riderId, rider.id)).get();
    if (current?.driverId === driver.id) return;
    const taken = tx.select({ n: sql<number>`count(*)` }).from(carpoolSeats).where(eq(carpoolSeats.driverId, driver.id)).get()!.n;
    if (taken >= (driver.seats ?? 0)) throw new AppError(409, "car_full", `${driver.name}'s car is full`);
    tx.delete(carpoolSeats).where(eq(carpoolSeats.riderId, rider.id)).run();
    tx.insert(carpoolSeats).values({ riderId: rider.id, driverId: driver.id, createdAt: s.now().toISOString() }).run();
    if (rider.ride !== "need_lift" && rider.postcode) tx.update(participants).set({ ride: "need_lift" }).where(eq(participants.id, rider.id)).run();
  });
  touchPlan(s, plan.id);
  audit(s, plan.id, actor, "carpool.hop_in");
}

export function leaveCar(s: Services, plan: PlanRow, driverId: string, riderId: string, actor: Actor) {
  const driver = getParticipant(s, plan.id, driverId);
  const rider = getParticipant(s, plan.id, riderId);
  if (!canEdit(actor, rider) && !canEdit(actor, driver)) throw forbidden("That isn't yours to change");
  if (!actor.admin) assertFriendCanWrite(s, plan, actor);
  s.db.delete(carpoolSeats).where(sql`${carpoolSeats.riderId} = ${rider.id} AND ${carpoolSeats.driverId} = ${driver.id}`).run();
  touchPlan(s, plan.id);
  audit(s, plan.id, actor, "carpool.leave");
}

export function carpoolView(s: Services, plan: PlanRow, people: ParticipantRow[], withPeople: boolean) {
  const ids = people.map((p) => p.id);
  const seats = ids.length ? s.db.select().from(carpoolSeats).where(inArray(carpoolSeats.driverId, ids)).all() : [];
  const drivers = people
    .filter((p) => p.ride === "driving")
    .map((p) => {
      const riders = seats.filter((x) => x.driverId === p.id).map((x) => x.riderId);
      return { id: p.id, postcode: p.postcode, seats: p.seats ?? 0, riders, seats_left: Math.max(0, (p.seats ?? 0) - riders.length) };
    });
  const seated = new Map(seats.map((x) => [x.riderId, x.driverId]));
  const needLift = people.filter((p) => p.ride === "need_lift").map((p) => ({ id: p.id, postcode: p.postcode, driver_id: seated.get(p.id) ?? null }));

  const groups = new Map<string, ParticipantRow[]>();
  for (const p of people) {
    if (!p.postcode || (p.ride !== "driving" && p.ride !== "need_lift")) continue;
    groups.set(p.postcode, [...(groups.get(p.postcode) ?? []), p]);
  }
  const dest = planPoint(s, plan);
  const bubbles = [...groups.entries()]
    .map(([postcode, ps]) => {
      const c = lookupPostcode(s, postcode);
      if (!c) return null;
      return {
        postcode, locality: c.locality, lat: c.lat, lon: c.lon, count: ps.length,
        driving: ps.filter((p) => p.ride === "driving").length,
        need_lift: ps.filter((p) => p.ride === "need_lift").length,
        people: withPeople ? ps.map((p) => ({ id: p.id, ride: p.ride })) : undefined,
        distance: dest ? distanceBetween(c, dest) : null,
      };
    })
    .filter((b): b is NonNullable<typeof b> => !!b)
    .sort((a, b) => b.count - a.count || a.postcode.localeCompare(b.postcode));
  // A25: nearest-driver hints for riders still without a seat, plus a one-line summary.
  const at = (pc: string | null) => (pc ? lookupPostcode(s, pc) : null);
  const suggestions = suggestRides(
    needLift.filter((n) => !n.driver_id).map((n) => ({ id: n.id, at: at(n.postcode) })),
    drivers.map((d) => ({ id: d.id, at: at(d.postcode), seats_left: d.seats_left })),
    dest,
  );
  const summary = {
    driving: drivers.length,
    seats_free: drivers.reduce((n, d) => n + d.seats_left, 0),
    need_lift: needLift.filter((n) => !n.driver_id).length,
    public_transport: people.filter((p) => p.ride === "public_transport").length,
    own_way: people.filter((p) => p.ride === "own_way").length,
  };
  return {
    drivers,
    suggestions,
    summary,
    need_lift: needLift,
    still_need_lift: needLift.filter((n) => !n.driver_id).map((n) => n.id),
    // A14: everyone not in the carpool. "Own way" is a quiet opt-out, so others only see a count.
    transport: {
      public_transport: withPeople ? people.filter((p) => p.ride === "public_transport").map((p) => p.id) : [],
      public_transport_count: people.filter((p) => p.ride === "public_transport").length,
      own_way_count: people.filter((p) => p.ride === "own_way").length,
    },
    map: { bubbles, destination: dest ? { lat: dest.lat, lon: dest.lon, label: plan.locationName ?? dest.locality } : null },
  };
}
