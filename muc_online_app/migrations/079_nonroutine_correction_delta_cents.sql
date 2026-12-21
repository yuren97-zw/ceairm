-- Compare cents, keeping the original REAL storage used by reports.
-- Casting the canonical cents back to REAL rejects values that would merely
-- round to a permitted amount. The bounds precede the integer conversions.
alter table maintenance_nonroutine_correction_deltas
  drop constraint maintenance_nonroutine_correction_deltas_check,
  add constraint maintenance_nonroutine_correction_deltas_check check (
    case when before_hours between 0 and 10000
           and target_hours between 0 and 10000
           and hours between -10000 and 10000
      then before_hours = (round(before_hours::double precision * 100) / 100)::real
       and target_hours = (round(target_hours::double precision * 100) / 100)::real
       and hours = (round(hours::double precision * 100) / 100)::real
       and round(target_hours::double precision * 100)::integer
         - round(before_hours::double precision * 100)::integer
         = round(hours::double precision * 100)::integer
      else false
    end
  );
