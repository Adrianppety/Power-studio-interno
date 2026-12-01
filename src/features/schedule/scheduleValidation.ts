import { supabase } from '../../supabase/client';
import { MAX_ALUNOS_POR_HORA } from '../../shared/constants';
import type { Class, ClassRecord, Modality } from '../../supabase/types';
import type { ScheduleOccurrence } from './planSchedule';
import { isWeekendDate } from './scheduleDays';

export interface ExistingStudentClass {
  id: string;
  start_time: string;
  end_time: string;
}

export type ClassDisplayStatus = 'scheduled' | 'attended' | 'missed' | 'cancelled';

export function getClassDisplayStatus(
  record: Pick<ClassRecord, 'status' | 'attendance'> | undefined,
): ClassDisplayStatus {
  if (record?.status === 'cancelled') return 'cancelled';
  if (record?.status === 'missed' || record?.attendance === 'absent') return 'missed';
  if (record?.status === 'attended' || record?.attendance === 'present') return 'attended';
  return 'scheduled';
}

export interface HourCapacity {
  hourLabel: string;
  studentCount: number;
  isFull: boolean;
}

export interface PlanScheduleSaveResult {
  classes: Class[];
  replacedExisting: boolean;
  createdNew: boolean;
}

export async function saveStudentPlan(
  studentId: string,
  modality: Modality,
  planId: string,
  startDate: string,
): Promise<void> {
  const { data: enrollment, error: enrollmentError } = await supabase
    .from('student_modalities')
    .select('id')
    .eq('student_id', studentId)
    .eq('modality', modality)
    .maybeSingle();
  if (enrollmentError) throw enrollmentError;

  if (enrollment) {
    const { error } = await supabase
      .from('student_modalities')
      .update({ plan_id: planId, status: 'active' })
      .eq('id', enrollment.id);
    if (error) throw error;
    return;
  }

  const { error } = await supabase.from('student_modalities').insert({
    student_id: studentId,
    modality,
    plan_id: planId,
    start_date: startDate,
    status: 'active',
    notes: null,
  });
  if (error) throw error;
}

export async function savePlanSchedule(
  accountId: string,
  studentId: string,
  modality: Modality,
  planId: string,
  startDate: string,
  occurrences: ScheduleOccurrence[],
): Promise<PlanScheduleSaveResult> {
  const todayDate = new Date();
  const today = `${todayDate.getFullYear()}-${String(todayDate.getMonth() + 1).padStart(2, '0')}-${String(todayDate.getDate()).padStart(2, '0')}`;
  const periodEndDate = new Date(`${startDate}T12:00:00`);
  periodEndDate.setDate(periodEndDate.getDate() + 30);
  const periodEnd = `${periodEndDate.getFullYear()}-${String(periodEndDate.getMonth() + 1).padStart(2, '0')}-${String(periodEndDate.getDate()).padStart(2, '0')}`;
  const firstFutureDate = startDate > today ? startDate : today;
  const futureOccurrences = occurrences.filter((occurrence) => (
    occurrence.date >= firstFutureDate && occurrence.date <= periodEnd
  ));
  if (futureOccurrences.length === 0) {
    throw new Error('Não há aulas futuras do plano dentro do período de 30 dias.');
  }

  const { data: existingData, error: existingError } = await supabase
    .from('classes')
    .select('*')
    .eq('student_id', studentId)
    .eq('modality', modality)
    .eq('plan_id', planId)
    .gte('date', firstFutureDate)
    .lte('date', periodEnd)
    .order('date');
  if (existingError) throw existingError;

  const existingClasses = (existingData ?? []) as Class[];
  const existingIds = existingClasses.map((scheduledClass) => scheduledClass.id);
  let classRecords: ClassRecord[] = [];
  let paidClassIds = new Set<string>();
  if (existingIds.length > 0) {
    const [recordsResult, paymentsResult] = await Promise.all([
      supabase
        .from('class_records')
        .select('class_id,status,attendance,paid,notes,recorded_by')
        .in('class_id', existingIds),
      supabase
        .from('payments')
        .select('class_id')
        .in('class_id', existingIds),
    ]);
    if (recordsResult.error) throw recordsResult.error;
    if (paymentsResult.error) throw paymentsResult.error;
    classRecords = (recordsResult.data ?? []) as ClassRecord[];
    paidClassIds = new Set(
      ((paymentsResult.data ?? []) as Array<{ class_id: string | null }>)
        .flatMap((payment) => payment.class_id ? [payment.class_id] : []),
    );
  }

  const recordsByClassId = new Map(classRecords.map((record) => [record.class_id, record]));
  const classesByTime = new Map(existingClasses.map((scheduledClass) => [
    `${scheduledClass.date}|${scheduledClass.start_time.slice(0, 5)}`,
    scheduledClass,
  ]));
  const matchedIds = new Set<string>();
  const upsertPayloads: Array<Partial<Class>> = [];
  let updatedExisting = false;
  let createdNew = false;

  for (const occurrence of futureOccurrences) {
    const existing = classesByTime.get(`${occurrence.date}|${occurrence.start_time}`);
    const record = existing ? recordsByClassId.get(existing.id) : undefined;
    const hasProtectedRecord = Boolean(
      (existing && paidClassIds.has(existing.id))
      || (record && (
        record.paid
        || record.attendance
        || record.status === 'attended'
        || record.status === 'missed'
        || record.status === 'cancelled'
        || record.notes?.trim()
        || record.recorded_by
      )),
    );

    if (existing && hasProtectedRecord && (
      existing.end_time.slice(0, 5) !== occurrence.end_time
      || existing.account_id !== accountId
    )) {
      throw new Error('Uma das aulas futuras já tem presença, pagamento ou observações registradas e não pode ser alterada automaticamente.');
    }

    const basePayload: Partial<Class> = {
      account_id: accountId,
      student_id: studentId,
      modality,
      plan_id: planId,
      date: occurrence.date,
      start_time: occurrence.start_time,
      end_time: occurrence.end_time,
      source: 'manual',
      slot_id: null,
      exception_id: null,
    };

    if (existing) {
      matchedIds.add(existing.id);
      upsertPayloads.push({
        ...basePayload,
        id: existing.id,
        created_at: existing.created_at,
      });
      if (existing.end_time.slice(0, 5) !== occurrence.end_time || existing.account_id !== accountId) {
        updatedExisting = true;
      }
    } else {
      upsertPayloads.push(basePayload);
      createdNew = true;
    }
  }

  const obsoleteClasses = existingClasses.filter((scheduledClass) => !matchedIds.has(scheduledClass.id));
  const protectedObsoleteClass = obsoleteClasses.find((scheduledClass) => (
    recordsByClassId.has(scheduledClass.id) || paidClassIds.has(scheduledClass.id)
  ));
  if (protectedObsoleteClass) {
    throw new Error('Há uma aula futura deste plano com registros vinculados. Ela precisa ser conferida antes de alterar os dias do plano.');
  }

  await validateScheduleOccurrences(accountId, studentId, futureOccurrences, existingIds);

  const { data: savedClasses, error: saveError } = await supabase
    .from('classes')
    .upsert(upsertPayloads)
    .select('*');
  if (saveError) throw saveError;
  if (!savedClasses || savedClasses.length !== futureOccurrences.length) {
    throw new Error('Nem todas as aulas futuras do plano foram salvas.');
  }

  if (obsoleteClasses.length > 0) {
    const { error: deleteError } = await supabase
      .from('classes')
      .delete()
      .in('id', obsoleteClasses.map((scheduledClass) => scheduledClass.id));
    if (deleteError) {
      throw new Error(`As novas datas foram salvas, mas não foi possível remover as antigas: ${deleteError.message}`);
    }
  }

  return {
    classes: savedClasses as Class[],
    replacedExisting: obsoleteClasses.length > 0 || updatedExisting,
    createdNew,
  };
}

export function hasClassEnded(date: string, endTime: string, now: Date): boolean {
  return new Date(`${date}T${endTime.slice(0, 5)}:00`).getTime() <= now.getTime();
}

export async function validateScheduleOccurrences(
  accountId: string,
  studentId: string,
  occurrences: ScheduleOccurrence[],
  ignoredClassIds: string[] = [],
): Promise<void> {
  const accepted: ScheduleOccurrence[] = [];
  for (const occurrence of occurrences) {
    if (isWeekendDate(occurrence.date)) {
      throw new Error('A agenda não permite agendamentos aos sábados e domingos.');
    }
    const conflict = await findStudentTimeConflict(
      studentId,
      occurrence.date,
      occurrence.start_time,
      occurrence.end_time,
      ignoredClassIds,
    );
    if (conflict) {
      throw new Error(
        `A aluna já tem uma aula em ${occurrence.date}, das ${conflict.start_time.slice(0, 5)} às ${conflict.end_time.slice(0, 5)}.`,
      );
    }

    const batchConflict = accepted.find((acceptedOccurrence) => (
      acceptedOccurrence.date === occurrence.date
      && acceptedOccurrence.start_time < occurrence.end_time
      && occurrence.start_time < acceptedOccurrence.end_time
    ));
    if (batchConflict) {
      throw new Error(`O plano gera duas aulas sobrepostas em ${occurrence.date}. Ajuste os dias ou horários.`);
    }

    const capacity = await getHourCapacity(
      accountId,
      occurrence.date,
      occurrence.start_time,
      occurrence.end_time,
      ignoredClassIds,
    );
    const overlappingBatchCount = accepted.filter((acceptedOccurrence) => (
      acceptedOccurrence.date === occurrence.date
      && acceptedOccurrence.start_time < occurrence.end_time
      && occurrence.start_time < acceptedOccurrence.end_time
    )).length;
    if (capacity.studentCount + overlappingBatchCount >= MAX_ALUNOS_POR_HORA) {
      throw new Error(
        `Não há mais vaga: o horário ${capacity.hourLabel} já atingiu o limite de ${MAX_ALUNOS_POR_HORA} alunos no dia ${occurrence.date}.`,
      );
    }

    accepted.push(occurrence);
  }
}

export async function findStudentTimeConflict(
  studentId: string,
  date: string,
  startTime: string,
  endTime: string,
  ignoredClassIds: string[] = [],
): Promise<ExistingStudentClass | null> {
  const { data, error } = await supabase
    .from('classes')
    .select('id,start_time,end_time')
    .eq('student_id', studentId)
    .eq('date', date);
  if (error) throw error;

  return ((data ?? []) as ExistingStudentClass[]).find((scheduledClass) => {
    if (ignoredClassIds.includes(scheduledClass.id)) return false;
    const existingStart = scheduledClass.start_time.slice(0, 5);
    const existingEnd = scheduledClass.end_time.slice(0, 5);
    return existingStart < endTime && startTime < existingEnd;
  }) ?? null;
}

export async function getHourCapacity(
  accountId: string,
  date: string,
  startTime: string,
  endTime: string,
  ignoredClassIds: string[] = [],
): Promise<HourCapacity> {
  const { data, error } = await supabase
    .from('classes')
    .select('id,start_time,end_time')
    .eq('account_id', accountId)
    .eq('date', date);
  if (error) throw error;

  const start = timeToMinutes(startTime);
  const end = timeToMinutes(endTime);
  const firstHour = Math.floor(start / 60) * 60;
  const lastHour = Math.floor((end - 1) / 60) * 60;
  const ignoredIds = new Set(ignoredClassIds);
  const existingClasses = ((data ?? []) as ExistingStudentClass[])
    .filter((scheduledClass) => !ignoredIds.has(scheduledClass.id));
  let capacity: HourCapacity | null = null;

  for (let hourStart = firstHour; hourStart <= lastHour; hourStart += 60) {
    const hourEnd = hourStart + 60;
    const studentCount = existingClasses.filter((scheduledClass) => {
      const classStart = timeToMinutes(scheduledClass.start_time);
      const classEnd = timeToMinutes(scheduledClass.end_time);
      return classStart < hourEnd && hourStart < classEnd;
    }).length;

    if (!capacity || studentCount > capacity.studentCount) {
      capacity = {
        hourLabel: `${formatTime(hourStart)}–${formatTime(hourEnd)}`,
        studentCount,
        isFull: studentCount >= MAX_ALUNOS_POR_HORA,
      };
    }
  }

  if (!capacity) {
    throw new Error('Não foi possível calcular a lotação do horário selecionado.');
  }
  return capacity;
}

function timeToMinutes(time: string): number {
  const [hours, minutes] = time.slice(0, 5).split(':').map(Number);
  return hours * 60 + minutes;
}

function formatTime(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}
