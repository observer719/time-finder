/** Accounts are deleted this long after the last sign-in (A33). Change it here only: the server and the pages both use it. */
export const ACCOUNT_KEEP_YEARS = 2;

/** When an account goes if nobody signs in again. 29 February becomes 28 February in other years. */
export function accountDeleteAt(lastLogin: string): string {
  const d = new Date(lastLogin), month = d.getUTCMonth();
  d.setUTCFullYear(d.getUTCFullYear() + ACCOUNT_KEEP_YEARS);
  if (d.getUTCMonth() !== month) d.setUTCDate(0);
  return d.toISOString();
}
