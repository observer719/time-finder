import { and, eq, sql } from "drizzle-orm";
import { LIMITS, type ListName } from "@timefinder/shared";
import { itemPledges, items } from "../db/schema";
import { AppError, forbidden, notFound } from "../lib/errors";
import { newId } from "../lib/crypto";
import type { Actor, Services } from "./context";
import { audit } from "./audit";
import { assertFriendCanWrite, type PlanRow, touchPlan } from "./plans";
import { assertCanEdit, getParticipant } from "./participants";

export type ItemRow = typeof items.$inferSelect;

function getItem(s: Services, plan: PlanRow, id: string): ItemRow {
  const it = s.db.select().from(items).where(and(eq(items.id, id), eq(items.planId, plan.id))).get();
  if (!it) throw notFound("That item's gone");
  return it;
}

export function addItem(
  s: Services,
  plan: PlanRow,
  input: { title: string; qty_needed?: number | null; list: ListName; participant_id?: string },
  actor: Actor,
) {
  assertFriendCanWrite(s, plan, actor);
  let addedBy: string | null = null;
  if (!actor.admin) {
    if (input.list === "most_wanted") throw forbidden("Only the organiser adds to Most wanted. Pop it in Can you bring?");
    addedBy = input.participant_id ?? actor.deviceParticipantIds[0] ?? null;
    if (!addedBy) throw forbidden("Add your name first");
    assertCanEdit(actor, getParticipant(s, plan.id, addedBy));
  }
  const n = s.db.select({ n: sql<number>`count(*)` }).from(items).where(eq(items.planId, plan.id)).get()!.n;
  if (n >= LIMITS.itemsPerPlan) throw new AppError(423, "locked", "This plan has plenty of things on the list already");
  const max = s.db.select({ m: sql<number>`coalesce(max(sort), -1)` }).from(items).where(and(eq(items.planId, plan.id), eq(items.list, input.list))).get()!.m;
  const id = newId();
  s.db.insert(items).values({ id, planId: plan.id, list: input.list, title: input.title, qtyNeeded: input.qty_needed ?? null, addedBy, sort: max + 1, createdAt: s.now().toISOString() }).run();
  touchPlan(s, plan.id);
  audit(s, plan.id, actor, `item.add:${input.list}`);
  return itemsView(s, plan).find((i) => i.id === id)!;
}

export function patchItem(s: Services, plan: PlanRow, id: string, input: { title?: string; qty_needed?: number | null; list?: ListName; sort?: number }, actor: Actor) {
  if (!actor.admin) throw forbidden("Only the organiser can change items");
  getItem(s, plan, id);
  const set: Partial<ItemRow> = {};
  if (input.title !== undefined) set.title = input.title;
  if (input.qty_needed !== undefined) set.qtyNeeded = input.qty_needed;
  if (input.list !== undefined) set.list = input.list;
  if (input.sort !== undefined) set.sort = input.sort;
  if (Object.keys(set).length) s.db.update(items).set(set).where(eq(items.id, id)).run();
  touchPlan(s, plan.id);
  audit(s, plan.id, actor, "item.update");
  return itemsView(s, plan).find((i) => i.id === id)!;
}

export function deleteItem(s: Services, plan: PlanRow, id: string, actor: Actor) {
  const it = getItem(s, plan, id);
  if (!actor.admin) {
    assertFriendCanWrite(s, plan, actor);
    if (!it.addedBy) throw forbidden("Only the organiser can remove that");
    assertCanEdit(actor, getParticipant(s, plan.id, it.addedBy));
    const pledged = s.db.select({ n: sql<number>`count(*)` }).from(itemPledges).where(eq(itemPledges.itemId, id)).get()!.n;
    if (pledged) throw forbidden("Someone's already bringing it, so it stays");
  }
  s.db.delete(items).where(eq(items.id, id)).run();
  touchPlan(s, plan.id);
  audit(s, plan.id, actor, "item.delete");
}

export function pledge(s: Services, plan: PlanRow, id: string, input: { qty: number; participant_id?: string }, actor: Actor) {
  assertFriendCanWrite(s, plan, actor);
  getItem(s, plan, id);
  const who = input.participant_id ?? actor.deviceParticipantIds[0];
  if (!who) throw forbidden("Add your name first");
  assertCanEdit(actor, getParticipant(s, plan.id, who));
  if (input.qty === 0) {
    s.db.delete(itemPledges).where(and(eq(itemPledges.itemId, id), eq(itemPledges.participantId, who))).run();
  } else {
    s.db
      .insert(itemPledges)
      .values({ itemId: id, participantId: who, qty: input.qty, createdAt: s.now().toISOString() })
      .onConflictDoUpdate({ target: [itemPledges.itemId, itemPledges.participantId], set: { qty: input.qty } })
      .run();
  }
  touchPlan(s, plan.id);
  audit(s, plan.id, actor, input.qty ? "item.pledge" : "item.unpledge");
  return itemsView(s, plan).find((i) => i.id === id)!;
}

export function itemsView(s: Services, plan: PlanRow) {
  const rows = s.db.select().from(items).where(eq(items.planId, plan.id)).orderBy(items.list, items.sort, items.createdAt).all();
  const pledges = s.db
    .select({ itemId: itemPledges.itemId, participantId: itemPledges.participantId, qty: itemPledges.qty })
    .from(itemPledges)
    .innerJoin(items, eq(items.id, itemPledges.itemId))
    .where(eq(items.planId, plan.id))
    .orderBy(itemPledges.createdAt)
    .all();
  return rows.map((it) => {
    const ps = pledges.filter((p) => p.itemId === it.id).map((p) => ({ participant_id: p.participantId, qty: p.qty }));
    const pledged = ps.reduce((sum, p) => sum + p.qty, 0);
    const covered = it.qtyNeeded == null ? pledged > 0 : pledged >= it.qtyNeeded;
    return {
      id: it.id, list: it.list, title: it.title, qty_needed: it.qtyNeeded, added_by: it.addedBy, sort: it.sort,
      pledges: ps, pledged, covered, still_needed: it.qtyNeeded == null ? (covered ? 0 : 1) : Math.max(0, it.qtyNeeded - pledged),
    };
  });
}
