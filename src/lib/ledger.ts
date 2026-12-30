export type EntryKind = "income" | "expense";

export type Entry = {
  id: string;
  kind: EntryKind;
  amountCents: number;
  note: string;
  date: string;
};

export type NewEntry = Omit<Entry, "id">;

export const ENTRY_KINDS = {
  expense: { label: "支出", sign: -1 },
  income: { label: "收入", sign: 1 },
} as const satisfies Record<EntryKind, { label: string; sign: 1 | -1 }>;

export const MAX_AMOUNT_CENTS = 99_999_999_999;
export const MAX_NOTE_LENGTH = 100;

export type EntryError =
  | "invalid_entry"
  | "invalid_kind"
  | "invalid_amount"
  | "invalid_date"
  | "invalid_note"
  | "note_too_long";

export type ParseResult = { ok: true; value: NewEntry } | { ok: false; error: EntryError };

export function parseAmount(input: string): number | null {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(input.trim());
  if (!match) return null;
  const whole = match[1].replace(/^0+/, "");
  if (whole.length > 9) return null;
  const cents = Number(whole + (match[2] ?? "").padEnd(2, "0"));
  return isValidCents(cents) ? cents : null;
}

export function parseNewEntry(input: unknown): ParseResult {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    return { ok: false, error: "invalid_entry" };
  }
  const { kind, amountCents, note, date }: Partial<Record<keyof NewEntry, unknown>> = input;

  if (!isEntryKind(kind)) return { ok: false, error: "invalid_kind" };
  if (!isValidCents(amountCents)) return { ok: false, error: "invalid_amount" };
  if (!isCalendarDate(date)) return { ok: false, error: "invalid_date" };

  const rawNote = note ?? "";
  if (typeof rawNote !== "string" || rawNote.includes("\0")) {
    return { ok: false, error: "invalid_note" };
  }
  const trimmedNote = rawNote.trim();
  if (Array.from(trimmedNote).length > MAX_NOTE_LENGTH) {
    return { ok: false, error: "note_too_long" };
  }

  return { ok: true, value: { kind, amountCents, note: trimmedNote, date } };
}

export function summarize(entries: readonly Pick<Entry, "kind" | "amountCents">[]) {
  const totals: Record<EntryKind, number> = { income: 0, expense: 0 };
  let balanceCents = 0;
  for (const { kind, amountCents } of entries) {
    totals[kind] += amountCents;
    balanceCents += ENTRY_KINDS[kind].sign * amountCents;
  }
  return { incomeCents: totals.income, expenseCents: totals.expense, balanceCents };
}

export function formatCents(cents: number): string {
  const digits = String(Math.abs(cents)).padStart(3, "0");
  const whole = digits.slice(0, -2).replace(/\B(?=(\d{3})+$)/g, ",");
  return `${cents < 0 ? "-" : ""}¥${whole}.${digits.slice(-2)}`;
}

function isEntryKind(value: unknown): value is EntryKind {
  return typeof value === "string" && Object.hasOwn(ENTRY_KINDS, value);
}

function isValidCents(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0 && value <= MAX_AMOUNT_CENTS;
}

function isCalendarDate(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const [year, month, day] = match.slice(1).map(Number);
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const daysInMonth = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1] ?? 0;
  return year >= 1 && day >= 1 && day <= daysInMonth;
}
