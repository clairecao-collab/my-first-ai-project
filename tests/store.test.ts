import { beforeEach, describe, expect, it } from "vitest";
import { sql } from "../src/lib/db";
import type { NewEntry } from "../src/lib/ledger";
import { addEntry, deleteEntry, listEntries, type Owner } from "../src/lib/store";

const alice: Owner = { sub: "user:1", stage: "production" };
const alicePreview: Owner = { sub: "user:1", stage: "preview" };
const bob: Owner = { sub: "user:2", stage: "production" };

const lunch: NewEntry = { kind: "expense", amountCents: 2550, note: "午饭", date: "2026-03-15" };

async function add(owner: Owner, entry: Partial<NewEntry> = {}) {
  const saved = await addEntry(owner, { ...lunch, ...entry });
  if (!saved) throw new Error("entry was not saved");
  return saved;
}

beforeEach(async () => {
  await sql("delete from entries");
});

describe("store", () => {
  it("persists an entry across calls", async () => {
    const saved = await add(alice, { amountCents: 99999999999 });
    expect(await listEntries(alice)).toEqual([
      { id: saved.id, kind: "expense", amountCents: 99999999999, note: "午饭", date: "2026-03-15" },
    ]);
  });

  it.each(["2026-01-01", "2026-12-31", "2024-02-29", "0099-01-01"])("keeps the date %s unchanged", async (date) => {
    const saved = await add(alice, { date });
    expect(saved.date).toBe(date);
    expect((await listEntries(alice))[0].date).toBe(date);
  });

  it("orders by newest date, then newest created", async () => {
    await add(alice, { note: "a", date: "2026-03-10" });
    await add(alice, { note: "b", date: "2026-03-12" });
    await add(alice, { note: "c", date: "2026-03-10" });
    await add(alice, { note: "d", date: "2026-03-01" });
    await add(alice, { note: "e", date: "2026-03-12" });
    expect((await listEntries(alice)).map((entry) => entry.note)).toEqual(["e", "b", "c", "a", "d"]);
  });

  it.each([
    ["another owner", bob],
    ["another stage", alicePreview],
  ])("isolates entries from %s", async (_, other) => {
    const saved = await add(alice);
    expect(await listEntries(other)).toEqual([]);
    expect(await deleteEntry(other, saved.id)).toBe(false);
    expect(await listEntries(alice)).toEqual([saved]);
  });

  it("deletes only the chosen entry", async () => {
    const first = await add(alice, { note: "first" });
    const second = await add(alice, { note: "second" });
    expect(await deleteEntry(alice, first.id)).toBe(true);
    expect(await deleteEntry(alice, first.id)).toBe(false);
    expect(await listEntries(alice)).toEqual([second]);
  });

  it("treats a malformed id as missing", async () => {
    expect(await deleteEntry(alice, "not-an-id")).toBe(false);
  });

  it("stores SQL-like text literally", async () => {
    const note = "'); drop table entries; --";
    await add(alice, { note });
    expect((await listEntries(alice))[0].note).toBe("'); drop table entries; --");
  });

  it("refuses entries beyond 10000 per owner", async () => {
    await sql(
      `insert into entries (owner_sub, stage, kind, amount_cents, entry_date)
       select $1, $2, 'expense', 100, '2026-01-01' from generate_series(1, 9999)`,
      [alice.sub, alice.stage],
    );
    const last = await add(alice);
    expect(await addEntry(alice, lunch)).toBeNull();
    expect(await addEntry(alicePreview, lunch)).not.toBeNull();
    expect(await addEntry(bob, lunch)).not.toBeNull();
    await deleteEntry(alice, last.id);
    expect(await addEntry(alice, lunch)).not.toBeNull();
  });

  it("runs against an in-memory database", async () => {
    const [row] = await sql<{ data_directory: string }>("show data_directory");
    expect(row.data_directory).toBe("/pglite/data");
  });
});
