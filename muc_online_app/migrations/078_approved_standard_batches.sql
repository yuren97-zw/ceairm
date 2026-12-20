create table if not exists maintenance_approved_standard_batches(
 id text primary key,
 created_by text not null,
 filename text not null,
 file_sha256 text not null,
 sheet_name text not null,
 issue text not null,
 approval_reference text not null,
 rows_json text not null,
 created_at text not null,
 published_by text,
 published_at text,
 confirmation_hash text,
 result_json text,
 unique(file_sha256,sheet_name)
);
create table if not exists maintenance_approved_standard_batch_items(
 batch_id text not null references maintenance_approved_standard_batches(id),
 row_number integer not null,
 standard_id text not null references maintenance_standards(id),
 version_id text not null references maintenance_standard_versions(id),
 previous_version_id text references maintenance_standard_versions(id),
 action text not null check(action in ('新增','修订','停用')),
 primary key(batch_id,row_number)
);
create index if not exists maintenance_approved_standard_items_previous on maintenance_approved_standard_batch_items(previous_version_id);
create index if not exists maintenance_approved_standard_items_standard on maintenance_approved_standard_batch_items(standard_id);
