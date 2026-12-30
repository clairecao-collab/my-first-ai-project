create table entries (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity,
  owner_sub text not null,
  stage text not null check (stage in ('production', 'preview')),
  kind text not null check (kind in ('income', 'expense')),
  amount_cents bigint not null check (amount_cents > 0 and amount_cents <= 99999999999),
  note text not null default '' check (char_length(note) <= 100),
  entry_date date not null
);

create index entries_owner_order_idx on entries (owner_sub, stage, entry_date desc, seq desc);
