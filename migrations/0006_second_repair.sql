-- Allows a second bounded repair per job: each repair record gets a sequence
-- number and the (job_id) primary key widens to (job_id, repair_no).
ALTER TABLE job_repairs
  ADD COLUMN repair_no smallint NOT NULL DEFAULT 1;
ALTER TABLE job_repairs
  DROP CONSTRAINT job_repairs_pkey,
  ADD CONSTRAINT job_repairs_pkey PRIMARY KEY (job_id, repair_no),
  ADD CONSTRAINT job_repairs_repair_no_check CHECK (repair_no IN (1, 2));
