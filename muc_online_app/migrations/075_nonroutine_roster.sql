-- Only report-origin links are restricted. Historical dispatch stays unchanged.
create table if not exists maintenance_nr_report_links(
 assignment_id text primary key references maintenance_assignments(id) on delete cascade
);
create table if not exists maintenance_nr_draft_members(
 draft_id text not null references maintenance_report_drafts(id) on delete cascade,
 person_id text not null,
 primary key(draft_id,person_id)
);
create index if not exists nr_draft_member_lookup on maintenance_nr_draft_members(person_id,draft_id);
