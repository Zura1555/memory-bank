-- Decomposed assessment draft calls: request_parse (1), per-case drafts (2-9),
-- synthesis draft (10), per-case reviews (11-18), synthesis review (19),
-- deterministic retry slots (20-39), shared repair re-dispatch (40) and review
-- re-run (41). Brief uses the same scheme within 1-17 base calls. Additive
-- only: widens the call_index bound.
ALTER TABLE model_attempts
  DROP CONSTRAINT model_attempts_call_index_check,
  ADD CONSTRAINT model_attempts_call_index_check CHECK (call_index BETWEEN 1 AND 64);
