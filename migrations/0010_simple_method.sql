-- Opt-in simple reasoning prototype. Existing and default jobs stay 'checked'.
-- A simple job stores an unchecked review draft here; it never fills assessment_result,
-- so it can never be selected, briefed or exported as a checked starter pack.
ALTER TABLE jobs
  ADD COLUMN method text NOT NULL DEFAULT 'checked' CHECK (method IN ('checked', 'simple')),
  ADD COLUMN review_draft jsonb,
  ADD CONSTRAINT jobs_review_draft_method CHECK (review_draft IS NULL OR method = 'simple'),
  ADD CONSTRAINT jobs_simple_has_no_checked_result CHECK (method = 'checked' OR (assessment_result IS NULL AND brief_result IS NULL));
