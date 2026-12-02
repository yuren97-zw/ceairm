create table if not exists attendance_shift_names(
  shift_id text not null,
  shift_version text not null,
  name text,
  next_at text not null,
  primary key(shift_id,shift_version)
);
