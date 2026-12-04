// Tipos TypeScript baseados no schema do Supabase (PostgreSQL)

// Database type para o Supabase client
export interface Database {
  public: {
    Tables: {
      accounts: {
        Row: Account;
        Insert: Omit<Account, 'id' | 'created_at' | 'updated_at'>;
        Update: Partial<Omit<Account, 'id' | 'created_at' | 'updated_at'>>;
      };
      students: {
        Row: Student;
        Insert: Omit<Student, 'id' | 'created_at' | 'updated_at'>;
        Update: Partial<Omit<Student, 'id' | 'created_at' | 'updated_at'>>;
      };
      student_modalities: {
        Row: StudentModality;
        Insert: Omit<StudentModality, 'id' | 'created_at' | 'updated_at'>;
        Update: Partial<Omit<StudentModality, 'id' | 'created_at' | 'updated_at'>>;
      };
      monthly_charges: {
        Row: MonthlyCharge;
        Insert: Omit<MonthlyCharge, 'id' | 'created_at'>;
        Update: Partial<Omit<MonthlyCharge, 'id' | 'created_at'>>;
      };
      evolution_notes: {
        Row: EvolutionNote;
        Insert: Omit<EvolutionNote, 'id' | 'created_at'>;
        Update: Partial<Omit<EvolutionNote, 'id' | 'created_at'>>;
      };
      plans: {
        Row: Plan;
        Insert: Omit<Plan, 'id' | 'created_at' | 'updated_at'>;
        Update: Partial<Omit<Plan, 'id' | 'created_at' | 'updated_at'>>;
      };
      schedule_slots: {
        Row: ScheduleSlot;
        Insert: Omit<ScheduleSlot, 'id' | 'created_at'>;
        Update: Partial<Omit<ScheduleSlot, 'id' | 'created_at'>>;
      };
      schedule_exceptions: {
        Row: ScheduleException;
        Insert: Omit<ScheduleException, 'id'>;
        Update: Partial<Omit<ScheduleException, 'id'>>;
      };
      classes: {
        Row: Class;
        Insert: Omit<Class, 'id' | 'created_at'>;
        Update: Partial<Omit<Class, 'id' | 'created_at'>>;
      };
      class_records: {
        Row: ClassRecord;
        Insert: Omit<ClassRecord, 'id' | 'recorded_at'>;
        Update: Partial<Omit<ClassRecord, 'id' | 'recorded_at'>>;
      };
      payments: {
        Row: Payment;
        Insert: Omit<Payment, 'id' | 'created_at'>;
        Update: Partial<Omit<Payment, 'id' | 'created_at'>>;
      };
      fisio_repasse_config: {
        Row: FisioRepasseConfig;
        Insert: Omit<FisioRepasseConfig, 'id' | 'updated_at'>;
        Update: Partial<Omit<FisioRepasseConfig, 'id' | 'updated_at'>>;
      };
    };
  };
}

export type AccountRole = 'admin' | 'employee';
export type EmployeeModality = 'pilates' | 'karate' | 'kick';

export interface Account {
  id: string;
  user_id?: string | null;
  email?: string | null;
  login_name?: string | null;
  name: string;
  role: AccountRole;
  modality: EmployeeModality | null;
  commission_pct: number;
  created_at: string;
  updated_at: string;
}

export interface Student {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  birth_date: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export type StudentModalityStatus = 'active' | 'paused' | 'cancelled';
export type Modality = 'pilates' | 'fisio' | 'karate' | 'kick';

export interface StudentModality {
  id: string;
  student_id: string;
  modality: Modality;
  plan_id: string | null;
  start_date: string;
  status: StudentModalityStatus;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface EvolutionNote {
  id: string;
  student_id: string;
  modality: Modality;
  account_id: string;
  note: string;
  created_at: string;
}

export interface Plan {
  id: string;
  modality: Modality;
  name: string;
  frequency: string;
  price_cents: number;
  description: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface ScheduleSlot {
  id: string;
  account_id: string;
  modality: 'pilates' | 'fisio';
  weekday: number; // 0-6
  start_time: string; // HH:MM
  end_time: string; // HH:MM
  max_students: number;
  is_active: boolean;
  created_at: string;
}

export type ScheduleExceptionAction = 'cancel' | 'reschedule' | 'extra';

export interface ScheduleException {
  id: string;
  slot_id: string;
  date: string; // YYYY-MM-DD
  action: ScheduleExceptionAction;
  new_start_time: string | null;
  new_end_time: string | null;
  notes: string | null;
}

export type ClassSource = 'slot' | 'exception' | 'manual';

export interface Class {
  id: string;
  account_id: string;
  student_id: string;
  modality: Modality;
  plan_id: string | null;
  date: string; // YYYY-MM-DD
  start_time: string; // HH:MM
  end_time: string; // HH:MM
  source: ClassSource;
  slot_id: string | null;
  exception_id: string | null;
  created_at: string;
}

export type ClassStatus = 'scheduled' | 'attended' | 'missed' | 'cancelled';
export type KarateAttendance = 'present' | 'absent';

export interface ClassRecord {
  id: string;
  class_id: string;
  // Pilates
  status: ClassStatus | null;
  paid: boolean | null;
  discount_cents: number | null;
  plan_used: boolean | null;
  // Karatê
  attendance: KarateAttendance | null;
  // Comum
  notes: string | null;
  recorded_by: string | null;
  recorded_at: string | null;
}

export type PaymentMethod = 'pix' | 'cash' | 'card' | 'transfer' | 'other';

export interface MonthlyCharge {
  id: string;
  student_id: string;
  modality: Modality;
  plan_id: string | null;
  period_start: string;
  period_end: string;
  plan_name: string;
  amount_due_cents: number;
  created_at: string;
}

export interface Payment {
  id: string;
  class_id: string | null;
  payment_method: PaymentMethod;
  student_id: string;
  account_id: string;
  modality: Modality;
  amount_cents: number;
  date: string; // YYYY-MM-DD
  period_start: string | null;
  period_end: string | null;
  notes: string | null;
  created_at: string;
}

export interface FisioRepasseConfig {
  id: string;
  repasse_day: number; // 1-28
  updated_at: string;
}

// Tipos para queries com joins
export interface ClassWithDetails extends Class {
  student?: Student;
  account?: Account;
  plan?: Plan;
  record?: ClassRecord;
}

export interface StudentWithModalities extends Student {
  modalities?: StudentModality[];
}

export interface AccountWithCommission extends Account {
  commission_pct: number;
}