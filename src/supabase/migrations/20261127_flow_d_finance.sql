BEGIN;

CREATE TABLE IF NOT EXISTS monthly_charges (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id       UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  modality         TEXT NOT NULL CHECK (modality IN ('pilates','fisio','karate','kick')),
  plan_id          UUID REFERENCES plans(id) ON DELETE SET NULL,
  period_start     DATE NOT NULL,
  period_end       DATE NOT NULL,
  plan_name        TEXT NOT NULL,
  amount_due_cents INTEGER NOT NULL CHECK (amount_due_cents >= 0),
  created_at       TIMESTAMPTZ DEFAULT now(),
  UNIQUE (student_id, modality, period_start)
);

ALTER TABLE payments
  ADD COLUMN IF NOT EXISTS payment_method TEXT NOT NULL DEFAULT 'other';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'payments_payment_method_check'
  ) THEN
    ALTER TABLE payments
      ADD CONSTRAINT payments_payment_method_check
      CHECK (payment_method IN ('pix','cash','card','transfer','other')) NOT VALID;
  END IF;
END $$;

DROP INDEX IF EXISTS idx_payments_student_modality_period;
DROP INDEX IF EXISTS idx_payments_class_id_unique;

CREATE INDEX IF NOT EXISTS idx_payments_class_id ON payments(class_id);
CREATE INDEX IF NOT EXISTS idx_payments_period_student
  ON payments(student_id, modality, period_start);
CREATE INDEX IF NOT EXISTS idx_monthly_charges_period
  ON monthly_charges(period_start, student_id);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM students
    GROUP BY lower(btrim(name))
    HAVING count(*) > 1
  ) THEN
    CREATE UNIQUE INDEX IF NOT EXISTS idx_students_unique_normalized_name
      ON students (lower(btrim(name)));
  END IF;
END $$;

COMMIT;
