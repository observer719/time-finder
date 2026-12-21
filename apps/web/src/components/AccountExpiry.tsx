import { ACCOUNT_KEEP_YEARS } from "@timefinder/shared";

const when = (iso: string, time = false) => new Date(iso).toLocaleString("en-AU", { day: "numeric", month: "long", year: "numeric", ...(time ? { hour: "numeric", minute: "2-digit" } : {}) });

/** Tells a signed-in person when they last signed in and when their account would go (A33). */
export function AccountExpiry({ account: a }: { account: { kept?: boolean; last_login_at?: string; delete_at?: string | null } }) {
  if (a.kept) return <p class="small muted">This account won't be deleted for inactivity.</p>;
  if (!a.last_login_at || !a.delete_at) return null;
  return <p class="small muted">You last signed in on {when(a.last_login_at, true)}. If you don't sign in again, your account and the events you made will be deleted on <strong>{when(a.delete_at)}</strong>.</p>;
}

/** The same rule, before someone makes an account. */
export const expiryMessage = `Accounts are automatically deleted ${ACCOUNT_KEEP_YEARS === 2 ? "two" : ACCOUNT_KEEP_YEARS} years after your last login.`;
export const ExpiryNote = () => <p class="small muted">{expiryMessage}</p>;
