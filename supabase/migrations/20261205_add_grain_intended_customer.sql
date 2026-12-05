-- Mycelium Tech Digital
-- Optional intended customer for each Grain pot/sac
-- Existing rows remain NULL.

BEGIN;

ALTER TABLE myc_grain_units
  ADD COLUMN IF NOT EXISTS intended_customer TEXT;

COMMIT;

-- Verification
SELECT id, code, intended_customer
FROM myc_grain_units
ORDER BY id DESC
LIMIT 50;
