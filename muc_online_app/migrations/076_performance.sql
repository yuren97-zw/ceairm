-- Performance is independent of the operational hour results. Hours in hundredths.
create table if not exists performance_events(
 seq integer primary key, kind text not null, month text not null, actor text not null,
 stamp text not null, reason text not null, detail text not null
);
create table if not exists performance_lines(
 source_id text not null, revision integer not null, event_no integer not null references performance_events(seq),
 work_month text not null, settlement_month text not null, owner_id text not null,
 person_id text not null, amount integer not null, before_json text not null, after_json text not null,
 primary key(source_id,revision)
);
create index if not exists performance_by_month on performance_lines(settlement_month,event_no);
create index if not exists performance_by_owner on performance_lines(owner_id,person_id);
create table if not exists performance_reads(account_id text primary key, last_seq integer not null);
