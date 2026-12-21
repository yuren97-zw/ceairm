-- Run with psql -X -v ON_ERROR_STOP=1 against a migrated PostgreSQL test database.
-- Copy the production CHECK constraints, without touching any work records.
begin;
create temporary table correction_delta_fixture
  (like public.maintenance_nonroutine_correction_deltas including constraints);

insert into correction_delta_fixture
  (id, correction_id, assignment_id, person_id, user_name, role,
   hours, before_hours, target_hours, correction_of_json, created_at)
values
  ('partial', 'c', 'a', 'p', 'QA', '主做', -1.30, 3.40, 2.10, '[]', 'fixture'),
  ('split', 'c', 'a', 'p', 'QA', '主做', 0.01, 0.55, 0.56, '[]', 'fixture'),
  ('reverse', 'c', 'a', 'p', 'QA', '主做', -0.01, 0.56, 0.55, '[]', 'fixture'),
  ('maximum', 'c', 'a', 'p', 'QA', '主做', 0.01, 9999.99, 10000, '[]', 'fixture'),
  ('almost-max', 'c', 'a', 'p', 'QA', '主做', -0.10, 10000, 9999.90, '[]', 'fixture'),
  ('zero-net', 'c', 'a', 'p', 'QA', '主做', -10000, 10000, 0, '[]', 'fixture');

do $$
declare
  sample record;
begin
  for sample in
    select * from (values
      ('wrong-difference', 3.40::real, 2.10::real, -1.29::real),
      ('wrong-sign', 3.40, 2.10, 1.30),
      ('zero-difference', 3.40, 3.40, 0),
      ('fractional-before', 3.401, 2.10, -1.30),
      ('fractional-target', 3.40, 2.101, -1.30),
      ('fractional-delta', 3.40, 2.10, -1.301),
      ('fractional-near-max', 9999.991, 10000, 0.01),
      ('negative-before', -0.01, 0, 0.01),
      ('negative-target', 0, -0.01, -0.01),
      ('over-budget', 9999.99, 10000.01, 0.02),
      ('invalid-base', 10000.01, 10000, -0.01),
      ('non-finite', 'NaN'::real, 10000, -0.01),
      ('infinite', 'Infinity'::real, 10000, -0.01)
    ) as cases(label, before_hours, target_hours, hours)
  loop
    begin
      insert into correction_delta_fixture
        (id, correction_id, assignment_id, person_id, user_name, role,
         hours, before_hours, target_hours, correction_of_json, created_at)
      values
        (sample.label, 'c', 'a', 'p', 'QA', '主做',
         sample.hours, sample.before_hours, sample.target_hours, '[]', 'fixture');
      raise exception 'Inconsistent correction delta was accepted: %', sample.label;
    exception when check_violation then
      raise notice 'Rejected inconsistent correction delta: %', sample.label;
    end;
  end loop;
end $$;

-- Every valid hundredth remains uniquely recoverable from REAL in this range.
do $$
begin
  if exists (
    select 1
    from generate_series(-1000000, 1000000) as values_in_cents(cents)
    where round(((cents::double precision / 100)::real)::double precision * 100)::integer <> cents
  ) then
    raise exception 'A valid hundredth was lost in the REAL round trip';
  end if;
end $$;

rollback;
