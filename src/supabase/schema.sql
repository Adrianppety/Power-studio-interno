-- Schema do banco de dados para o Studio (Pilates, Fisio, Karatê, Kickbox)
-- Execute este SQL no Editor SQL do Supabase Dashboard

-- Extensões necessárias
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. Contas (Admin + Professores)
CREATE TABLE accounts (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name         TEXT NOT NULL,
  role         TEXT NOT NULL CHECK (role IN ('admin','employee')),
  modality     TEXT CHECK (modality IS NULL OR modality IN ('pilates','karate','kick')),
  commission_pct NUMERIC(5,2) DEFAULT 0,
  created_at   TIMESTAMPTZ DEFAULT now(),
  updated_at   TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE accounts
  ADD COLUMN IF NOT EXISTS modality TEXT;

ALTER TABLE accounts DROP CONSTRAINT IF EXISTS accounts_modality_check;
ALTER TABLE accounts
  ADD CONSTRAINT accounts_modality_check
  CHECK (modality IS NULL OR modality IN ('pilates','karate','kick'));

-- 2. Alunos
CREATE TABLE students (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name         TEXT NOT NULL,
  phone        TEXT,
  email        TEXT,
  birth_date   DATE,
  notes        TEXT,
  created_at   TIMESTAMPTZ DEFAULT now(),
  updated_at   TIMESTAMPTZ DEFAULT now()
);

-- 3. Planos (tabela de preços editável pelo Admin)
CREATE TABLE plans (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  modality     TEXT NOT NULL CHECK (modality IN ('pilates','fisio','karate','kick')),
  name         TEXT NOT NULL,
  frequency    TEXT NOT NULL,
  price_cents  INTEGER NOT NULL,
  description  TEXT,
  is_active    BOOLEAN DEFAULT true,
  created_at   TIMESTAMPTZ DEFAULT now(),
  updated_at   TIMESTAMPTZ DEFAULT now()
);

-- 4. Ficha por modalidade
CREATE TABLE student_modalities (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id   UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  modality     TEXT NOT NULL CHECK (modality IN ('pilates','fisio','karate','kick')),
  plan_id      UUID REFERENCES plans(id),
  start_date   DATE NOT NULL,
  status       TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','paused','cancelled')),
  notes        TEXT,
  created_at   TIMESTAMPTZ DEFAULT now(),
  updated_at   TIMESTAMPTZ DEFAULT now(),
  UNIQUE (student_id, modality)
);

-- 5. Evolução/anotações
CREATE TABLE evolution_notes (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id   UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  modality     TEXT NOT NULL CHECK (modality IN ('pilates','fisio','karate','kick')),
  account_id   UUID NOT NULL REFERENCES accounts(id),
  note         TEXT NOT NULL,
  created_at   TIMESTAMPTZ DEFAULT now()
);

-- 6. Grade fixa semanal (agenda recorrente) - só Pilates e Fisio
CREATE TABLE schedule_slots (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id   UUID NOT NULL REFERENCES accounts(id),
  modality     TEXT NOT NULL CHECK (modality IN ('pilates','fisio')),
  weekday      SMALLINT NOT NULL CHECK (weekday BETWEEN 0 AND 6),
  start_time   TIME NOT NULL,
  end_time     TIME NOT NULL,
  max_students SMALLINT DEFAULT 5,
  is_active    BOOLEAN DEFAULT true,
  created_at   TIMESTAMPTZ DEFAULT now(),
  -- Validar horários permitidos (7-11h e 14-20h)
  CONSTRAINT valid_start_time CHECK (
    start_time >= '07:00' AND start_time <= '11:00'
    OR start_time >= '14:00' AND start_time <= '20:00'
  ),
  CONSTRAINT valid_end_time CHECK (
    end_time > start_time
    AND (end_time <= '11:30' OR end_time >= '14:30')
  )
);

-- 7. Cobranças mensais (snapshot do plano e do valor contratado no mês)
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

-- 8. Exceções da grade (datas específicas)
CREATE TABLE schedule_exceptions (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slot_id      UUID NOT NULL REFERENCES schedule_slots(id) ON DELETE CASCADE,
  date         DATE NOT NULL,
  action       TEXT NOT NULL CHECK (action IN ('cancel','reschedule','extra')),
  new_start_time TIME,
  new_end_time   TIME,
  notes        TEXT
);

-- 9. Aulas concretas (instâncias reais)
CREATE TABLE classes (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id   UUID NOT NULL REFERENCES accounts(id),
  student_id   UUID NOT NULL REFERENCES students(id),
  modality     TEXT NOT NULL CHECK (modality IN ('pilates','fisio','karate','kick')),
  plan_id      UUID REFERENCES plans(id),
  date         DATE NOT NULL,
  start_time   TIME NOT NULL,
  end_time     TIME NOT NULL,
  source       TEXT NOT NULL CHECK (source IN ('slot','exception','manual')),
  slot_id      UUID REFERENCES schedule_slots(id),
  exception_id UUID REFERENCES schedule_exceptions(id),
  created_at   TIMESTAMPTZ DEFAULT now(),
  -- Evitar duplicidade: mesmo aluno + mesma modalidade + mesma data/hora
  UNIQUE (student_id, modality, date, start_time)
);

-- 10. Controle de aula (presença, falta e cancelamento)
CREATE TABLE class_records (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  class_id     UUID NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  -- Pilates
  status       TEXT CHECK (status IN ('scheduled','attended','missed','cancelled')),
  paid         BOOLEAN DEFAULT FALSE,
  discount_cents INTEGER DEFAULT 0,
  plan_used    BOOLEAN DEFAULT FALSE,
  -- Karatê
  attendance   TEXT CHECK (attendance IN ('present','absent')),
  -- Comum
  notes        TEXT,
  recorded_by  UUID REFERENCES accounts(id),
  recorded_at  TIMESTAMPTZ DEFAULT now(),
  UNIQUE (class_id)
);

-- 11. Pagamentos recebidos
CREATE TABLE payments (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  class_id     UUID REFERENCES classes(id) ON DELETE CASCADE,
  student_id   UUID NOT NULL REFERENCES students(id),
  account_id   UUID NOT NULL REFERENCES accounts(id),
  modality     TEXT NOT NULL CHECK (modality IN ('pilates','fisio','karate','kick')),
  amount_cents INTEGER NOT NULL,
  date         DATE NOT NULL,
  period_start DATE,
  period_end   DATE,
  payment_method TEXT NOT NULL DEFAULT 'other'
    CHECK (payment_method IN ('pix','cash','card','transfer','other')),
  notes        TEXT,
  created_at   TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE payments
  ADD COLUMN IF NOT EXISTS class_id UUID REFERENCES classes(id) ON DELETE CASCADE;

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

-- 12. Configuração de repasse do Fisio (dia fixo mensal)
CREATE TABLE fisio_repasse_config (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  repasse_day     SMALLINT NOT NULL CHECK (repasse_day BETWEEN 1 AND 28),
  updated_at      TIMESTAMPTZ DEFAULT now()
);

-- Inserir configuração padrão do Fisio (dia 10)
INSERT INTO fisio_repasse_config (repasse_day) VALUES (10)
ON CONFLICT DO NOTHING;

-- Índices para performance
CREATE INDEX idx_classes_account_date ON classes(account_id, date);
CREATE INDEX idx_classes_student_modality ON classes(student_id, modality);
CREATE INDEX idx_class_records_class ON class_records(class_id);
CREATE INDEX idx_payments_account_date ON payments(account_id, date);
CREATE INDEX idx_payments_modality_date ON payments(modality, date);
CREATE INDEX idx_payments_class_id ON payments(class_id);
CREATE INDEX idx_payments_period_student ON payments(student_id, modality, period_start);
CREATE INDEX idx_monthly_charges_period ON monthly_charges(period_start, student_id);
CREATE INDEX idx_schedule_slots_account_weekday ON schedule_slots(account_id, weekday);
CREATE INDEX idx_student_modalities_student ON student_modalities(student_id);
CREATE INDEX idx_evolution_notes_student_modality ON evolution_notes(student_id, modality);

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

-- RLS (Row Level Security) - DESABILITADO nesta fase de teste
-- Será habilitado na versão de produção com policies por account_id
-- ALTER TABLE accounts ENABLE ROW LEVEL SECURITY;
-- ALTER TABLE students ENABLE ROW LEVEL SECURITY;
-- ... etc

-- Seeds iniciais (opcional - Admin pode cadastrar via interface)
-- Conta Admin padrão (senha 1234 no auth.ts)
-- INSERT INTO accounts (name, role, commission_pct) VALUES ('Administrador', 'admin', 0);

-- Planos iniciais (valores em centavos); não duplica planos já cadastrados.
INSERT INTO plans (modality, name, frequency, price_cents, description)
SELECT seed.modality, seed.name, seed.frequency, seed.price_cents, seed.description
FROM (VALUES
  ('pilates', '1x/semana', 'weekly_1', 16000, '1 aula por semana'),
  ('pilates', '2x/semana', 'weekly_2', 25000, '2 aulas por semana'),
  ('pilates', '3x/semana', 'weekly_3', 32000, '3 aulas por semana'),
  ('fisio', '1 sessão', 'weekly_1', 10000, '1 sessão avulsa'),
  ('karate', 'Mensal (Ter/Qui)', 'monthly_tue_thu', 10000, 'Mensalidade terça e quinta'),
  ('karate', '1x/semana', 'weekly_1', 6000, '1 aula por semana'),
  ('kick', '1x/semana', 'weekly_1', 6000, '1 aula por semana'),
  ('kick', '2x/semana', 'weekly_2', 10000, '2 aulas por semana'),
  ('kick', '3x/semana', 'weekly_3', 12000, '3 aulas por semana')
) AS seed(modality, name, frequency, price_cents, description)
WHERE NOT EXISTS (
  SELECT 1
  FROM plans existing_plan
  WHERE existing_plan.modality = seed.modality
    AND existing_plan.name = seed.name
);