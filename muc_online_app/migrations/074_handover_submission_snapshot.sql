-- Historical selection snapshots stay in handover_opportunity; only new submissions populate this table.
create table if not exists handover_submission_snapshot(
 opportunity_id text primary key references handover_opportunity(id),
 snapshot_json text not null
);
