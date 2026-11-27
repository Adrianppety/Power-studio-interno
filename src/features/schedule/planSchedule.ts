import type { Plan } from '../../supabase/types';

export interface PlanScheduleSlot {
  weekday: number;
  start_time: string;
  end_time: string;
}

export interface ScheduleOccurrence extends PlanScheduleSlot {
  date: string;
}

export function getPlanSessionCount(plan: Plan): number {
  if (plan.modality === 'fisio') return 1;
  if (plan.frequency === 'monthly_tue_thu') return 2;
  const weeklyCount = /^weekly_(\d+)$/.exec(plan.frequency)?.[1];
  const count = Number(weeklyCount);
  if (!Number.isInteger(count) || count < 1 || count > 7) {
    throw new Error(`O plano "${plan.name}" tem uma frequência não reconhecida.`);
  }
  return count;
}

export function createDefaultPlanSlots(
  plan: Plan,
  startDate: string,
  startTime: string,
  endTime: string,
): PlanScheduleSlot[] {
  if (plan.frequency === 'monthly_tue_thu') {
    return [2, 4].map((weekday) => ({ weekday, start_time: startTime, end_time: endTime }));
  }
  const weekday = new Date(`${startDate}T12:00:00`).getDay();
  return Array.from({ length: getPlanSessionCount(plan) }, (_, index) => ({
    weekday: (weekday + index * 2) % 7,
    start_time: startTime,
    end_time: endTime,
  }));
}

export function generatePlanOccurrences(
  plan: Plan,
  startDate: string,
  slots: PlanScheduleSlot[],
): ScheduleOccurrence[] {
  const requiredSlots = getPlanSessionCount(plan);
  if (slots.length !== requiredSlots) {
    throw new Error(`Este plano precisa de ${requiredSlots} horário(s) semanal(is).`);
  }

  for (const slot of slots) {
    if (!Number.isInteger(slot.weekday) || slot.weekday < 0 || slot.weekday > 6) {
      throw new Error('Selecione um dia válido para cada aula do plano.');
    }
    if (slot.start_time >= slot.end_time) {
      throw new Error('O horário final precisa ser depois do horário inicial em cada aula.');
    }
  }

  if (plan.frequency !== 'monthly_tue_thu' && plan.modality !== 'fisio') {
    const weekdays = slots.map((slot) => slot.weekday);
    if (new Set(weekdays).size !== weekdays.length) {
      throw new Error('Escolha dias diferentes para cada aula semanal do plano.');
    }
  }

  const start = new Date(`${startDate}T12:00:00`);
  const [year, month] = startDate.split('-').map(Number);
  const monthEnd = new Date(year, month, 0, 12);
  const occurrences: ScheduleOccurrence[] = [];

  slots.forEach((slot) => {
    const firstOccurrence = new Date(start);
    if (plan.modality === 'fisio') {
      occurrences.push({ ...slot, date: startDate });
      return;
    }
    const daysUntilWeekday = (slot.weekday - firstOccurrence.getDay() + 7) % 7;
    firstOccurrence.setDate(firstOccurrence.getDate() + daysUntilWeekday);

    for (const date = new Date(firstOccurrence); date <= monthEnd; date.setDate(date.getDate() + 7)) {
      occurrences.push({
        ...slot,
        date: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`,
      });
    }
  });

  return occurrences.sort((left, right) => (
    left.date.localeCompare(right.date)
    || left.start_time.localeCompare(right.start_time)
  ));
}

