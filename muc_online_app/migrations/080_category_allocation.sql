-- Do not rewrite work, ledger, approval or report history.
alter table maintenance_standard_versions add column if not exists allocation_role text
  check(allocation_role is null or (category='拖机' and allocation_role in ('主做','检验','辅助')));
delete from maintenance_hour_rules where rule_type='nonroutineCategoryHours' and name='拖机';
