// Cliente local (mock) que simula o Supabase usando localStorage
// API compatível com @supabase/supabase-js para uso transparente

import type {
  Account,
  Class,
  ClassRecord,
  FisioRepasseConfig,
  MonthlyCharge,
  Payment,
  Plan,
  Student,
  StudentModality,
} from './types';
import { PILATES_SINGLE_CLASS_PRICE_CENTS } from '../shared/constants';

// ===== Utilitários =====
function generateId(): string {
  return crypto.randomUUID();
}

function nowISO(): string {
  return new Date().toISOString();
}

function getStorage<T>(key: string, fallback: T[] = []): T[] {
  try {
    const data = localStorage.getItem(key);
    return data ? JSON.parse(data) : fallback;
  } catch {
    return fallback;

  }
}

function setStorage<T>(key: string, data: T[]): void {
  localStorage.setItem(key, JSON.stringify(data));
}

// ===== Chaves do localStorage =====
const STORAGE_KEYS = {
  accounts: 'studio_accounts',
  students: 'studio_students',
  student_modalities: 'studio_student_modalities',
  monthly_charges: 'studio_monthly_charges',
  evolution_notes: 'studio_evolution_notes',
  plans: 'studio_plans',
  schedule_slots: 'studio_schedule_slots',
  schedule_exceptions: 'studio_schedule_exceptions',
  classes: 'studio_classes',
  class_records: 'studio_class_records',
  payments: 'studio_payments',
  fisio_repasse_config: 'studio_fisio_repasse_config',
} as const;

type TableName = keyof typeof STORAGE_KEYS;

// ===== Seed inicial =====
function seedIfEmpty(): void {
  // Contas: cria Admin se não existir
  const accounts = getStorage<Account>(STORAGE_KEYS.accounts);
  if (accounts.length === 0) {
    const admin: Account = {
      id: generateId(),
      name: 'Administrador',
      role: 'admin',
      modality: null,
      commission_pct: 0,
      created_at: nowISO(),
      updated_at: nowISO(),
    };
    setStorage(STORAGE_KEYS.accounts, [admin]);
  }

  // Planos iniciais
  const plans = getStorage<Plan>(STORAGE_KEYS.plans);
  if (plans.length === 0) {
    const initialPlans: Plan[] = [
      { id: generateId(), modality: 'pilates', name: '1x/semana', frequency: 'weekly_1', price_cents: 16000, description: '1 aula por semana', is_active: true, created_at: nowISO(), updated_at: nowISO() },
      { id: generateId(), modality: 'pilates', name: '2x/semana', frequency: 'weekly_2', price_cents: 25000, description: '2 aulas por semana', is_active: true, created_at: nowISO(), updated_at: nowISO() },
      { id: generateId(), modality: 'pilates', name: '3x/semana', frequency: 'weekly_3', price_cents: 32000, description: '3 aulas por semana', is_active: true, created_at: nowISO(), updated_at: nowISO() },
      { id: generateId(), modality: 'fisio', name: '1 sessão', frequency: 'weekly_1', price_cents: 10000, description: '1 sessão avulsa', is_active: true, created_at: nowISO(), updated_at: nowISO() },
      { id: generateId(), modality: 'karate', name: 'Mensal (Ter/Qui)', frequency: 'monthly_tue_thu', price_cents: 10000, description: 'Mensalidade terça e quinta', is_active: true, created_at: nowISO(), updated_at: nowISO() },
      { id: generateId(), modality: 'karate', name: '1x/semana', frequency: 'weekly_1', price_cents: 6000, description: '1 aula por semana', is_active: true, created_at: nowISO(), updated_at: nowISO() },
      { id: generateId(), modality: 'kick', name: '1x/semana', frequency: 'weekly_1', price_cents: 6000, description: '1 aula por semana', is_active: true, created_at: nowISO(), updated_at: nowISO() },
      { id: generateId(), modality: 'kick', name: '2x/semana', frequency: 'weekly_2', price_cents: 10000, description: '2 aulas por semana', is_active: true, created_at: nowISO(), updated_at: nowISO() },
      { id: generateId(), modality: 'kick', name: '3x/semana', frequency: 'weekly_3', price_cents: 12000, description: '3 aulas por semana', is_active: true, created_at: nowISO(), updated_at: nowISO() },
    ];
    setStorage(STORAGE_KEYS.plans, initialPlans);
  }

  // Config Fisio
  const fisioConfig = getStorage<FisioRepasseConfig>(STORAGE_KEYS.fisio_repasse_config);
  if (fisioConfig.length === 0) {
    setStorage(STORAGE_KEYS.fisio_repasse_config, [{ id: generateId(), repasse_day: 10, updated_at: nowISO() }]);
  }
}

const NOVEMBER_SIMULATION_MARKER = 'studio_november_2026_simulation_v2';

export function seedNovember2026Simulation(): void {
  if (localStorage.getItem(NOVEMBER_SIMULATION_MARKER) === 'complete') return;

  const seededAt = nowISO();
  const accounts = getStorage<Account>(STORAGE_KEYS.accounts);
  const ensureEmployees = (modality: 'pilates' | 'karate', defaultNames: string[]): Account[] => {
    const employees = accounts
      .filter((account) => account.role === 'employee' && account.modality === modality)
      .sort((left, right) => left.name.localeCompare(right.name));

    while (employees.length < 2) {
      const name = defaultNames[employees.length];
      const employee: Account = {
        id: generateId(),
        name,
        role: 'employee',
        modality,
        commission_pct: 0,
        created_at: seededAt,
        updated_at: seededAt,
      };
      employees.push(employee);
      accounts.push(employee);
    }

    return employees.slice(0, 2);
  };
  const [ana, bruna] = ensureEmployees('pilates', ['Ana Lima (Teste)', 'Bruna Costa (Teste)']);
  ensureEmployees('karate', ['Caio Nunes (Teste)', 'Davi Rocha (Teste)']);

  const plans = getStorage<Plan>(STORAGE_KEYS.plans);
  const planDefinitions: Array<Omit<Plan, 'id' | 'created_at' | 'updated_at'>> = [
    { modality: 'pilates', name: '1x/semana', frequency: 'weekly_1', price_cents: 16000, description: '1 aula por semana', is_active: true },
    { modality: 'pilates', name: '2x/semana', frequency: 'weekly_2', price_cents: 25000, description: '2 aulas por semana', is_active: true },
    { modality: 'pilates', name: '3x/semana', frequency: 'weekly_3', price_cents: 32000, description: '3 aulas por semana', is_active: true },
  ];
  for (const definition of planDefinitions) {
    const existingPlan = plans.find((plan) => (
      plan.modality === definition.modality
      && plan.name === definition.name
      && plan.frequency === definition.frequency
    ));
    if (existingPlan) continue;

    plans.push({
      ...definition,
      id: generateId(),
      created_at: seededAt,
      updated_at: seededAt,
    });
  }
  setStorage(STORAGE_KEYS.accounts, accounts);
  setStorage(STORAGE_KEYS.plans, plans);

  const plansByName = new Map(
    plans.filter((plan) => plan.modality === 'pilates').map((plan) => [plan.name, plan]),
  );
  const studentDefinitions = [
    { name: 'Lia Alves (Demo)', phone: '+55 (00) 00000-1001', planName: '1x/semana', account: ana, slots: [{ weekday: 1, start_time: '08:00' }] },
    { name: 'Noah Martins (Demo)', phone: '+55 (00) 00000-1002', planName: '1x/semana', account: ana, slots: [{ weekday: 4, start_time: '18:00' }] },
    { name: 'Ravi Costa (Demo)', phone: '+55 (00) 00000-1003', planName: '1x/semana', account: ana, slots: [{ weekday: 2, start_time: '09:00' }] },
    { name: 'Maya Rocha (Demo)', phone: '+55 (00) 00000-1004', planName: '2x/semana', account: ana, slots: [{ weekday: 1, start_time: '08:30' }, { weekday: 3, start_time: '18:00' }] },
    { name: 'Ivo Pires (Demo)', phone: '+55 (00) 00000-1005', planName: '3x/semana', account: ana, slots: [{ weekday: 1, start_time: '07:00' }, { weekday: 2, start_time: '07:00' }, { weekday: 6, start_time: '09:00' }] },
    { name: 'Breno Dias (Demo)', phone: '+55 (00) 00000-1006', planName: '1x/semana', account: bruna, slots: [{ weekday: 1, start_time: '09:00' }] },
    { name: 'Cecilia Luz (Demo)', phone: '+55 (00) 00000-1007', planName: '2x/semana', account: bruna, slots: [{ weekday: 1, start_time: '18:00' }, { weekday: 4, start_time: '18:00' }] },
    { name: 'Nina Valente (Demo)', phone: '+55 (00) 00000-1008', planName: null, account: bruna, slots: [] },
    { name: 'Olivia Campos (Demo)', phone: '+55 (00) 00000-1009', planName: null, account: bruna, slots: [] },
    { name: 'Sofia Tavares (Demo)', phone: '+55 (00) 00000-1010', planName: null, account: bruna, slots: [] },
  ] as const;

  const students: Student[] = [];
  const enrollments: StudentModality[] = [];
  const studentIds = new Map<string, string>();
  const enrollmentByName = new Map<string, StudentModality>();

  for (const definition of studentDefinitions) {
    const student: Student = {
      id: generateId(),
      name: definition.name,
      phone: definition.phone,
      email: null,
      birth_date: null,
      notes: 'Aluna fictícia criada para a simulação de novembro/2026.',
      created_at: seededAt,
      updated_at: seededAt,
    };
    const plan = definition.planName ? plansByName.get(definition.planName) : null;
    if (definition.planName && !plan) {
      throw new Error(`Não foi possível localizar o plano ${definition.planName} para a simulação.`);
    }
    const enrollment: StudentModality = {
      id: generateId(),
      student_id: student.id,
      modality: 'pilates',
      plan_id: plan?.id ?? null,
      start_date: '2026-11-01',
      status: 'active',
      notes: plan ? null : 'Aulas avulsas; sem mensalidade.',
      created_at: seededAt,
      updated_at: seededAt,
    };
    students.push(student);
    enrollments.push(enrollment);
    studentIds.set(student.name, student.id);
    enrollmentByName.set(student.name, enrollment);
  }

  const classes: Class[] = [];
  for (let day = 1; day <= 30; day += 1) {
    const date = `2026-11-${String(day).padStart(2, '0')}`;
    const weekday = new Date(`${date}T12:00:00`).getDay();
    for (const definition of studentDefinitions) {
      if (!definition.planName) continue;
      const enrollment = enrollmentByName.get(definition.name);
      const plan = plansByName.get(definition.planName);
      if (!enrollment || !plan) continue;

      for (const slot of definition.slots) {
        if (slot.weekday !== weekday) continue;
        const [hour, minute] = slot.start_time.split(':').map(Number);
        const endTime = `${String(hour + 1).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
        classes.push({
          id: generateId(),
          account_id: definition.account.id,
          student_id: enrollment.student_id,
          modality: 'pilates',
          plan_id: plan.id,
          date,
          start_time: slot.start_time,
          end_time: endTime,
          source: 'manual',
          slot_id: null,
          exception_id: null,
          created_at: seededAt,
        });
      }
    }
  }

  const singleClassDefinitions = [
    { studentName: 'Nina Valente (Demo)', date: '2026-11-06', start_time: '14:00' },
    { studentName: 'Olivia Campos (Demo)', date: '2026-11-14', start_time: '10:00' },
    { studentName: 'Sofia Tavares (Demo)', date: '2026-11-23', start_time: '17:00' },
  ];
  const singleClasses: Class[] = singleClassDefinitions.map((definition) => {
    const studentId = studentIds.get(definition.studentName);
    const student = students.find((item) => item.id === studentId);
    const employee = studentDefinitions.find((item) => item.name === definition.studentName)?.account;
    if (!studentId || !student || !employee) {
      throw new Error(`Não foi possível criar a aula avulsa de ${definition.studentName}.`);
    }
    const [hour, minute] = definition.start_time.split(':').map(Number);
    return {
      id: generateId(),
      account_id: employee.id,
      student_id: studentId,
      modality: 'pilates',
      plan_id: null,
      date: definition.date,
      start_time: definition.start_time,
      end_time: `${String(hour + 1).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
      source: 'manual',
      slot_id: null,
      exception_id: null,
      created_at: seededAt,
    };
  });

  const records: ClassRecord[] = classes
    .sort((left, right) => (
      left.date.localeCompare(right.date)
      || left.start_time.localeCompare(right.start_time)
      || left.student_id.localeCompare(right.student_id)
    ))
    .map((scheduledClass, index) => {
      const status = index % 10 < 7
        ? 'attended'
        : index % 10 < 9
          ? 'missed'
          : 'cancelled';
      const classEnd = new Date(`${scheduledClass.date}T${scheduledClass.end_time}:00`);
      return {
        id: generateId(),
        class_id: scheduledClass.id,
        status,
        paid: null,
        discount_cents: 0,
        plan_used: true,
        attendance: null,
        notes: 'Simulação fictícia de novembro/2026.',
        recorded_by: scheduledClass.account_id,
        recorded_at: classEnd.toISOString(),
      };
    });
  for (const scheduledClass of singleClasses) {
    const classEnd = new Date(`${scheduledClass.date}T${scheduledClass.end_time}:00`);
    records.push({
      id: generateId(),
      class_id: scheduledClass.id,
      status: 'attended',
      paid: null,
      discount_cents: 0,
      plan_used: false,
      attendance: null,
      notes: 'Simulação fictícia de novembro/2026.',
      recorded_by: scheduledClass.account_id,
      recorded_at: classEnd.toISOString(),
    });
  }

  const monthlyCharges: MonthlyCharge[] = [];
  const payments: Payment[] = [];
  const addPayment = (
    studentName: string,
    accountId: string,
    amountCents: number,
    date: string,
    paymentMethod: Payment['payment_method'],
    classId: string | null = null,
  ) => {
    const studentId = studentIds.get(studentName);
    if (!studentId) throw new Error(`Não foi possível registrar o pagamento de ${studentName}.`);
    payments.push({
      id: generateId(),
      class_id: classId,
      payment_method: paymentMethod,
      student_id: studentId,
      account_id: accountId,
      modality: 'pilates',
      amount_cents: amountCents,
      date,
      period_start: classId ? null : '2026-11-01',
      period_end: classId ? null : '2026-11-30',
      notes: classId ? 'Aula avulsa' : 'Mensalidade de novembro/2026',
      created_at: seededAt,
    });
  };

  for (const definition of studentDefinitions) {
    if (!definition.planName) continue;
    const enrollment = enrollmentByName.get(definition.name);
    const plan = plansByName.get(definition.planName);
    if (!enrollment || !plan) continue;

    monthlyCharges.push({
      id: generateId(),
      student_id: enrollment.student_id,
      modality: 'pilates',
      plan_id: plan.id,
      period_start: '2026-11-01',
      period_end: '2026-11-30',
      plan_name: plan.name,
      amount_due_cents: plan.price_cents,
      created_at: seededAt,
    });

    if (definition.name === 'Ravi Costa (Demo)') continue;
    if (definition.name === 'Noah Martins (Demo)') {
      addPayment(definition.name, definition.account.id, Math.round(plan.price_cents / 2), '2026-11-12', 'pix');
    } else if (definition.name === 'Breno Dias (Demo)') {
      addPayment(definition.name, definition.account.id, Math.round(plan.price_cents * 0.375), '2026-11-05', 'pix');
      addPayment(definition.name, definition.account.id, Math.round(plan.price_cents * 0.25), '2026-11-18', 'transfer');
    } else {
      const paymentDates: Record<string, { date: string; method: Payment['payment_method'] }> = {
        'Lia Alves (Demo)': { date: '2026-11-02', method: 'pix' },
        'Maya Rocha (Demo)': { date: '2026-11-04', method: 'card' },
        'Ivo Pires (Demo)': { date: '2026-11-10', method: 'transfer' },
        'Cecilia Luz (Demo)': { date: '2026-11-13', method: 'cash' },
      };
      const payment = paymentDates[definition.name];
      addPayment(definition.name, definition.account.id, plan.price_cents, payment.date, payment.method);
    }
  }

  const singleClassPayments = [
    { studentName: 'Nina Valente (Demo)', classIndex: 0, date: '2026-11-06', method: 'pix' as const },
    { studentName: 'Olivia Campos (Demo)', classIndex: 1, date: '2026-11-14', method: 'card' as const },
  ];
  for (const payment of singleClassPayments) {
    addPayment(
      payment.studentName,
      bruna.id,
      PILATES_SINGLE_CLASS_PRICE_CENTS,
      payment.date,
      payment.method,
      singleClasses[payment.classIndex].id,
    );
  }

  setStorage(STORAGE_KEYS.students, students);
  setStorage(STORAGE_KEYS.student_modalities, enrollments);
  setStorage(STORAGE_KEYS.classes, [...classes, ...singleClasses]);
  setStorage(STORAGE_KEYS.class_records, records);
  setStorage(STORAGE_KEYS.monthly_charges, monthlyCharges);
  setStorage(STORAGE_KEYS.payments, payments);
  setStorage(STORAGE_KEYS.evolution_notes, []);
  localStorage.setItem(NOVEMBER_SIMULATION_MARKER, 'complete');
}

seedIfEmpty();

// ===== Tipos para resposta =====
interface PostgrestResponse<T> {
  data: T[] | null;
  error: Error | null;
  count: number | null;
  status: number;
  statusText: string;
}

interface PostgrestSingleResponse<T> {
  data: T | null;
  error: Error | null;
  status: number;
  statusText: string;
}

type FilterOperator = 'eq' | 'neq' | 'gt' | 'gte' | 'lt' | 'lte' | 'like' | 'ilike' | 'in' | 'is';

interface SelectOptions {
  count?: 'exact' | 'planned' | 'estimated';
  head?: boolean;
}

// Simplified query builder interface
interface QueryBuilder<T> {
  select(columns?: string, options?: SelectOptions): QueryBuilder<T>;
  insert(values: Partial<T> | Partial<T>[]): QueryBuilder<T>;
  update(values: Partial<T>): QueryBuilder<T>;
  upsert(values: Partial<T> | Partial<T>[], options?: { onConflict?: string }): QueryBuilder<T>;
  delete(): QueryBuilder<T>;
  eq(column: string, value: unknown): QueryBuilder<T>;
  neq(column: string, value: unknown): QueryBuilder<T>;
  gte(column: string, value: unknown): QueryBuilder<T>;
  lte(column: string, value: unknown): QueryBuilder<T>;
  like(column: string, pattern: string): QueryBuilder<T>;
  ilike(column: string, pattern: string): QueryBuilder<T>;
  is(column: string, value: null): QueryBuilder<T>;
  in(column: string, values: readonly unknown[]): QueryBuilder<T>;
  order(column: string, options?: { ascending?: boolean }): QueryBuilder<T>;
  limit(count: number): QueryBuilder<T>;
  single(): Promise<PostgrestSingleResponse<T>>;
  maybeSingle(): Promise<PostgrestSingleResponse<T>>;
  then<TResult>(onfulfilled?: (value: PostgrestResponse<T>) => TResult): Promise<TResult>;
}

function createQueryBuilder<T extends { id?: string }>(tableName: TableName): QueryBuilder<T> {
  const storageKey = STORAGE_KEYS[tableName];
  let filters: Array<{ column: string; operator: FilterOperator; value: unknown }> = [];
  let orderBy: { column: string; ascending: boolean } | null = null;
  let limitCount: number | null = null;
  let selectColumns = '*';
  let selectOptions: SelectOptions = {};
  let operation: 'select' | 'insert' | 'update' | 'upsert' | 'delete' = 'select';
  let insertData: Partial<T> | Partial<T>[] | null = null;
  let upsertConflictColumns: string[] = [];
  let updateData: Partial<T> | null = null;

  function applyFilters(data: T[]): T[] {
    return data.filter((row) => {
      return filters.every((filter) => {
        const rowValue = (row as Record<string, unknown>)[filter.column];
        switch (filter.operator) {
          case 'eq': return rowValue === filter.value;
          case 'neq': return rowValue !== filter.value;
          case 'gt': return compareValues(rowValue, filter.value) > 0;
          case 'gte': return compareValues(rowValue, filter.value) >= 0;
          case 'lt': return compareValues(rowValue, filter.value) < 0;
          case 'lte': return compareValues(rowValue, filter.value) <= 0;
          case 'like': return String(rowValue).includes(String(filter.value));
          case 'ilike': return String(rowValue).toLowerCase().includes(String(filter.value).toLowerCase());
          case 'is': return filter.value === null ? rowValue === null : rowValue !== null;
          case 'in': return (filter.value as readonly unknown[]).includes(rowValue);
          default: return true;
        }
      });
    });
  }

  function compareValues(a: unknown, b: unknown): number {
    if (a === null || a === undefined) return -1;
    if (b === null || b === undefined) return 1;
    if (typeof a === 'number' && typeof b === 'number') return a - b;
    return String(a).localeCompare(String(b));
  }

  function applyOrder(data: T[]): T[] {
    if (!orderBy) return data;
    const { column, ascending } = orderBy;
    return [...data].sort((a, b) => {
      const aVal = (a as Record<string, unknown>)[column];
      const bVal = (b as Record<string, unknown>)[column];
      const cmp = compareValues(aVal, bVal);
      return ascending ? cmp : -cmp;
    });
  }

  function applyLimit(data: T[]): T[] {
    if (limitCount === null) return data;
    return data.slice(0, limitCount);
  }

  function applySelect(data: T[]): T[] {
    if (selectColumns === '*') return data;
    const cols = selectColumns.split(',').map(c => c.trim());
    return data.map(row => {
      const picked: Record<string, unknown> = {};
      cols.forEach(col => { picked[col] = (row as Record<string, unknown>)[col]; });
      return picked as T;
    });
  }

  const builder: QueryBuilder<T> = {
    select(columns = '*', _options = {}) {
      selectColumns = columns;
      selectOptions = _options;
      return builder;
    },
    insert(values) {
      operation = 'insert';
      insertData = values;
      return builder;
    },
    update(values) {
      operation = 'update';
      updateData = values;
      return builder;
    },
    upsert(values, options = {}) {
      operation = 'upsert';
      insertData = values; // reuse insertData for upsert
      upsertConflictColumns = options.onConflict?.split(',').map((column) => column.trim()).filter(Boolean) ?? [];
      return builder;
    },
    delete() {
      operation = 'delete';
      return builder;
    },
    eq(column, value) { filters.push({ column, operator: 'eq', value }); return builder; },
    neq(column, value) { filters.push({ column, operator: 'neq', value }); return builder; },
    gte(column, value) { filters.push({ column, operator: 'gte', value }); return builder; },
    lte(column, value) { filters.push({ column, operator: 'lte', value }); return builder; },
    like(column, pattern) { filters.push({ column, operator: 'like', value: pattern }); return builder; },
    ilike(column, pattern) { filters.push({ column, operator: 'ilike', value: pattern }); return builder; },
    is(column, value) { filters.push({ column, operator: 'is', value }); return builder; },
    in(column, values) { filters.push({ column, operator: 'in', value: values }); return builder; },
    order(column, options = {}) {
      orderBy = { column, ascending: options.ascending ?? true };
      return builder;
    },
    limit(count) {
      limitCount = count;
      return builder;
    },
    async single(): Promise<PostgrestSingleResponse<T>> {
      const result = await execute();
      if (result.error) return { data: null, error: result.error, status: 400, statusText: 'Bad Request' };
      return { data: result.data?.[0] ?? null, error: null, status: 200, statusText: 'OK' };
    },
    async maybeSingle(): Promise<PostgrestSingleResponse<T>> {
      const result = await execute();
      if (result.error) return { data: null, error: result.error, status: 400, statusText: 'Bad Request' };
      return { data: result.data?.[0] ?? null, error: null, status: 200, statusText: 'OK' };
    },
    then<TResult>(onfulfilled?: (value: PostgrestResponse<T>) => TResult): Promise<TResult> {
      return execute().then(onfulfilled);
    },
  };

  async function execute(): Promise<PostgrestResponse<T>> {
    const data = getStorage<T>(storageKey);
    let result = data;

    try {
      if (operation === 'select') {
        result = applyLimit(applyOrder(applyFilters(result)));
        result = applySelect(result);

        let count: number | null = null;
        if (selectOptions.count === 'exact') {
          const all = applyFilters(getStorage<T>(storageKey));
          count = all.length;
        }

        return { data: result, error: null, count, status: 200, statusText: 'OK' };
      }

      if (operation === 'insert') {
        const items = Array.isArray(insertData) ? insertData : [insertData];
        const newItems = items.map(item => ({
          ...item,
          id: (item as Record<string, unknown>).id ?? generateId(),
          created_at: (item as Record<string, unknown>).created_at ?? nowISO(),
          updated_at: nowISO(),
        })) as unknown as T[];
        const updated = [...data, ...newItems];
        setStorage(storageKey, updated);
        return { data: newItems, error: null, count: newItems.length, status: 201, statusText: 'Created' };
      }

      if (operation === 'update') {
        let matchedCount = 0;
        const updated = data.map(row => {
          const matches = filters.every(f => {
            const rowVal = (row as Record<string, unknown>)[f.column];
            return rowVal === f.value;
          });
          if (matches) {
            matchedCount++;
            return { ...row, ...updateData, updated_at: nowISO() };
          }
          return row;
        });
        setStorage(storageKey, updated);
        const matched = updated.filter(row => filters.every(f => (row as Record<string, unknown>)[f.column] === f.value));
        return { data: matched, error: null, count: matchedCount, status: 200, statusText: 'OK' };
      }

      if (operation === 'upsert') {
        const items = Array.isArray(insertData) ? insertData : [insertData];
        const updated = [...data];
        const newItems = items.map((item) => {
          const existingIndex = updated.findIndex((row) => {
            const existing = row as Record<string, unknown>;
            const candidate = item as Record<string, unknown>;
            return upsertConflictColumns.length > 0
              ? upsertConflictColumns.every((column) => existing[column] === candidate[column])
              : existing.id !== undefined && existing.id === candidate.id;
          });
          const existing = existingIndex >= 0
            ? updated[existingIndex] as Record<string, unknown>
            : null;
          const candidate = item as Record<string, unknown>;
          const newItem = {
            ...candidate,
            id: candidate.id ?? existing?.id ?? generateId(),
            created_at: candidate.created_at ?? existing?.created_at ?? nowISO(),
            updated_at: nowISO(),
          } as unknown as T;
          if (existingIndex >= 0) updated[existingIndex] = newItem;
          else updated.push(newItem);
          return newItem;
        });
        setStorage(storageKey, updated);
        return { data: newItems, error: null, count: newItems.length, status: 200, statusText: 'OK' };
      }

      if (operation === 'delete') {
        const beforeCount = data.length;
        const updated = data.filter(row => !filters.every(f => (row as Record<string, unknown>)[f.column] === f.value));
        setStorage(storageKey, updated);
        return { data: null, error: null, count: beforeCount - updated.length, status: 200, statusText: 'OK' };
      }

      return { data: result, error: null, count: result.length, status: 200, statusText: 'OK' };
    } catch (err) {
      return { data: null, error: err as Error, count: null, status: 500, statusText: 'Internal Error' };
    }
  }

  return builder;
}

// ===== Cliente Local (API compatível com Supabase) =====
export const localSupabase = {
  from<T extends { id?: string }>(table: TableName) {
    return createQueryBuilder<T>(table);
  },

  // Auth mock (não usado nesta fase)
  auth: {
    getSession: async () => ({ data: { session: null }, error: null }),
    signInWithPassword: async () => ({ data: { user: null, session: null }, error: new Error('Use auth.ts local') }),
    signOut: async () => ({ error: null }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
  },

  // Realtime mock
  channel: () => ({
    on: () => ({ subscribe: () => {} }),
    subscribe: () => {},
    unsubscribe: () => {},
  }),

  // Storage mock
  storage: {
    from: () => ({
      upload: async () => ({ data: null, error: new Error('Storage not available in local mode') }),
      download: async () => ({ data: null, error: new Error('Storage not available in local mode') }),
      remove: async () => ({ data: null, error: new Error('Storage not available in local mode') }),
      list: async () => ({ data: null, error: new Error('Storage not available in local mode') }),
      getPublicUrl: () => ({ data: { publicUrl: '' } }),
    }),
  },

  // RPC mock
  rpc: async () => ({ data: null, error: new Error('RPC not available in local mode') }),
};

// Helpers de seed
export { STORAGE_KEYS, seedIfEmpty, generateId, nowISO };
export type { PostgrestResponse, PostgrestSingleResponse };

// Tipos auxiliares
interface PostgrestResponse<T> {
  data: T[] | null;
  error: Error | null;
  count: number | null;
  status: number;
  statusText: string;
}

interface PostgrestSingleResponse<T> {
  data: T | null;
  error: Error | null;
  status: number;
  statusText: string;
}