-- Demo mode: the $5 campaign cap repeatedly exhausted when failed jobs left
-- their reservations held. Widen the bound so authorized credit covers the
-- demo horizon; the spend ledger still records every real dollar.
ALTER TABLE campaign_budget
  DROP CONSTRAINT campaign_budget_campaign_limit_micro_usd_check,
  ADD CONSTRAINT campaign_budget_campaign_limit_micro_usd_check
    CHECK (campaign_limit_micro_usd >= 1 AND campaign_limit_micro_usd <= 1000000000000);
ALTER TABLE campaign_budget
  DROP CONSTRAINT campaign_budget_available_credit_micro_usd_check,
  ADD CONSTRAINT campaign_budget_available_credit_micro_usd_check
    CHECK (available_credit_micro_usd >= 0 AND available_credit_micro_usd <= 1000000000000);
