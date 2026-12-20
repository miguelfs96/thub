-- Add a visible, non-send state for follow-ups requiring human review.
ALTER TABLE followup_executions
  DROP CONSTRAINT IF EXISTS followup_executions_status_check;
ALTER TABLE followup_executions
  ADD CONSTRAINT followup_executions_status_check
  CHECK (status IN ('scheduled', 'sent', 'cancelled', 'completed', 'needs_review'));
