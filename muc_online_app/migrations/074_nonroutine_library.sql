create table if not exists maintenance_nr_library_events(
 id text primary key, standard_id text not null references maintenance_standards(id),
 version_id text not null references maintenance_standard_versions(id),
 work_case_id text references maintenance_nonroutine_review_cases(id),
 action text not null, actor_id text not null, reason text not null, created_at text not null
);
create index if not exists nr_library_source on maintenance_nr_library_events(work_case_id,action);
