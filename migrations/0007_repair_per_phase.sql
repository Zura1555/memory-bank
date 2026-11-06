-- The repair bound is per phase reservation: a job may admit two repairs in
-- the assessment phase and two in the brief phase, so repair_no runs to 4.
ALTER TABLE job_repairs
  DROP CONSTRAINT job_repairs_repair_no_check,
  ADD CONSTRAINT job_repairs_repair_no_check CHECK (repair_no BETWEEN 1 AND 4);
