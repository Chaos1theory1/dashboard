-- Mycelium Tech Digital
-- Repair biological day/date consistency
-- Generated 2026-12-05
--
-- Rules:
--   Petri P1 J0 = source isolation date_prelev.
--   Petri P2/P3 J0 = the local calendar date when that Petri row was created.
--   Petri day_index = journal_date - Petri J0 (safe: Petri already stores journal_date).
--   LC current day = CURRENT_DATE - lot J0 (no artificial J18 cap).
--   LC/Grain historical day_index is NOT blindly rewritten from treated_at:
--     treated_at is the time the user saved/edited a row, not necessarily the biological journal date.
--     Instead, preserve historical day_index and materialize an explicit logical journal_date.
--   Future LC/Grain writes are corrected by server.js to calculate day_index authoritatively.

BEGIN;

-- -----------------------------------------------------------------
-- Backups (created once; re-running the migration will not overwrite them)
-- -----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS mtd_backup_20261205_iso_petris AS TABLE iso_petris WITH DATA;
CREATE TABLE IF NOT EXISTS mtd_backup_20261205_iso_petri_journal AS TABLE iso_petri_journal WITH DATA;
CREATE TABLE IF NOT EXISTS mtd_backup_20261205_lc_lots AS TABLE lc_lots WITH DATA;
CREATE TABLE IF NOT EXISTS mtd_backup_20261205_lc_pot_journal AS TABLE lc_pot_journal WITH DATA;
CREATE TABLE IF NOT EXISTS mtd_backup_20261205_myc_grain_journal AS TABLE myc_grain_journal WITH DATA;

-- -----------------------------------------------------------------
-- PETRI: repair the authoritative J0
-- P1 originates from the isolation sampling date.
-- -----------------------------------------------------------------
UPDATE iso_petris p
SET j0 = i.date_prelev::date,
    updated_at = now()
FROM isolements i
WHERE p.isolement_id = i.id
  AND p.phase = 1
  AND i.date_prelev IS NOT NULL
  AND p.j0 IS DISTINCT FROM i.date_prelev::date;

-- P2/P3 start when that specific child Petri was created by piquage.
-- Europe/Berlin matches the dashboard/user calendar and correctly handles
-- rows created close to midnight UTC.
UPDATE iso_petris p
SET j0 = (p.created_at AT TIME ZONE 'Europe/Berlin')::date,
    updated_at = now()
WHERE p.phase IN (2,3)
  AND p.created_at IS NOT NULL
  AND p.j0 IS DISTINCT FROM (p.created_at AT TIME ZONE 'Europe/Berlin')::date;

-- Petri is safe to fully renumber because journal_date is already stored.
UPDATE iso_petri_journal j
SET day_index = (j.journal_date::date - p.j0::date),
    updated_at = now()
FROM iso_petris p
WHERE p.id = j.petri_id
  AND p.j0 IS NOT NULL
  AND j.journal_date IS NOT NULL
  AND j.day_index IS DISTINCT FROM (j.journal_date::date - p.j0::date);

-- -----------------------------------------------------------------
-- LC: current day is a derived value, not a frozen value.
-- Keep the legacy j_actuel column synchronized for old callers.
-- -----------------------------------------------------------------
UPDATE lc_lots
SET j_actuel = GREATEST(0, CURRENT_DATE - COALESCE(j0_date, created_at::date))
WHERE j_actuel IS DISTINCT FROM GREATEST(0, CURRENT_DATE - COALESCE(j0_date, created_at::date));

-- Add a true logical journal date. Historical rows keep their existing
-- day_index and receive the biological date that day_index represents.
ALTER TABLE lc_pot_journal ADD COLUMN IF NOT EXISTS journal_date DATE;

UPDATE lc_pot_journal j
SET journal_date = (COALESCE(l.j0_date, l.created_at::date) + j.day_index::int)::date
FROM lc_lots l
WHERE l.id = j.lc_lot_id
  AND j.journal_date IS DISTINCT FROM (COALESCE(l.j0_date, l.created_at::date) + j.day_index::int)::date;

-- -----------------------------------------------------------------
-- GRAIN: preserve historical day_index, materialize its logical date.
-- Start date is the inoculation/semencement date.
-- -----------------------------------------------------------------
ALTER TABLE myc_grain_journal ADD COLUMN IF NOT EXISTS journal_date DATE;

UPDATE myc_grain_journal j
SET journal_date = (
      (u.inoculated_at AT TIME ZONE 'Africa/Tunis')::date
      + j.day_index::int
    )::date
FROM myc_grain_units u
WHERE u.id = j.grain_unit_id
  AND u.inoculated_at IS NOT NULL
  AND j.journal_date IS DISTINCT FROM (
      (u.inoculated_at AT TIME ZONE 'Africa/Tunis')::date
      + j.day_index::int
    )::date;

COMMIT;

-- -----------------------------------------------------------------
-- Verification queries (read-only)
-- -----------------------------------------------------------------

-- 1) Petri: every journal day must equal journal_date - J0.
SELECT
  j.id,
  j.petri_id,
  p.phase,
  p.j0,
  j.journal_date,
  j.day_index,
  (j.journal_date::date - p.j0::date) AS expected_day,
  CASE WHEN j.day_index = (j.journal_date::date - p.j0::date) THEN 'OK' ELSE 'CHECK' END AS verification
FROM iso_petri_journal j
JOIN iso_petris p ON p.id=j.petri_id
ORDER BY j.petri_id,j.journal_date;

-- 2) LC: current biological day (uncapped).
SELECT
  id,
  code,
  j0_date,
  j_actuel AS stored_current_day,
  GREATEST(0, CURRENT_DATE - COALESCE(j0_date,created_at::date))::int AS expected_current_day
FROM lc_lots
ORDER BY id;

-- 3) LC historical logical date consistency.
SELECT
  j.id,
  j.lc_pot_id,
  j.day_index,
  j.journal_date,
  (COALESCE(l.j0_date,l.created_at::date) + j.day_index::int)::date AS expected_journal_date
FROM lc_pot_journal j
JOIN lc_lots l ON l.id=j.lc_lot_id
ORDER BY j.lc_pot_id,j.day_index;

-- 4) Grain historical logical date consistency.
SELECT
  j.id,
  j.grain_unit_id,
  u.inoculated_at,
  j.day_index,
  j.journal_date,
  ((u.inoculated_at AT TIME ZONE 'Africa/Tunis')::date + j.day_index::int)::date AS expected_journal_date
FROM myc_grain_journal j
JOIN myc_grain_units u ON u.id=j.grain_unit_id
ORDER BY j.grain_unit_id,j.day_index;
