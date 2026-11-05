-- Decomposed assessment draft calls: request_parse (1), per-case drafts (2-9),
-- synthesis (10), review (11), shared repair re-dispatch (32) and review re-run
-- (33). Brief keeps 1-4. Additive only: widens the call_index bound.
ALTER TABLE model_attempts
  DROP CONSTRAINT model_attempts_call_index_check,
  ADD CONSTRAINT model_attempts_call_index_check CHECK (call_index BETWEEN 1 AND 64);
