-- Add LC volume target metric
ALTER TABLE production_monthly_targets
ADD COLUMN IF NOT EXISTS target_liters NUMERIC(12,3) NOT NULL DEFAULT 0 CHECK (target_liters >= 0);
