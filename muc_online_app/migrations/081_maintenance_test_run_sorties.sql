create table if not exists maintenance_test_run_sorties(
 subtask_id text primary key, flight_id text not null, work_date text not null,
 status text not null check(status in ('PENDING','CONFIRMED','VOID')),
 revision integer not null check(revision>0), updated_at text not null
);
create index if not exists maintenance_test_run_sorties_date on maintenance_test_run_sorties(status,work_date,subtask_id);
create table if not exists maintenance_test_run_sortie_people(
 subtask_id text not null references maintenance_test_run_sorties(subtask_id),
 person_id text not null,user_name text not null,team text not null,
 half_units integer not null check(half_units in (1,2)),primary key(subtask_id,person_id)
);
create index if not exists maintenance_test_run_sortie_person on maintenance_test_run_sortie_people(person_id,subtask_id);
create table if not exists maintenance_test_run_sortie_revisions(
 subtask_id text not null references maintenance_test_run_sorties(subtask_id),revision integer not null,
 actor_id text not null,reason text not null,request_id text, before_json text,after_json text not null,
 created_at text not null,primary key(subtask_id,revision),unique(subtask_id,request_id)
);
