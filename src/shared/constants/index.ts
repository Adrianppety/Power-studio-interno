// Constantes globais do sistema
export const TEST_PASSWORD = '1234'; // ⚠️ Trocar aqui quando migrar para Supabase Auth

export const MODALIDADES = [
  { id: 'pilates', label: 'Pilates', color: 'bg-purple-100 text-purple-700' },
  { id: 'fisio', label: 'Fisio', color: 'bg-blue-100 text-blue-700' },
  { id: 'karate', label: 'Karatê', color: 'bg-orange-100 text-orange-700' },
  { id: 'kick', label: 'Kickbox', color: 'bg-red-100 text-red-700' },
] as const;

export type Modalidade = typeof MODALIDADES[number]['id'];

export const DIAS_SEMANA = [
  { id: 0, label: 'Domingo', short: 'Dom' },
  { id: 1, label: 'Segunda', short: 'Seg' },
  { id: 2, label: 'Terça', short: 'Ter' },
  { id: 3, label: 'Quarta', short: 'Qua' },
  { id: 4, label: 'Quinta', short: 'Qui' },
  { id: 5, label: 'Sexta', short: 'Sex' },
  { id: 6, label: 'Sábado', short: 'Sáb' },
] as const;

export const HORARIOS_PERMITIDOS = [
  // Manhã: 7h às 11h
  '07:00', '07:30', '08:00', '08:30', '09:00', '09:30', '10:00', '10:30', '11:00',
  // Tarde/noite: 14h às 20h
  '14:00', '14:30', '15:00', '15:30', '16:00', '16:30', '17:00', '17:30', '18:00', '18:30', '19:00', '19:30', '20:00',
] as const;

export const MAX_ALUNOS_POR_HORA = 5;
export const PILATES_SINGLE_CLASS_PRICE_CENTS = 5000;

export const PLANO_FREQUENCIA_OPCOES = [
  { value: 'weekly_1', label: '1x por semana' },
  { value: 'weekly_2', label: '2x por semana' },
  { value: 'weekly_3', label: '3x por semana' },
  { value: 'monthly_tue_thu', label: 'Mensal (Ter/Qui)' },
] as const;

export const CLASS_STATUS = [
  { value: 'scheduled', label: 'Agendada', color: 'bg-gray-100 text-gray-700' },
  { value: 'attended', label: 'Foi', color: 'bg-green-100 text-green-700' },
  { value: 'missed', label: 'Faltou', color: 'bg-red-100 text-red-700' },
  { value: 'cancelled', label: 'Cancelada', color: 'bg-yellow-100 text-yellow-700' },
] as const;

export const KARATE_ATTENDANCE = [
  { value: 'present', label: 'Presente', color: 'bg-green-100 text-green-700' },
  { value: 'absent', label: 'Ausente', color: 'bg-red-100 text-red-700' },
] as const;

export const PAYMENT_STATUS = [
  { value: 'paid', label: 'Pago', color: 'bg-green-100 text-green-700' },
  { value: 'pending', label: 'Pendente', color: 'bg-yellow-100 text-yellow-700' },
] as const;