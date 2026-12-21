import { eq } from "drizzle-orm";
import type { DB } from "../db/client";
import { accounts } from "../db/schema";

/** A43: makes one account a site organiser that's never deleted for being idle. Returns false if there's no such account. */
export function grantAdmin(db: DB, accountId: string): boolean {
  return db.update(accounts).set({ isAdmin: true, keepForever: true }).where(eq(accounts.id, accountId)).run().changes === 1;
}
