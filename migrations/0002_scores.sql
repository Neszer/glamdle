-- One row per signed-in player per daily puzzle, plus a one-time import of
-- the guest record each device already had in localStorage.

create table if not exists player_result (
  user_id text not null references "user" ("id") on delete cascade,
  puzzle_day integer not null,
  stars integer not null,
  guided boolean not null default false,
  zones jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default CURRENT_TIMESTAMP,
  primary key (user_id, puzzle_day)
);

create table if not exists player_import (
  user_id text not null references "user" ("id") on delete cascade,
  import_id text not null,
  played integer not null,
  stars_sum integer not null,
  streak integer not null,
  best integer not null,
  last_day integer not null,
  dist jsonb not null,
  badges jsonb not null,
  primary key (user_id, import_id)
);

create index if not exists player_result_user_idx on player_result (user_id, puzzle_day);
