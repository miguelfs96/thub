-- Add explicit IANA timezone for follow-up business-hour calculations.
ALTER TABLE followup_rules
  ADD COLUMN IF NOT EXISTS timezone TEXT NOT NULL DEFAULT 'America/Sao_Paulo';

ALTER TABLE followup_rules
  DROP CONSTRAINT IF EXISTS followup_rules_timezone_nonempty;

ALTER TABLE followup_rules
  ADD CONSTRAINT followup_rules_timezone_nonempty CHECK (length(trim(timezone)) > 0);
