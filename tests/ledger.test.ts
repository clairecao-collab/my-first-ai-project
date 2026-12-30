import { describe, expect, it } from "vitest";
import { formatCents, parseAmount, parseNewEntry, summarize } from "../src/lib/ledger";

describe("parseAmount", () => {
  it.each([
    ["12", 1200],
    ["12.5", 1250],
    ["12.50", 1250],
    ["0.01", 1],
    ["0.29", 29],
    ["1.15", 115],
    [" 8.8 ", 880],
    ["007", 700],
    ["999999999.99", 99999999999],
  ])("reads %j as %i cents", (input, cents) => {
    expect(parseAmount(input)).toBe(cents);
  });

  it.each([
    "",
    "   ",
    "0",
    "0.00",
    "-5",
    "+5",
    "1.234",
    "1e3",
    "1E-2",
    "abc",
    "12abc",
    "1,000",
    "Infinity",
    "0x10",
    ".5",
    "12.",
    "1000000000",
    "1000000000.00",
    "99999999999999999999",
  ])("rejects %j", (input) => {
    expect(parseAmount(input)).toBeNull();
  });

  it("adds 0.1 and 0.2 to exactly 0.30", () => {
    const total = (parseAmount("0.1") ?? 0) + (parseAmount("0.2") ?? 0);
    expect(total).toBe(30);
    expect(formatCents(total)).toBe("¥0.30");
  });
});

describe("parseNewEntry", () => {
  const valid = { kind: "expense", amountCents: 1250, note: "午饭", date: "2026-03-15" };

  it("returns a valid entry with a trimmed note", () => {
    expect(parseNewEntry({ ...valid, note: "  午饭  " })).toEqual({
      ok: true,
      value: { kind: "expense", amountCents: 1250, note: "午饭", date: "2026-03-15" },
    });
  });

  it("drops unknown fields", () => {
    expect(parseNewEntry({ ...valid, id: "forged", owner: "someone" })).toEqual({
      ok: true,
      value: { kind: "expense", amountCents: 1250, note: "午饭", date: "2026-03-15" },
    });
  });

  it("defaults a missing note to an empty string", () => {
    expect(parseNewEntry({ kind: "income", amountCents: 100, date: "2024-02-29" })).toEqual({
      ok: true,
      value: { kind: "income", amountCents: 100, note: "", date: "2024-02-29" },
    });
  });

  it("accepts a 100 character note and the maximum amount", () => {
    const note = "账".repeat(100);
    expect(parseNewEntry({ ...valid, note, amountCents: 99999999999 })).toEqual({
      ok: true,
      value: { kind: "expense", amountCents: 99999999999, note, date: "2026-03-15" },
    });
  });

  it.each([null, undefined, "entry", 42, []])("rejects non-object %j", (input) => {
    expect(parseNewEntry(input)).toEqual({ ok: false, error: "invalid_entry" });
  });

  it.each([
    ["kind", "transfer", "invalid_kind"],
    ["kind", "toString", "invalid_kind"],
    ["kind", undefined, "invalid_kind"],
    ["amountCents", 0, "invalid_amount"],
    ["amountCents", -100, "invalid_amount"],
    ["amountCents", 10.5, "invalid_amount"],
    ["amountCents", "100", "invalid_amount"],
    ["amountCents", Number.NaN, "invalid_amount"],
    ["amountCents", 100000000000, "invalid_amount"],
    ["date", "2026-02-29", "invalid_date"],
    ["date", "1900-02-29", "invalid_date"],
    ["date", "2026-04-31", "invalid_date"],
    ["date", "2026-13-01", "invalid_date"],
    ["date", "2026-00-10", "invalid_date"],
    ["date", "2026-01-00", "invalid_date"],
    ["date", "0000-01-01", "invalid_date"],
    ["date", "2026-1-5", "invalid_date"],
    ["date", "2026-03-15T00:00:00Z", "invalid_date"],
    ["date", 20260315, "invalid_date"],
    ["note", 12, "invalid_note"],
    ["note", "a\u0000b", "invalid_note"],
    ["note", "账".repeat(101), "note_too_long"],
  ])("rejects %s = %j", (field, value, error) => {
    expect(parseNewEntry({ ...valid, [field]: value })).toEqual({ ok: false, error });
  });
});

describe("summarize", () => {
  it("returns zeros for no entries", () => {
    expect(summarize([])).toEqual({ incomeCents: 0, expenseCents: 0, balanceCents: 0 });
  });

  it("totals income and expense and derives the balance", () => {
    expect(
      summarize([
        { kind: "income", amountCents: 500000 },
        { kind: "expense", amountCents: 2550 },
        { kind: "income", amountCents: 10000 },
        { kind: "expense", amountCents: 10000 },
      ]),
    ).toEqual({ incomeCents: 510000, expenseCents: 12550, balanceCents: 497450 });
  });

  it("returns a negative balance when expense exceeds income", () => {
    expect(
      summarize([
        { kind: "income", amountCents: 1000 },
        { kind: "expense", amountCents: 2200 },
      ]),
    ).toEqual({ incomeCents: 1000, expenseCents: 2200, balanceCents: -1200 });
  });
});

describe("formatCents", () => {
  it.each([
    [0, "¥0.00"],
    [5, "¥0.05"],
    [99999, "¥999.99"],
    [123450, "¥1,234.50"],
    [99999999999, "¥999,999,999.99"],
    [-1200, "-¥12.00"],
    [-123456789, "-¥1,234,567.89"],
  ])("formats %i as %s", (cents, text) => {
    expect(formatCents(cents)).toBe(text);
  });
});
