import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { openDb } from "../src/db/client";
import * as t from "../src/db/schema";

describe("CL-02 schema and migrations", () => {
  it("migrates a fresh DB with WAL on file databases", async () => {
    const fs = await import("node:fs");
    const os = await import("node:os");
    const path = await import("node:path");
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cl-"));
    const db = openDb(path.join(dir, "x.db"));
    expect(db.$client.pragma("journal_mode", { simple: true })).toBe("wal");
    db.$client.close();
    fs.rmSync(dir, { recursive: true });
  });

  it("inserts and reads each table, and cascades a plan delete", () => {
    const db = openDb(":memory:");
    const tables = db.$client.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE '\\_\\_%' ESCAPE '\\' AND name NOT LIKE 'sqlite_%'").all().map((r: any) => r.name).sort();
    for (const n of ["plans", "plan_dates", "participants", "responses", "notes", "items", "item_pledges", "carpool_seats", "api_tokens"]) expect(tables).toContain(n);

    db.insert(t.plans).values({ id: "plan1", slug: "abcdefghij", adminSecretHash: "h", title: "T" }).run();
    db.insert(t.planDates).values({ planId: "plan1", date: "2027-01-02" }).run();
    db.insert(t.participants).values({ id: "p1", planId: "plan1", name: "Sam", stickerValue: "S", stickerColour: "mint", editTokenHash: "e" }).run();
    db.insert(t.participants).values({ id: "p2", planId: "plan1", name: "Al", stickerValue: "A", stickerColour: "sky", editTokenHash: "f", ride: "driving", seats: 2, postcode: "2560" }).run();
    db.insert(t.responses).values({ participantId: "p1", date: "2027-01-02", state: "free" }).run();
    db.insert(t.notes).values({ id: "n1", planId: "plan1", participantId: "p1", text: "hi" }).run();
    db.insert(t.items).values({ id: "i1", planId: "plan1", list: "most_wanted", title: "BBQ" }).run();
    db.insert(t.itemPledges).values({ itemId: "i1", participantId: "p1", qty: 1 }).run();
    db.insert(t.carpoolSeats).values({ riderId: "p1", driverId: "p2" }).run();
    db.insert(t.apiTokens).values({ id: "t1", tokenHash: "th", prefix: "cll_abcd", label: "Claude", scopes: "plans:read", planId: "plan1" }).run();

    expect(db.select().from(t.responses).all()).toHaveLength(1);
    expect(db.select().from(t.postcodeCentroids).where(eq(t.postcodeCentroids.postcode, "2560")).get()?.state).toBe("NSW");
    expect(() => db.insert(t.participants).values({ id: "p3", planId: "plan1", name: "SAM", stickerValue: "S", stickerColour: "mint", editTokenHash: "g" }).run()).toThrow();
    expect(() => db.insert(t.responses).values({ participantId: "p2", date: "2027-01-02", state: "nope" as any }).run()).toThrow();

    db.delete(t.plans).where(eq(t.plans.id, "plan1")).run();
    for (const tb of [t.planDates, t.participants, t.responses, t.notes, t.items, t.itemPledges, t.carpoolSeats, t.apiTokens]) expect(db.select().from(tb).all()).toHaveLength(0);
  });
});
