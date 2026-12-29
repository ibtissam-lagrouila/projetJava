-- V009: Admin moderation columns for users, labs, and offers (idempotent)

-- 1. Users suspension metadata (is_active already exists)
ALTER TABLE users ADD COLUMN IF NOT EXISTS suspension_reason TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS suspended_at TIMESTAMP WITH TIME ZONE;

-- 2. Labs rejection and suspension metadata + allow SUSPENDED status
ALTER TABLE labs ADD COLUMN IF NOT EXISTS rejection_reason TEXT;
ALTER TABLE labs ADD COLUMN IF NOT EXISTS suspension_reason TEXT;
ALTER TABLE labs ADD COLUMN IF NOT EXISTS suspended_at TIMESTAMP WITH TIME ZONE;

ALTER TABLE labs DROP CONSTRAINT IF EXISTS labs_status_check;
ALTER TABLE labs ADD CONSTRAINT labs_status_check
    CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED'));

-- 3. Offers hide/restore metadata (separate from status so restoring preserves original status)
ALTER TABLE offers ADD COLUMN IF NOT EXISTS is_hidden BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE offers ADD COLUMN IF NOT EXISTS hidden_reason TEXT;
ALTER TABLE offers ADD COLUMN IF NOT EXISTS hidden_at TIMESTAMP WITH TIME ZONE;

-- 4. Performance indexes for admin moderation queries
CREATE INDEX IF NOT EXISTS idx_offers_is_hidden ON offers(is_hidden);
CREATE INDEX IF NOT EXISTS idx_labs_status ON labs(status);
CREATE INDEX IF NOT EXISTS idx_users_is_active ON users(is_active);
