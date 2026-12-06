BEGIN;
CREATE TABLE IF NOT EXISTS production_monthly_targets (
  id BIGSERIAL PRIMARY KEY,
  month_key DATE NOT NULL,
  production_type TEXT NOT NULL CHECK (production_type IN ('PETRI','LC','GRAIN')),
  espece_id BIGINT NOT NULL REFERENCES especes(id_espece) ON DELETE CASCADE,
  variety_id BIGINT NOT NULL REFERENCES espece_varietes(id) ON DELETE CASCADE,
  target_units INTEGER NOT NULL DEFAULT 0 CHECK (target_units >= 0),
  target_kg NUMERIC(12,3) NOT NULL DEFAULT 0 CHECK (target_kg >= 0),
  note TEXT,
  created_by UUID,
  created_by_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(month_key,production_type,espece_id,variety_id)
);
CREATE INDEX IF NOT EXISTS ix_production_monthly_targets_month
  ON production_monthly_targets(month_key,production_type);
COMMIT;
