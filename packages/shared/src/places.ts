import { z } from "zod";

/** GET /places/search (AMENDMENTS A21). */
export const PlaceSearchQuery = z.object({
  q: z.string().trim().min(1).max(80),
  limit: z.coerce.number().int().min(1).max(20).default(8),
});

export interface PlaceResult { id: number; name: string; admin1: string | null; country: string | null; lat: number; lon: number; kind: string }
