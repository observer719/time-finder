import { auditLog } from "../db/schema";
import type { Services, Actor } from "./context";
import { actorLabel } from "./context";

export function audit(s: Services, planId: string | null, actor: Actor, action: string) {
  s.db.insert(auditLog).values({ planId, actor: actorLabel(actor), action, at: s.now().toISOString() }).run();
}
