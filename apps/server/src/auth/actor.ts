import type { Context } from "hono";
import { matchesHash } from "../lib/crypto";
import type { Actor, Services } from "../services/context";
import type { PlanRow } from "../services/plans";
import { participantsForDevice } from "../services/participants";
import { hasAdminSession } from "./session";
import { readDeviceToken } from "./device";
import { accountIdFrom } from "./account";
import { and, eq } from "drizzle-orm";
import { participants } from "../db/schema";

/**
 * Resolve who is calling, for a plan-scoped request. Organiser rights: site admin session, the plan's
 * admin secret, or (A11) the free account that owns the plan. Spots: this device's token, plus any
 * spots saved to the signed-in account.
 */
export function resolveActor(c: Context, s: Services, plan: PlanRow | null): Actor {
  const accountId = accountIdFrom(c, s);
  let admin = hasAdminSession(c, s);
  if (!admin && plan) admin = matchesHash(c.req.header("x-admin-secret"), plan.adminSecretHash);
  if (!admin && plan && accountId) admin = plan.ownerAccountId === accountId;
  const deviceToken = plan ? readDeviceToken(c, plan.id) : null;
  let ids = plan ? participantsForDevice(s, plan.id, deviceToken) : [];
  if (plan && accountId) {
    const saved = s.db.select({ id: participants.id }).from(participants)
      .where(and(eq(participants.planId, plan.id), eq(participants.accountId, accountId))).all().map((r) => r.id);
    ids = [...new Set([...ids, ...saved])];
  }
  return { admin, accountId, deviceToken, deviceParticipantIds: ids };
}
