-- Three repairs per phase reservation: review rounds can flag different
-- spans each pass, so a third bounded correction improves convergence odds.
ALTER TABLE job_repairs
  DROP CONSTRAINT job_repairs_repair_no_check,
  ADD CONSTRAINT job_repairs_repair_no_check CHECK (repair_no BETWEEN 1 AND 6);
