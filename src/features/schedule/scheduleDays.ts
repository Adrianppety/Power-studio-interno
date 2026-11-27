export function isWeekendDate(date: string): boolean {
  const weekday = new Date(`${date}T12:00:00`).getDay();
  return weekday === 0 || weekday === 6;
}

export function normalizeScheduleDate(date: string): string {
  const normalized = new Date(`${date}T12:00:00`);
  if (normalized.getDay() === 6) normalized.setDate(normalized.getDate() + 2);
  if (normalized.getDay() === 0) normalized.setDate(normalized.getDate() + 1);
  return formatScheduleDate(normalized);
}

export function shiftScheduleDate(date: string, weekdays: number): string {
  const shifted = new Date(`${date}T12:00:00`);
  const direction = Math.sign(weekdays);
  let weekdaysRemaining = Math.abs(weekdays);

  while (weekdaysRemaining > 0) {
    shifted.setDate(shifted.getDate() + direction);
    if (!isWeekendDate(formatScheduleDate(shifted))) weekdaysRemaining -= 1;
  }

  return formatScheduleDate(shifted);
}

function formatScheduleDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}
