create table if not exists maintenance_nonroutine_selections (
  id text primary key,
  flight_id text not null,
  account_id text not null,
  entry_point text not null check(entry_point in ('dispatch','execute')),
  definition_json text not null,
  standard_snapshot_json text,
  subtask_id text unique,
  discarded_at text,
  created_at text not null
);
create index if not exists maintenance_nonroutine_selection_flight
  on maintenance_nonroutine_selections(flight_id);
