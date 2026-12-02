import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { MessageCircle } from 'lucide-react';
import type { Account, Class, ClassRecord, EvolutionNote, Modality, MonthlyCharge, Payment, PaymentMethod, Plan, Student, StudentModality } from '../../supabase/types';
import { supabase } from '../../supabase/client';
import { Badge, Button, Modal, Textarea } from '../../shared/components';
import { MODALIDADES } from '../../shared/constants';
import { formatBRL, formatDateBR, getModalityLabel } from '../../shared/utils/formatters';
import { useCurrentTime } from '../../shared/hooks/useCurrentTime';
import { useAuth } from '../../shared/hooks/useAuth';
import { getPlanSessionCount } from '../schedule/planSchedule';
import { ScheduleClassActionsModal } from '../schedule/ScheduleClassActionsModal';

interface StudentDetailData {
  enrollments: StudentModality[];
  classes: Class[];
  classRecords: Array<Pick<ClassRecord, 'class_id' | 'status' | 'attendance'>>;
}

interface StudentFinanceHistory {
  monthlyCharges: MonthlyCharge[];
  payments: Payment[];
}

interface StudentEvolutionHistory {
  notes: EvolutionNote[];
  accounts: Array<Pick<Account, 'id' | 'name'>>;
}

const paymentMethodLabels: Record<PaymentMethod, string> = {
  pix: 'Pix',
  cash: 'Dinheiro',
  card: 'Cartão',
  transfer: 'Transferência',
  other: 'Outro',
};

function getWhatsAppPhone(phone: string | null): string | null {
  const digits = phone?.replace(/\D/g, '').replace(/^0/, '') ?? '';
  if (!digits) return null;

  const international = digits.length === 10 || digits.length === 11
    ? `55${digits}`
    : digits;
  return international.length >= 11 && international.length <= 15 ? international : null;
}

export function StudentDetailModal({
  student,
  modality,
  onClose,
}: {
  student: Student;
  modality?: Modality;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const { account } = useAuth();
  const [selectedClass, setSelectedClass] = useState<Class | null>(null);
  const [actionMessage, setActionMessage] = useState('');
  const [evolutionText, setEvolutionText] = useState('');
  const currentTime = useCurrentTime();
  const monthStart = `${currentTime.getFullYear()}-${String(currentTime.getMonth() + 1).padStart(2, '0')}-01`;
  const monthEnd = `${currentTime.getFullYear()}-${String(currentTime.getMonth() + 1).padStart(2, '0')}-${String(new Date(currentTime.getFullYear(), currentTime.getMonth() + 1, 0).getDate()).padStart(2, '0')}`;
  const monthLabel = currentTime.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
  const canViewPilatesEvolution = !modality || modality === 'pilates';

  const detailQuery = useQuery<StudentDetailData>({
    queryKey: ['student-detail', student.id, modality, monthStart],
    queryFn: async () => {
      const [enrollmentsResult, classesResult] = await Promise.all([
        supabase
          .from('student_modalities')
          .select('*')
          .eq('student_id', student.id),
        supabase
          .from('classes')
          .select('*')
          .eq('student_id', student.id)
          .gte('date', monthStart)
          .lte('date', monthEnd)
          .order('date')
          .order('start_time'),
      ]);
      if (enrollmentsResult.error) throw enrollmentsResult.error;
      if (classesResult.error) throw classesResult.error;

      const classes = classesResult.data as Class[];
      let classRecords: StudentDetailData['classRecords'] = [];
      if (classes.length > 0) {
        const classRecordsResult = await supabase
          .from('class_records')
          .select('class_id,status,attendance')
          .in('class_id', classes.map((scheduledClass) => scheduledClass.id));
        if (classRecordsResult.error) throw classRecordsResult.error;
        classRecords = classRecordsResult.data as StudentDetailData['classRecords'];
      }

      return {
        enrollments: (enrollmentsResult.data as StudentModality[])
          .filter((enrollment) => !modality || enrollment.modality === modality),
        classes,
        classRecords,
      };
    },
  });

  const plansQuery = useQuery<Plan[]>({
    queryKey: ['student-detail-plans'],
    queryFn: async () => {
      const { data, error } = await supabase.from('plans').select('*').order('name');
      if (error) throw error;
      return data as Plan[];
    },
  });

  const evolutionQuery = useQuery<StudentEvolutionHistory>({
    queryKey: ['student-evolution', student.id],
    enabled: canViewPilatesEvolution
      && detailQuery.data?.enrollments.some((enrollment) => enrollment.modality === 'pilates') === true,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('evolution_notes')
        .select('*')
        .eq('student_id', student.id)
        .eq('modality', 'pilates')
        .order('created_at', { ascending: false });
      if (error) throw error;

      const notes = data as EvolutionNote[];
      const accountIds = [...new Set(notes.map((note) => note.account_id))];
      if (accountIds.length === 0) return { notes, accounts: [] };

      const accountsResult = await supabase
        .from('accounts')
        .select('id,name')
        .in('id', accountIds);
      if (accountsResult.error) throw accountsResult.error;
      return {
        notes,
        accounts: accountsResult.data as Array<Pick<Account, 'id' | 'name'>>,
      };
    },
  });

  const addEvolutionMutation = useMutation({
    mutationFn: async (noteText: string) => {
      const note = noteText.trim();
      if (!note) throw new Error('Escreva uma observação antes de registrar.');
      if (!account?.id) throw new Error('Não foi possível identificar a conta atual.');

      const { error } = await supabase.from('evolution_notes').insert({
        student_id: student.id,
        modality: 'pilates',
        account_id: account.id,
        note,
      });
      if (error) throw error;
    },
    onSuccess: async () => {
      setEvolutionText('');
      await queryClient.invalidateQueries({ queryKey: ['student-evolution', student.id] });
    },
  });

  const financeHistoryQuery = useQuery<StudentFinanceHistory>({
    queryKey: ['student-financial-history', student.id],
    queryFn: async () => {
      const [chargesResult, paymentsResult] = await Promise.all([
        supabase
          .from('monthly_charges')
          .select('*')
          .eq('student_id', student.id)
          .order('period_start', { ascending: false }),
        supabase
          .from('payments')
          .select('*')
          .eq('student_id', student.id)
          .order('date', { ascending: false }),
      ]);
      if (chargesResult.error) throw chargesResult.error;
      if (paymentsResult.error) throw paymentsResult.error;
      return {
        monthlyCharges: chargesResult.data as MonthlyCharge[],
        payments: paymentsResult.data as Payment[],
      };
    },
  });

  const { data, isLoading, isError, error } = detailQuery;
  const plans = plansQuery.data ?? [];
  const hasPilatesEnrollment = (data?.enrollments ?? []).some((enrollment) => enrollment.modality === 'pilates');
  const evolutionAccountsById = new Map((evolutionQuery.data?.accounts ?? []).map((item) => [item.id, item.name]));
  const whatsAppPhone = getWhatsAppPhone(student.phone);

  return (
    <Modal isOpen onClose={onClose} title={`Ficha de ${student.name}`} size="xl">
      <div className="space-y-5">
        <div className="flex flex-col gap-3 rounded-lg bg-surface-50 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="text-sm">
            <p><span className="font-medium">Telefone:</span> {student.phone || 'Não informado'}</p>
            {student.birth_date && <p className="mt-1"><span className="font-medium">Nascimento:</span> {formatDateBR(student.birth_date)}</p>}
            {student.notes && <p className="mt-1"><span className="font-medium">Observações:</span> {student.notes}</p>}
          </div>
          {whatsAppPhone ? (
            <a
              href={`https://wa.me/${whatsAppPhone}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex flex-shrink-0 items-center justify-center gap-2 rounded-lg bg-green-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-green-700 focus:outline-none focus:ring-2 focus:ring-green-500 focus:ring-offset-2"
            >
              <MessageCircle className="h-4 w-4" />
              Chamar no WhatsApp
            </a>
          ) : (
            <p className="text-xs text-surface-500">Cadastre um telefone válido para chamar no WhatsApp.</p>
          )}
        </div>

        {isLoading || plansQuery.isLoading ? (
          <p className="py-6 text-center text-sm text-surface-500">Carregando ficha...</p>
        ) : isError || plansQuery.isError ? (
          <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700" role="alert">
            Não foi possível carregar a ficha: {((error ?? plansQuery.error) as Error).message}
          </p>
        ) : (
          <div className="space-y-4">
            {data?.enrollments.length ? data.enrollments.map((enrollment) => {
              const label = getModalityLabel(enrollment.modality);
              const plan = plans.find((item) => item.id === enrollment.plan_id);
              const weeklySessionCount = plan && plan.modality !== 'fisio'
                ? getPlanSessionCount(plan)
                : null;
              const cancelledClassIds = new Set(
                data.classRecords
                  .filter((record) => record.status === 'cancelled')
                  .map((record) => record.class_id),
              );
              const missedClassIds = new Set(
                data.classRecords
                  .filter((record) => record.status === 'missed' || record.attendance === 'absent')
                  .map((record) => record.class_id),
              );
              const attendedClassIds = new Set(
                data.classRecords
                  .filter((record) => record.status === 'attended' || record.attendance === 'present')
                  .map((record) => record.class_id),
              );
              const modalityClasses = data.classes.filter((scheduledClass) => (
                scheduledClass.modality === enrollment.modality
                && scheduledClass.date >= enrollment.start_date
              ));
              const missedClasses = modalityClasses.filter((scheduledClass) => (
                missedClassIds.has(scheduledClass.id)
              ));
              const completedClasses = modalityClasses.filter((scheduledClass) => (
                attendedClassIds.has(scheduledClass.id)
              )).length;
              const scheduledClasses = modalityClasses.filter((scheduledClass) => (
                !cancelledClassIds.has(scheduledClass.id)
                && !missedClassIds.has(scheduledClass.id)
                && !attendedClassIds.has(scheduledClass.id)
              )).length;
              const cancelledClasses = modalityClasses.filter((scheduledClass) => (
                cancelledClassIds.has(scheduledClass.id)
              )).length;
              const monthlyTarget = modalityClasses.length;
              const progressPercentage = monthlyTarget > 0
                ? Math.min((completedClasses / monthlyTarget) * 100, 100)
                : 0;

              return (
                <section key={enrollment.id} className="rounded-xl border border-surface-200 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-semibold text-surface-900">{label}</h3>
                    <Badge variant={enrollment.status === 'active' ? 'success' : 'warning'}>
                      {enrollment.status === 'active' ? 'Ativa' : enrollment.status === 'paused' ? 'Pausada' : 'Cancelada'}
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs text-surface-500">
                    Desde {formatDateBR(enrollment.start_date)}
                  </p>

                  <div className="mt-3 rounded-lg bg-surface-50 px-3 py-2 text-sm text-surface-700">
                    <p>
                      <span className="font-medium">Frequência:</span>{' '}
                      {weeklySessionCount !== null
                        ? `${weeklySessionCount} ${weeklySessionCount === 1 ? 'aula' : 'aulas'} por semana`
                        : plan ? 'Por sessão' : 'Não definida'}
                    </p>
                  </div>
                  <div className="mt-3 rounded-xl border border-primary-100 bg-primary-50 p-4">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-semibold text-surface-900">Progresso de {monthLabel}</p>
                        <p className="mt-1 text-sm text-surface-700">
                          <span className="font-bold text-primary-700">
                            {String(completedClasses).padStart(2, '0')}
                          </span>
                          {' '}de {String(monthlyTarget).padStart(2, '0')} aulas concluídas
                        </p>
                        <p className="mt-1 text-xs text-surface-600">
                          Agendadas {scheduledClasses} · Faltas {missedClasses.length} · Canceladas {cancelledClasses}
                        </p>
                      </div>
                    </div>
                    <div
                      className="mt-3 h-3 overflow-hidden rounded-full bg-white"
                      role="progressbar"
                      aria-label={`Progresso das aulas de ${monthLabel}`}
                      aria-valuemin={0}
                      aria-valuemax={monthlyTarget}
                      aria-valuenow={Math.min(completedClasses, monthlyTarget)}
                    >
                      <div
                        className="h-full rounded-full bg-primary-600 transition-all"
                        style={{ width: `${progressPercentage}%` }}
                      />
                    </div>
                  </div>
                  {missedClasses.length > 0 && (
                    <div className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3">
                      <p className="text-sm font-semibold text-red-800">Aulas com falta neste mês</p>
                      <ul className="mt-2 space-y-2">
                        {missedClasses.map((scheduledClass) => (
                          <li
                            key={scheduledClass.id}
                            className="flex flex-wrap items-center justify-between gap-2 text-sm text-red-800"
                          >
                            <span>
                              {formatDateBR(scheduledClass.date)} · {scheduledClass.start_time.slice(0, 5)}
                            </span>
                            {enrollment.modality !== 'karate' && enrollment.modality !== 'kick' && (
                              <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                onClick={() => {
                                  setActionMessage('');
                                  setSelectedClass(scheduledClass);
                                }}
                              >
                                Remarcar aula
                              </Button>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </section>
              );
            }) : (
              <p className="py-6 text-center text-sm text-surface-500">
                Nenhuma modalidade vinculada a esta aluna.
              </p>
            )}
          </div>
        )}

        {canViewPilatesEvolution && hasPilatesEnrollment && (
          <section className="space-y-3 border-t border-surface-100 pt-4">
            <div>
              <h3 className="font-semibold text-surface-900">Ficha evolutiva · Pilates</h3>
              <p className="mt-1 text-xs text-surface-500">
                Registre observações sobre o progresso da aluna. O histórico fica vinculado ao Pilates.
              </p>
            </div>
            <form
              className="space-y-3"
              onSubmit={(event) => {
                event.preventDefault();
                addEvolutionMutation.mutate(evolutionText);
              }}
            >
              <Textarea
                label="Nova observação"
                rows={3}
                value={evolutionText}
                onChange={(event) => setEvolutionText(event.target.value)}
                placeholder="Descreva o progresso observado..."
                disabled={addEvolutionMutation.isPending}
              />
              {addEvolutionMutation.isError && (
                <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700" role="alert">
                  Não foi possível registrar a evolução: {(addEvolutionMutation.error as Error).message}
                </p>
              )}
              <div className="flex justify-end">
                <Button type="submit" loading={addEvolutionMutation.isPending} disabled={!evolutionText.trim()}>
                  Registrar evolução
                </Button>
              </div>
            </form>

            {evolutionQuery.isLoading ? (
              <p className="py-3 text-center text-sm text-surface-500">Carregando evoluções...</p>
            ) : evolutionQuery.isError ? (
              <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700" role="alert">
                Não foi possível carregar as evoluções: {(evolutionQuery.error as Error).message}
              </p>
            ) : evolutionQuery.data?.notes.length ? (
              <ol className="space-y-2">
                {evolutionQuery.data.notes.map((note) => (
                  <li key={note.id} className="rounded-lg border border-surface-200 p-3">
                    <p className="whitespace-pre-wrap text-sm text-surface-800">{note.note}</p>
                    <p className="mt-2 text-xs text-surface-500">
                      {formatDateBR(note.created_at.slice(0, 10))} · {new Date(note.created_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                      {' · '}{evolutionAccountsById.get(note.account_id) ?? 'Equipe'}
                    </p>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="rounded-lg border border-surface-200 p-4 text-sm text-surface-500">
                Nenhuma evolução registrada para esta aluna.
              </p>
            )}
          </section>
        )}

        <section className="space-y-3 border-t border-surface-100 pt-4">
          <div>
            <h3 className="font-semibold text-surface-900">Histórico financeiro</h3>
            <p className="mt-1 text-xs text-surface-500">Mensalidades, pagamentos recebidos e valores em aberto.</p>
          </div>
          {financeHistoryQuery.isLoading ? (
            <p className="py-4 text-center text-sm text-surface-500">Carregando histórico financeiro...</p>
          ) : financeHistoryQuery.isError ? (
            <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700" role="alert">
              Não foi possível carregar o histórico financeiro: {(financeHistoryQuery.error as Error).message}
            </p>
          ) : financeHistoryQuery.data ? (
            <div className="space-y-3">
              {financeHistoryQuery.data.monthlyCharges.map((charge) => {
                const payments = financeHistoryQuery.data.payments.filter((payment) => (
                  payment.class_id === null
                  && payment.modality === charge.modality
                  && payment.period_start === charge.period_start
                ));
                const paid = payments.reduce((total, payment) => total + payment.amount_cents, 0);
                const balance = Math.max(0, charge.amount_due_cents - paid);
                const periodLabel = new Date(`${charge.period_start}T12:00:00`).toLocaleDateString('pt-BR', {
                  month: 'long',
                  year: 'numeric',
                });
                return (
                  <article key={charge.id} className="rounded-lg border border-surface-200 p-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="font-medium text-surface-900">{charge.plan_name} · {periodLabel}</p>
                        <p className="text-sm text-surface-600">
                          Devido {formatBRL(charge.amount_due_cents)} · Pago {formatBRL(paid)} · Restante {formatBRL(balance)}
                        </p>
                      </div>
                      <Badge variant={balance === 0 ? 'success' : paid > 0 ? 'info' : 'warning'}>
                        {balance === 0 ? 'Pago' : paid > 0 ? 'Parcial' : 'Pendente'}
                      </Badge>
                    </div>
                    {payments.length > 0 && (
                      <ul className="mt-2 space-y-1 border-t border-surface-100 pt-2 text-xs text-surface-600">
                        {payments.map((payment) => (
                          <li key={payment.id}>
                            {formatDateBR(payment.date)} · {formatBRL(payment.amount_cents)} · {paymentMethodLabels[payment.payment_method ?? 'other']}
                          </li>
                        ))}
                      </ul>
                    )}
                  </article>
                );
              })}
              {financeHistoryQuery.data.payments.filter((payment) => payment.class_id !== null).length > 0 && (
                <article className="rounded-lg border border-surface-200 p-3">
                  <h4 className="font-medium text-surface-900">Pagamentos por aula/sessão</h4>
                  <ul className="mt-2 space-y-1 text-xs text-surface-600">
                    {financeHistoryQuery.data.payments
                      .filter((payment) => payment.class_id !== null)
                      .map((payment) => (
                        <li key={payment.id}>
                          {formatDateBR(payment.date)} · {MODALIDADES.find((item) => item.id === payment.modality)?.label ?? payment.modality} · {formatBRL(payment.amount_cents)} · {paymentMethodLabels[payment.payment_method ?? 'other']}
                        </li>
                      ))}
                  </ul>
                </article>
              )}
              {financeHistoryQuery.data.monthlyCharges.length === 0
                && financeHistoryQuery.data.payments.length === 0 && (
                  <p className="rounded-lg border border-surface-200 p-4 text-sm text-surface-500">
                    Nenhum pagamento ou mensalidade registrada.
                  </p>
                )}
            </div>
          ) : null}
        </section>

        {actionMessage && (
          <p className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800" role="status">
            {actionMessage}
          </p>
        )}

        <div className="flex justify-end border-t border-surface-100 pt-4">
          <Button type="button" variant="secondary" onClick={onClose}>Fechar ficha</Button>
        </div>
      </div>
      {selectedClass && (
        <ScheduleClassActionsModal
          key={selectedClass.id}
          scheduledClass={selectedClass}
          studentName={student.name}
          onClose={() => setSelectedClass(null)}
          onComplete={(message) => {
            setSelectedClass(null);
            setActionMessage(message);
          }}
        />
      )}
    </Modal>
  );
}
