import type { DB } from "../db/client";
import type { Config } from "../config";

export interface Services {
  db: DB;
  config: Config;
  now: () => Date;
}

/** Who is making a request, after authentication. */
export interface Actor {
  admin: boolean;
  /** A11: the signed-in free account, if any. */
  accountId?: string | null;
  /** Participants whose device token this request carries. */
  deviceParticipantIds: string[];
  /** Raw device token from the cookie or header, if any. */
  deviceToken: string | null;
  tokenId?: string;
  scopes?: string[];
}

export const iso = (d: Date) => d.toISOString();

export function actorLabel(a: Actor): string {
  if (a.tokenId) return `token:${a.tokenId}`;
  if (a.admin) return "organiser";
  if (a.deviceParticipantIds[0]) return `friend:${a.deviceParticipantIds[0]}`;
  return "anonymous";
}
