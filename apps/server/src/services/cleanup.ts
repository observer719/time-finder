import { eq, sql } from "drizzle-orm";
import { accountDeleteAt } from "@timefinder/shared";
import { deleteAccount } from "../auth/account";
import { accounts } from "../db/schema";
import type { Services } from "./context";

/** Deletes accounts, and the plans they made, two years after their last sign-in (A33), except ones marked to keep (A43). Returns how many went. */
export function deleteIdleAccounts(s: Services): number {
  const now = s.now().toISOString();
  const idle = s.db.select({ id: accounts.id, last: sql<string>`coalesce(${accounts.lastLoginAt}, ${accounts.createdAt})` }).from(accounts).where(eq(accounts.keepForever, false)).all().filter((a) => accountDeleteAt(a.last) <= now);
  for (const a of idle) deleteAccount(s, a.id);
  return idle.length;
}

/** Runs now and then every hour, until the returned function is called. */
export function startCleanup(s: Services): () => void {
  const run = () => {
    try {
      const n = deleteIdleAccounts(s);
      if (n) console.log(`Deleted ${n} ${n === 1 ? "account" : "accounts"} unused for 2 years`);
    } catch (e) {
      console.error("Couldn't clean up old accounts:", (e as Error).message);
    }
  };
  run();
  const t = setInterval(run, 3_600_000);
  t.unref();
  return () => clearInterval(t);
}
