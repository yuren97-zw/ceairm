-- Forward-only administrative-group attribution. No data seeded or activated by migration.
create table if not exists maintenance_admin_attribution_policy(
 id integer primary key check(id=1), effective_date text not null, captured_at text not null,
 captured_by text not null, reason text not null
);
create table if not exists maintenance_admin_attribution_baseline(
 person_id text primary key, administrative_team_id text, administrative_team_name text
);
