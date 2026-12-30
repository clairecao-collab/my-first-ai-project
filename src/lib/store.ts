import type { IdentityStage } from "../../cursor/identity";
import { sql } from "./db";
import type { Entry, EntryKind, NewEntry } from "./ledger";

export type Owner = { sub: string; stage: IdentityStage };

export const MAX_ENTRIES_PER_OWNER = 10000;

type EntryRow = {
  id: string;
  kind: EntryKind;
  amount_cents: string | number;
  note: string;
  date: string;
};

const COLUMNS = `id, kind, amount_cents::text as amount_cents, note, to_char(entry_date, 'YYYY-MM-DD') as date`;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function listEntries(owner: Owner): Promise<Entry[]> {
  const rows = await sql<EntryRow>(
    `select ${COLUMNS} from entries
     where owner_sub = $1 and stage = $2
     order by entry_date desc, seq desc`,
    [owner.sub, owner.stage],
  );
  return rows.map(toEntry);
}

export async function addEntry(owner: Owner, entry: NewEntry): Promise<Entry | null> {
  const [row] = await sql<EntryRow>(
    `insert into entries (owner_sub, stage, kind, amount_cents, note, entry_date)
     select $1::text, $2::text, $3::text, $4::bigint, $5::text, $6::date
     where (select count(*) from entries where owner_sub = $1 and stage = $2) < $7
     returning ${COLUMNS}`,
    [owner.sub, owner.stage, entry.kind, entry.amountCents, entry.note, entry.date, MAX_ENTRIES_PER_OWNER],
  );
  return row ? toEntry(row) : null;
}

export async function deleteEntry(owner: Owner, id: string): Promise<boolean> {
  if (!UUID.test(id)) return false;
  const rows = await sql(`delete from entries where owner_sub = $1 and stage = $2 and id = $3 returning id`, [
    owner.sub,
    owner.stage,
    id,
  ]);
  return rows.length > 0;
}

function toEntry(row: EntryRow): Entry {
  return {
    id: row.id,
    kind: row.kind,
    amountCents: Number(row.amount_cents),
    note: row.note,
    date: row.date,
  };
}
