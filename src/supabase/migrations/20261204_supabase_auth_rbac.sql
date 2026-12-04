ALTER TABLE accounts
  ADD COLUMN IF NOT EXISTS user_id UUID UNIQUE,
  ADD COLUMN IF NOT EXISTS email TEXT UNIQUE;

CREATE OR REPLACE FUNCTION is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM accounts
    WHERE user_id = auth.uid()
      AND role = 'admin'
  );
$$;

CREATE OR REPLACE FUNCTION current_employee_modality()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT modality
  FROM accounts
  WHERE user_id = auth.uid()
    AND role = 'employee'
  LIMIT 1;
$$;

ALTER TABLE accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE students ENABLE ROW LEVEL SECURITY;
ALTER TABLE student_modalities ENABLE ROW LEVEL SECURITY;
ALTER TABLE plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE evolution_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE monthly_charges ENABLE ROW LEVEL SECURITY;
ALTER TABLE schedule_slots ENABLE ROW LEVEL SECURITY;
ALTER TABLE schedule_exceptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE class_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE fisio_repasse_config ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS accounts_select ON accounts;
CREATE POLICY accounts_select ON accounts FOR SELECT TO authenticated
USING (is_admin() OR user_id = auth.uid());

DROP POLICY IF EXISTS accounts_insert ON accounts;
CREATE POLICY accounts_insert ON accounts FOR INSERT TO authenticated
WITH CHECK (is_admin());

DROP POLICY IF EXISTS accounts_update ON accounts;
CREATE POLICY accounts_update ON accounts FOR UPDATE TO authenticated
USING (is_admin())
WITH CHECK (is_admin());

DROP POLICY IF EXISTS accounts_delete ON accounts;
CREATE POLICY accounts_delete ON accounts FOR DELETE TO authenticated
USING (is_admin());

DROP POLICY IF EXISTS plans_read ON plans;
CREATE POLICY plans_read ON plans FOR SELECT TO authenticated
USING (is_admin() OR modality::text = current_employee_modality());

DROP POLICY IF EXISTS plans_admin_write ON plans;
CREATE POLICY plans_admin_write ON plans FOR ALL TO authenticated
USING (is_admin())
WITH CHECK (is_admin());

DROP POLICY IF EXISTS students_read ON students;
CREATE POLICY students_read ON students FOR SELECT TO authenticated
USING (
  is_admin()
  OR EXISTS (
    SELECT 1 FROM student_modalities sm
    WHERE sm.student_id = students.id
      AND sm.modality::text = current_employee_modality()
      AND sm.status = 'active'
  )
);

DROP POLICY IF EXISTS students_admin_write ON students;
CREATE POLICY students_admin_write ON students FOR ALL TO authenticated
USING (is_admin())
WITH CHECK (is_admin());

DROP POLICY IF EXISTS student_modalities_read ON student_modalities;
CREATE POLICY student_modalities_read ON student_modalities FOR SELECT TO authenticated
USING (is_admin() OR modality::text = current_employee_modality());

DROP POLICY IF EXISTS student_modalities_admin_write ON student_modalities;
CREATE POLICY student_modalities_admin_write ON student_modalities FOR ALL TO authenticated
USING (is_admin())
WITH CHECK (is_admin());

DROP POLICY IF EXISTS classes_access ON classes;
CREATE POLICY classes_access ON classes FOR ALL TO authenticated
USING (
  is_admin()
  OR (
    account_id = (SELECT id FROM accounts WHERE user_id = auth.uid())
    AND modality::text = current_employee_modality()
  )
)
WITH CHECK (
  is_admin()
  OR (
    account_id = (SELECT id FROM accounts WHERE user_id = auth.uid())
    AND modality::text = current_employee_modality()
  )
);

DROP POLICY IF EXISTS class_records_access ON class_records;
CREATE POLICY class_records_access ON class_records FOR ALL TO authenticated
USING (
  is_admin()
  OR EXISTS (
    SELECT 1 FROM classes c
    WHERE c.id = class_records.class_id
      AND c.account_id = (SELECT id FROM accounts WHERE user_id = auth.uid())
  )
)
WITH CHECK (
  is_admin()
  OR EXISTS (
    SELECT 1 FROM classes c
    WHERE c.id = class_records.class_id
      AND c.account_id = (SELECT id FROM accounts WHERE user_id = auth.uid())
  )
);

DROP POLICY IF EXISTS schedule_slots_access ON schedule_slots;
CREATE POLICY schedule_slots_access ON schedule_slots FOR ALL TO authenticated
USING (
  is_admin()
  OR account_id = (SELECT id FROM accounts WHERE user_id = auth.uid())
)
WITH CHECK (
  is_admin()
  OR account_id = (SELECT id FROM accounts WHERE user_id = auth.uid())
);

DROP POLICY IF EXISTS schedule_exceptions_access ON schedule_exceptions;
CREATE POLICY schedule_exceptions_access ON schedule_exceptions FOR ALL TO authenticated
USING (
  is_admin()
  OR EXISTS (
    SELECT 1 FROM schedule_slots ss
    WHERE ss.id = schedule_exceptions.slot_id
      AND ss.account_id = (SELECT id FROM accounts WHERE user_id = auth.uid())
  )
)
WITH CHECK (
  is_admin()
  OR EXISTS (
    SELECT 1 FROM schedule_slots ss
    WHERE ss.id = schedule_exceptions.slot_id
      AND ss.account_id = (SELECT id FROM accounts WHERE user_id = auth.uid())
  )
);

DROP POLICY IF EXISTS payments_access ON payments;
CREATE POLICY payments_access ON payments FOR ALL TO authenticated
USING (
  is_admin()
  OR account_id = (SELECT id FROM accounts WHERE user_id = auth.uid())
)
WITH CHECK (
  is_admin()
  OR account_id = (SELECT id FROM accounts WHERE user_id = auth.uid())
);

DROP POLICY IF EXISTS monthly_charges_access ON monthly_charges;
CREATE POLICY monthly_charges_access ON monthly_charges FOR SELECT TO authenticated
USING (
  is_admin()
  OR modality::text = current_employee_modality()
);

DROP POLICY IF EXISTS monthly_charges_admin_write ON monthly_charges;
CREATE POLICY monthly_charges_admin_write ON monthly_charges FOR ALL TO authenticated
USING (is_admin())
WITH CHECK (is_admin());

DROP POLICY IF EXISTS evolution_notes_access ON evolution_notes;
CREATE POLICY evolution_notes_access ON evolution_notes FOR ALL TO authenticated
USING (
  is_admin()
  OR account_id = (SELECT id FROM accounts WHERE user_id = auth.uid())
)
WITH CHECK (
  is_admin()
  OR account_id = (SELECT id FROM accounts WHERE user_id = auth.uid())
);

DROP POLICY IF EXISTS fisio_config_admin ON fisio_repasse_config;
CREATE POLICY fisio_config_admin ON fisio_repasse_config FOR ALL TO authenticated
USING (is_admin())
WITH CHECK (is_admin());
