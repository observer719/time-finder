import type { ApiError } from "@timefinder/shared";

export class AppError extends Error {
  constructor(
    public status: 400 | 401 | 403 | 404 | 409 | 413 | 423 | 429,
    public code: ApiError["code"],
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

export const notFound = (what = "Not found") => new AppError(404, "not_found", what);
export const forbidden = (msg = "You can't do that") => new AppError(403, "forbidden", msg);
export const unauthorised = (msg = "Sign in first") => new AppError(401, "unauthorised", msg);
/** Details stop at 10, so a huge bad request can't get a huge reply. */
export const invalid = (msg: string, details?: unknown) => new AppError(400, "validation_failed", msg, Array.isArray(details) ? details.slice(0, 10) : details);
export const conflict = (msg = "Someone else changed this first. Refresh and try again.") => new AppError(409, "conflict", msg);
