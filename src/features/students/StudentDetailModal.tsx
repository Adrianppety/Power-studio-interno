import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type { Class, ClassRecord, Modality, MonthlyCharge, Payment, PaymentMethod, Plan, Student, StudentModality } from '../../supabase/types';
import { supabase } from '../../supabase/client';
import { Badge, Button, Modal } from '../../shared/components';
import { MODALIDADES } from '../../shared/constants';
import { formatBRL, formatDateBR, getModalityLabel } from '../../shared/utils/formatters';
import { useCurrentTime } from '../../shared/hooks/useCurrentTime';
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

const paymentMethodLabels: Record<PaymentMethod, string> = {
  pix: 'Pix',
  cash: 'Dinheiro',
  card: 'Cartão',
  transfer: 'Transferência',
  other: 'Outro',
};

export function StudentDetailModal({
  student,
  modality,
  onClose,
}: {
  student: Student;
  modality?: Modality;
  onClose: () => void;
}) {
  const [selectedClass, setSelectedClass] = useState<Class | null>(null);
  const [actionMessage, setActionMessage] = useState('');
  const currentTime = useCurrentTime();
  const monthStart = `${currentTime.getFullYear()}-${String(currentTime.getMonth() + 1).padStart(2, '0')}-01`;
  const monthEnd = `${currentTime.getFullYear()}-${String(currentTime.getMonth() + 1).padStart(2, '0')}-${String(new Date(currentTime.getFullYear(), currentTime.getMonth() + 1, 0).getDate()).padStart(2, '0')}`;
  const monthLabel = currentTime.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });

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

  return (
    <Modal isOpen onClose={onClose} title={`Ficha de ${student.name}`} size="xl">
      <div className="space-y-5">
        <div className="rounded-lg bg-surface-50 p-4 text-sm">
          <p><span className="font-medium">Telefone:</span> {student.phone || 'Não informado'}</p>
          {student.birth_date && <p className="mt-1"><span className="font-medium">Nascimento:</span> {formatDateBR(student.birth_date)}</p>}
          {student.notes && <p className="mt-1"><span className="font-medium">Observações:</span> {student.notes}</p>}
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
                            {enrollment.modality !== 'karate' && (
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
