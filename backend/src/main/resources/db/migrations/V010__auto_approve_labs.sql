-- V010: Auto-approve laboratories and approve all labs still pending verification.
-- Removes the manual lab approval gate while keeping admin Suspend/Reactivate moderation intact.

UPDATE labs
SET verified = TRUE,
    status = 'APPROVED',
    rejection_reason = NULL,
    updated_at = CURRENT_TIMESTAMP
WHERE status = 'PENDING'
   OR (status IS NULL AND verified = FALSE);

UPDATE claim_requests
SET status = 'APPROVED'
WHERE status = 'PENDING';

ALTER TABLE labs ALTER COLUMN status SET DEFAULT 'APPROVED';
ALTER TABLE labs ALTER COLUMN verified SET DEFAULT TRUE;
