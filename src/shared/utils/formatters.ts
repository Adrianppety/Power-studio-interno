// Formatadores para moeda, datas, etc.

/**
 * Formata centavos para BRL (R$ 1.234,56)
 */
export function formatBRL(cents: number | null | undefined): string {
  if (cents === null || cents === undefined) return 'R$ 0,00';
  const reais = cents / 100;
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(reais);
}

/**
 * Parse BRL string para centavos
 * Ex: "R$ 1.234,56" -> 123456
 */
export function parseBRL(value: string): number {
  const cleaned = value.replace(/[^\d,]/g, '').replace(',', '.');
  const num = parseFloat(cleaned);
  return isNaN(num) ? 0 : Math.round(num * 100);
}

/**
 * Formata data para dd/mm/aaaa
 */
export function formatDateBR(date: string | Date | null | undefined): string {
  if (!date) return '';
  const d = typeof date === 'string' ? new Date(date + 'T00:00:00') : date;
  return d.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

/**
 * Formata data para YYYY-MM-DD (input date)
 */
export function formatDateISO(date: string | Date | null | undefined): string {
  if (!date) return '';
  const d = typeof date === 'string' ? new Date(date + 'T00:00:00') : date;
  return d.toISOString().split('T')[0];
}

/**
 * Formata hora para HH:mm
 */
export function formatTime(time: string | null | undefined): string {
  if (!time) return '';
  return time.slice(0, 5);
}

/**
 * Formata data e hora para dd/mm/aaaa HH:mm
 */
export function formatDateTimeBR(date: string | Date, time: string): string {
  return `${formatDateBR(date)} ${formatTime(time)}`;
}

/**
 * Parse dd/mm/aaaa para Date
 */
export function parseDateBR(value: string): Date | null {
  const match = value.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) return null;
  const [, day, month, year] = match;
  return new Date(`${year}-${month}-${day}T00:00:00`);
}

/**
 * Obtém label da modalidade
 */
export function getModalityLabel(modality: string): string {
  const labels: Record<string, string> = {
    pilates: 'Pilates',
    fisio: 'Fisio',
    karate: 'Karatê',
    kick: 'Kickbox',
  };
  return labels[modality] || modality;
}

/**
 * Obtém cor da modalidade para badge
 */
export function getModalityColor(modality: string): string {
  const colors: Record<string, string> = {
    pilates: 'bg-purple-100 text-purple-700',
    fisio: 'bg-blue-100 text-blue-700',
    karate: 'bg-orange-100 text-orange-700',
    kick: 'bg-red-100 text-red-700',
  };
  return colors[modality] || 'bg-gray-100 text-gray-700';
}

/**
 * Obtém label do status da aula (Pilates)
 */
export function getClassStatusLabel(status: string | null): string {
  const labels: Record<string, string> = {
    scheduled: 'Agendada',
    attended: 'Foi',
    missed: 'Faltou',
    cancelled: 'Cancelada',
  };
  return status ? labels[status] : '—';
}

/**
 * Obtém cor do status da aula
 */
export function getClassStatusColor(status: string | null): string {
  const colors: Record<string, string> = {
    scheduled: 'bg-gray-100 text-gray-700',
    attended: 'bg-green-100 text-green-700',
    missed: 'bg-red-100 text-red-700',
    cancelled: 'bg-yellow-100 text-yellow-700',
  };
  return status ? colors[status] : 'bg-gray-100 text-gray-700';
}

/**
 * Obtém label da presença (Karatê)
 */
export function getAttendanceLabel(attendance: string | null): string {
  const labels: Record<string, string> = {
    present: 'Presente',
    absent: 'Ausente',
  };
  return attendance ? labels[attendance] : '—';
}

/**
 * Obtém cor da presença
 */
export function getAttendanceColor(attendance: string | null): string {
  const colors: Record<string, string> = {
    present: 'bg-green-100 text-green-700',
    absent: 'bg-red-100 text-red-700',
  };
  return attendance ? colors[attendance] : 'bg-gray-100 text-gray-700';
}

/**
 * Gera UUID v4 simples (para uso client-side se necessário)
 */
export function generateId(): string {
  return crypto.randomUUID();
}

/**
 * Debounce function
 */
export function debounce<T extends (...args: unknown[]) => unknown>(
  fn: T,
  delay: number
): (...args: Parameters<T>) => void {
  let timeoutId: ReturnType<typeof setTimeout>;
  return (...args: Parameters<T>) => {
    clearTimeout(timeoutId);
    timeoutId = setTimeout(() => fn(...args), delay);
  };
}

/**
 * Classe utilitária para combinar classNames (similar a clsx)
 */
export function cn(...classes: (string | boolean | undefined | null)[]): string {
  return classes.filter(Boolean).join(' ');
}