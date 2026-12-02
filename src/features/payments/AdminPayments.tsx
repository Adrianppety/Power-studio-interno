import { useCallback, useMemo, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, CreditCard, Percent } from 'lucide-react';
import type { Account, Class, ClassRecord, Modality, MonthlyCharge, Payment, PaymentMethod, Plan, Student, StudentModality } from '../../supabase/types';
import { supabase } from '../../supabase/client';
import { Badge, Button, Card, CardHeader, Modal } from '../../shared/components';
import { MODALIDADES, PILATES_SINGLE_CLASS_PRICE_CENTS } from '../../shared/constants';
import { formatBRL, formatDateBR } from '../../shared/utils/formatters';

type PaymentMode = 'monthly' | 'session';
type StatusFilter = 'all' | 'pending' | 'partial' | 'paid';
const COMMISSION_PCT = 50;

interface FinanceData {
  students: Student[];
  enrollments: StudentModality[];
  monthlyCharges: MonthlyCharge[];
  classes: Class[];
  classRecords: Array<Pick<ClassRecord, 'class_id' | 'status' | 'attendance'>>;
  payments: Payment[];
  plans: Plan[];
  accounts: Account[];
}

interface PaymentCharge {
  id: string;
  studentId: string;
  studentName: string;
  modality: Modality;
  mode: PaymentMode | 'standalone';
  description: string;
  planName: string;
  amountDueCents: number | null;
  totalPaidCents: number;
  balanceCents: number | null;
  planId: string | null;
  payments: Payment[];
  classId: string | null;
  periodStart: string | null;
  periodEnd: string | null;
  accountId: string;
}

interface RegisterPaymentInput {
  charge: PaymentCharge;
  accountId: string;
  amountCents: number;
  paymentMethod: PaymentMethod;
}

interface CommissionDetail {
  studentId: string;
  studentName: string;
  modality: Modality;
  planName: string;
  employeeId: string;
  employeeName: string;
  commissionPct: number;
  attendedClasses: number;
  monthlyAmountCents: number;
  commissionCents: number;
}

interface EmployeeCommissionSummary {
  id: string;
  name: string;
  commissionPct: number;
  studentCount: number;
  attendedClasses: number;
  commissionCents: number;
}

function getCurrentMonth(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function getMonthPeriod(month: string): { start: string; end: string } {
  const [year, monthNumber] = month.split('-').map(Number);
  const lastDay = new Date(year, monthNumber, 0).getDate();
  return {
    start: `${month}-01`,
    end: `${month}-${String(lastDay).padStart(2, '0')}`,
  };
}

function getToday(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

const paymentMethodLabels: Record<PaymentMethod, string> = {
  pix: 'Pix',
  cash: 'Dinheiro',
  card: 'Cartão',
  transfer: 'Transferência',
  other: 'Outro',
};

export function AdminPayments({ modality }: { modality?: Modality }) {
  const queryClient = useQueryClient();
  const [selectedMonth, setSelectedMonth] = useState(getCurrentMonth);
  const [selectedModality, setSelectedModality] = useState<Modality | 'all'>('all');
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<'all' | 'unassigned' | string>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [search, setSearch] = useState('');
  const [expandedStudentId, setExpandedStudentId] = useState<string | null>(null);
  const [expandedChargeId, setExpandedChargeId] = useState<string | null>(null);
  const [selectedCharge, setSelectedCharge] = useState<PaymentCharge | null>(null);
  const [paymentAccountId, setPaymentAccountId] = useState('');
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('pix');
  const [formError, setFormError] = useState('');
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [showCommissionModal, setShowCommissionModal] = useState(false);
  const [expandedCommissionEmployeeId, setExpandedCommissionEmployeeId] = useState<string | null>(null);

  const { start: periodStart, end: periodEnd } = getMonthPeriod(selectedMonth);
  const monthLabel = new Date(`${selectedMonth}-01T12:00:00`).toLocaleDateString('pt-BR', {
    month: 'long',
    year: 'numeric',
  });

  const { data, isLoading, isError, error } = useQuery<FinanceData>({
    queryKey: ['admin-payments', selectedMonth],
    queryFn: async () => {
      const [
        studentsResult,
        enrollmentsResult,
        classesResult,
        monthlyChargesResult,
        monthlyPaymentsResult,
        standalonePaymentsResult,
        plansResult,
        accountsResult,
      ] = await Promise.all([
        supabase.from('students').select('*').order('name'),
        supabase.from('student_modalities').select('*'),
        supabase
          .from('classes')
          .select('*')
          .gte('date', periodStart)
          .lte('date', periodEnd)
          .order('date')
          .order('start_time'),
        supabase
          .from('monthly_charges')
          .select('*')
          .eq('period_start', periodStart),
        supabase
          .from('payments')
          .select('*')
          .eq('period_start', periodStart)
          .is('class_id', null),
        supabase
          .from('payments')
          .select('*')
          .gte('date', periodStart)
          .lte('date', periodEnd)
          .is('class_id', null)
          .is('period_start', null),
        supabase.from('plans').select('*').order('name'),
        supabase.from('accounts').select('*').order('name'),
      ]);

      if (studentsResult.error) throw studentsResult.error;
      if (enrollmentsResult.error) throw enrollmentsResult.error;
      if (classesResult.error) throw classesResult.error;
      if (monthlyChargesResult.error) throw monthlyChargesResult.error;
      if (monthlyPaymentsResult.error) throw monthlyPaymentsResult.error;
      if (standalonePaymentsResult.error) throw standalonePaymentsResult.error;
      if (plansResult.error) throw plansResult.error;
      if (accountsResult.error) throw accountsResult.error;

      const monthClasses = classesResult.data as Class[];
      const students = studentsResult.data as Student[];
      const enrollments = enrollmentsResult.data as StudentModality[];
      const plans = plansResult.data as Plan[];
      let monthlyCharges = monthlyChargesResult.data as MonthlyCharge[];
      const plansById = new Map(plans.map((plan) => [plan.id, plan]));
      const existingChargeKeys = new Set(monthlyCharges.map((charge) => `${charge.student_id}|${charge.modality}`));
      const newCharges = enrollments.flatMap((enrollment) => {
        if (
          enrollment.status !== 'active'
          || enrollment.modality === 'fisio'
          || enrollment.start_date > periodEnd
          || existingChargeKeys.has(`${enrollment.student_id}|${enrollment.modality}`)
        ) return [];
        const plan = plansById.get(enrollment.plan_id ?? '');
        if (!plan) return [];
        return [{
          student_id: enrollment.student_id,
          modality: enrollment.modality,
          plan_id: plan.id,
          period_start: periodStart,
          period_end: periodEnd,
          plan_name: plan.name,
          amount_due_cents: plan.price_cents,
        }];
      });
      if (newCharges.length > 0) {
        const { data: savedCharges, error: saveChargesError } = await supabase
          .from('monthly_charges')
          .upsert(newCharges, { onConflict: 'student_id,modality,period_start' })
          .select('*');
        if (saveChargesError) throw saveChargesError;
        monthlyCharges = [...monthlyCharges, ...(savedCharges as MonthlyCharge[] ?? [])];
      }

      const allClassIds = monthClasses.map((scheduledClass) => scheduledClass.id);
      let classPayments: Payment[] = [];
      let classRecords: FinanceData['classRecords'] = [];

      if (allClassIds.length > 0) {
        const classPaymentsResult = await supabase
          .from('payments')
          .select('*')
          .in('class_id', allClassIds);
        if (classPaymentsResult.error) throw classPaymentsResult.error;
        classPayments = classPaymentsResult.data as Payment[];
        const classRecordsResult = await supabase
          .from('class_records')
          .select('class_id,status,attendance')
          .in('class_id', allClassIds);
        if (classRecordsResult.error) throw classRecordsResult.error;
        classRecords = classRecordsResult.data as FinanceData['classRecords'];
      }

      return {
        students,
        enrollments,
        monthlyCharges,
        classes: monthClasses,
        classRecords,
        payments: [
          ...(monthlyPaymentsResult.data as Payment[]),
          ...classPayments,
          ...(standalonePaymentsResult.data as Payment[]),
        ],
        plans,
        accounts: accountsResult.data as Account[],
      };
    },
  });

  const charges = useMemo(() => {
    if (!data) return [];

    const studentsById = new Map(data.students.map((student) => [student.id, student]));
    const plansById = new Map(data.plans.map((plan) => [plan.id, plan]));
    const recordsByClassId = new Map(data.classRecords.map((record) => [record.class_id, record]));
    const employeeClassCounts = new Map<string, Map<string, number>>();
    for (const scheduledClass of data.classes) {
      const key = `${scheduledClass.student_id}|${scheduledClass.modality}`;
      const counts = employeeClassCounts.get(key) ?? new Map<string, number>();
      counts.set(scheduledClass.account_id, (counts.get(scheduledClass.account_id) ?? 0) + 1);
      employeeClassCounts.set(key, counts);
    }
    const primaryEmployeeByStudent = new Map<string, string>();
    for (const [key, counts] of employeeClassCounts) {
      const primaryEmployee = [...counts.entries()]
        .sort((left, right) => right[1] - left[1])[0]?.[0];
      if (primaryEmployee) primaryEmployeeByStudent.set(key, primaryEmployee);
    }
    const rows: PaymentCharge[] = [];

    for (const monthlyCharge of data.monthlyCharges) {
      const student = studentsById.get(monthlyCharge.student_id);
      if (!student) continue;

      const payments = data.payments.filter((item) => (
        item.student_id === student.id
        && item.modality === monthlyCharge.modality
        && item.class_id === null
        && item.period_start === monthlyCharge.period_start
      ));
      const totalPaidCents = payments.reduce((total, item) => total + item.amount_cents, 0);
      const amountDueCents = monthlyCharge.amount_due_cents;
      rows.push({
        id: `monthly-${monthlyCharge.id}`,
        studentId: student.id,
        studentName: student.name,
        modality: monthlyCharge.modality,
        mode: 'monthly',
        description: `Mensalidade · ${monthLabel}`,
        planName: monthlyCharge.plan_name,
        amountDueCents,
        totalPaidCents,
        balanceCents: Math.max(0, amountDueCents - totalPaidCents),
        planId: monthlyCharge.plan_id,
        payments,
        classId: null,
        periodStart: monthlyCharge.period_start,
        periodEnd: monthlyCharge.period_end,
        accountId: primaryEmployeeByStudent.get(`${student.id}|${monthlyCharge.modality}`)
          ?? payments[0]?.account_id
          ?? '',
      });
    }

    for (const scheduledClass of data.classes) {
      const isPilatesSingleClass = scheduledClass.modality === 'pilates' && scheduledClass.plan_id === null;
      const isFisioSession = scheduledClass.modality === 'fisio';
      if (!isPilatesSingleClass && !isFisioSession) continue;
      const student = studentsById.get(scheduledClass.student_id);
      if (!student) continue;

      const payments = data.payments.filter((item) => item.class_id === scheduledClass.id);
      const record = recordsByClassId.get(scheduledClass.id);
      const wasAttended = record?.status === 'attended' || record?.attendance === 'present';
      if (!wasAttended && payments.length === 0) continue;

      const classPlan = plansById.get(scheduledClass.plan_id ?? '');
      const enrollment = data.enrollments
        .filter((item) => (
          item.student_id === student.id
          && item.modality === scheduledClass.modality
          && item.start_date <= scheduledClass.date
        ))
        .sort((left, right) => right.start_date.localeCompare(left.start_date))[0];
      const totalPaidCents = payments.reduce((total, item) => total + item.amount_cents, 0);
      const plan = classPlan ?? plansById.get(enrollment?.plan_id ?? '');
      const amountDueCents = isPilatesSingleClass
        ? PILATES_SINGLE_CLASS_PRICE_CENTS
        : plan?.price_cents ?? null;
      const description = isPilatesSingleClass
        ? `Aula avulsa · ${formatDateBR(scheduledClass.date)} às ${scheduledClass.start_time.slice(0, 5)}`
        : `Sessão · ${formatDateBR(scheduledClass.date)} às ${scheduledClass.start_time.slice(0, 5)}`;
      rows.push({
        id: `session-${scheduledClass.id}`,
        studentId: student.id,
        studentName: student.name,
        modality: scheduledClass.modality,
        mode: 'session',
        description,
        planName: isPilatesSingleClass ? 'Aula avulsa' : plan?.name ?? 'Plano sem valor cadastrado',
        amountDueCents,
        totalPaidCents,
        balanceCents: amountDueCents === null ? null : Math.max(0, amountDueCents - totalPaidCents),
        planId: scheduledClass.plan_id ?? enrollment?.plan_id ?? null,
        payments,
        classId: scheduledClass.id,
        periodStart: null,
        periodEnd: null,
        accountId: scheduledClass.account_id,
      });
    }

    for (const payment of data.payments.filter((item) => !item.class_id && !item.period_start)) {
      const student = studentsById.get(payment.student_id);
      if (!student) continue;

      rows.push({
        id: `standalone-${payment.id}`,
        studentId: student.id,
        studentName: student.name,
        modality: payment.modality,
        mode: 'standalone',
        description: payment.notes || 'Aula avulsa',
        planName: payment.notes || 'Aula avulsa',
        amountDueCents: payment.amount_cents,
        totalPaidCents: payment.amount_cents,
        balanceCents: 0,
        planId: null,
        payments: [payment],
        classId: null,
        periodStart: null,
        periodEnd: null,
        accountId: payment.account_id,
      });
    }

    return rows.sort((left, right) => (
      left.studentName.localeCompare(right.studentName)
      || left.description.localeCompare(right.description)
    ));
  }, [data, monthLabel]);

  const matchesSelectedModality = useCallback((charge: PaymentCharge) => (
    !modality
      ? selectedModality === 'all' || charge.modality === selectedModality
      : charge.modality === modality
  ), [modality, selectedModality]);
  const matchesSelectedEmployee = useCallback((charge: PaymentCharge) => (
    selectedEmployeeId === 'all'
      || (selectedEmployeeId === 'unassigned' ? !charge.accountId : charge.accountId === selectedEmployeeId)
  ), [selectedEmployeeId]);
  const visibleCharges = useMemo(() => charges.filter((charge) => {
    const status = charge.balanceCents === null || charge.balanceCents > 0
      ? charge.totalPaidCents > 0 ? 'partial' : 'pending'
      : 'paid';
    const matchesStatus = statusFilter === 'all'
      || status === statusFilter;
    const matchesSearch = charge.studentName.toLocaleLowerCase('pt-BR')
      .includes(search.trim().toLocaleLowerCase('pt-BR'));
    return matchesSelectedModality(charge)
      && matchesSelectedEmployee(charge)
      && matchesStatus
      && matchesSearch;
  }), [charges, matchesSelectedEmployee, matchesSelectedModality, search, statusFilter]);
  const studentCharges = useMemo(() => {
    const groups = new Map<string, PaymentCharge[]>();
    for (const charge of visibleCharges) {
      const studentGroup = groups.get(charge.studentId) ?? [];
      studentGroup.push(charge);
      groups.set(charge.studentId, studentGroup);
    }
    return [...groups.entries()].map(([studentId, studentItems]) => ({
      studentId,
      studentName: studentItems[0].studentName,
      charges: studentItems,
    }));
  }, [visibleCharges]);

  const receivedCents = visibleCharges.reduce(
    (total, charge) => total + charge.totalPaidCents,
    0,
  );
  const pendingCents = visibleCharges.reduce(
    (total, charge) => total + (charge.balanceCents ?? 0),
    0,
  );
  const pendingCount = visibleCharges.filter((charge) => (charge.balanceCents ?? 0) > 0).length;
  const modalityLabel = modality
    ? MODALIDADES.find((item) => item.id === modality)?.label
    : null;
  const employeeOptions = (data?.accounts ?? []).filter((account) => (
    account.role === 'employee' && (!modality || account.modality === modality)
  ));
  const financeSummary = modality === 'pilates'
    ? 'Acompanhe mensalidades e aulas avulsas de Pilates.'
    : modality === 'fisio'
      ? 'Acompanhe os pagamentos das sessões de Fisio.'
      : modality
        ? `Acompanhe as mensalidades dos planos de ${modalityLabel}.`
        : 'Acompanhe mensalidades, aulas avulsas de Pilates e sessões de Fisio.';
  const paymentSubtitle = modality === 'pilates'
    ? 'Mensalidades e aulas avulsas de Pilates, com pagamentos parciais e histórico por aluna.'
    : modality === 'fisio'
      ? 'Sessões de Fisio, com pagamentos parciais e histórico por aluna.'
      : modality
        ? `Mensalidades dos planos de ${modalityLabel}, com pagamentos parciais e histórico por aluna.`
        : 'Mensalidades, aulas avulsas de Pilates e sessões de Fisio, com pagamentos parciais e histórico por aluna.';

  const commissionDetails = useMemo(() => {
    if (!data) return [];

    const employeesById = new Map(
      data.accounts
        .filter((account) => account.role === 'employee')
        .map((account) => [account.id, account]),
    );
    const cancelledClassIds = new Set(
      data.classRecords
        .filter((record) => record.status === 'cancelled')
        .map((record) => record.class_id),
    );
    const attendedClassIds = new Set(
      data.classRecords
        .filter((record) => record.status === 'attended' || record.attendance === 'present')
        .map((record) => record.class_id),
    );
    const monthlyPayments = charges.filter((charge) => (
      charge.mode === 'monthly'
      && charge.totalPaidCents > 0
      && charge.amountDueCents !== null
      && matchesSelectedModality(charge)
    ));
    const details: CommissionDetail[] = [];

    for (const charge of monthlyPayments) {
      const monthClasses = data.classes.filter((scheduledClass) => (
        scheduledClass.student_id === charge.studentId
        && scheduledClass.modality === charge.modality
        && scheduledClass.date >= periodStart
        && scheduledClass.date <= periodEnd
        && !cancelledClassIds.has(scheduledClass.id)
      ));
      if (monthClasses.length === 0) continue;

      const attendedByEmployee = new Map<string, Class[]>();
      for (const scheduledClass of monthClasses) {
        if (!attendedClassIds.has(scheduledClass.id)) continue;
        const sessions = attendedByEmployee.get(scheduledClass.account_id) ?? [];
        sessions.push(scheduledClass);
        attendedByEmployee.set(scheduledClass.account_id, sessions);
      }

      const responsibleEmployee = [...attendedByEmployee.entries()]
        .sort((left, right) => (
          right[1].length - left[1].length
          || (employeesById.get(left[0])?.name ?? '').localeCompare(employeesById.get(right[0])?.name ?? '')
        ))[0];
      if (!responsibleEmployee) continue;

      const [employeeId, sessions] = responsibleEmployee;
      const employee = employeesById.get(employeeId);
      if (!employee) continue;

      const monthlyAmountCents = charge.amountDueCents;
      if (monthlyAmountCents === null) continue;
      const commissionCents = Math.round(monthlyAmountCents * (COMMISSION_PCT / 100));
      details.push({
        studentId: charge.studentId,
        studentName: charge.studentName,
        modality: charge.modality,
        planName: charge.planName,
        employeeId,
        employeeName: employee.name,
        commissionPct: COMMISSION_PCT,
        attendedClasses: sessions.length,
        monthlyAmountCents,
        commissionCents,
      });
    }

    return details;
  }, [charges, data, matchesSelectedModality, periodEnd, periodStart]);

  const commissionCashCents = charges
    .filter((charge) => charge.totalPaidCents > 0 && matchesSelectedModality(charge))
    .reduce((total, charge) => total + charge.totalPaidCents, 0);
  const commissionTotalCents = commissionDetails.reduce(
    (total, detail) => total + detail.commissionCents,
    0,
  );
  const employeeCommissionSummaries: EmployeeCommissionSummary[] = (data?.accounts ?? [])
    .filter((account) => (
      account.role === 'employee'
      && (modality
        ? account.modality === modality
        : selectedModality === 'all' || account.modality === selectedModality)
    ))
    .map((employee) => {
      const employeeDetails = commissionDetails.filter((detail) => detail.employeeId === employee.id);
      return {
        id: employee.id,
        name: employee.name,
        commissionPct: COMMISSION_PCT,
        studentCount: new Set(employeeDetails.map((detail) => detail.studentId)).size,
        attendedClasses: employeeDetails.reduce((total, detail) => total + detail.attendedClasses, 0),
        commissionCents: employeeDetails.reduce((total, detail) => total + detail.commissionCents, 0),
      };
    });

  const paymentMutation = useMutation({
    mutationFn: async ({ charge, accountId, amountCents, paymentMethod: method }: RegisterPaymentInput) => {
      if (charge.amountDueCents === null || charge.balanceCents === null) {
        throw new Error('Esta cobrança não tem um valor definido no sistema.');
      }
      if (amountCents > charge.balanceCents) {
        throw new Error(`O pagamento não pode ultrapassar o saldo de ${formatBRL(charge.balanceCents)}.`);
      }
      let existingPaymentQuery = supabase
        .from('payments')
        .select('amount_cents')
        .eq('student_id', charge.studentId)
        .eq('modality', charge.modality);
      if (charge.classId) {
        existingPaymentQuery = existingPaymentQuery.eq('class_id', charge.classId);
      } else if (charge.periodStart) {
        existingPaymentQuery = existingPaymentQuery
          .eq('period_start', charge.periodStart)
          .is('class_id', null);
      }
      const { data: existingPayments, error: existingPaymentError } = await existingPaymentQuery;
      if (existingPaymentError) throw existingPaymentError;
      const paidSoFar = ((existingPayments ?? []) as Array<{ amount_cents: number }>)
        .reduce((total, payment) => total + payment.amount_cents, 0);
      if (amountCents > charge.amountDueCents - paidSoFar) {
        throw new Error('O saldo foi atualizado. Recarregue o financeiro e informe um valor menor.');
      }

      const { error: insertError } = await supabase.from('payments').insert({
        student_id: charge.studentId,
        account_id: accountId,
        modality: charge.modality,
        amount_cents: amountCents,
        date: getToday(),
        payment_method: method,
        class_id: charge.classId,
        period_start: charge.periodStart,
        period_end: charge.periodEnd,
        notes: `${charge.description} · ${charge.planName}`,
      });
      if (insertError) throw insertError;
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-payments'] }),
        queryClient.invalidateQueries({ queryKey: ['student-detail'] }),
        queryClient.invalidateQueries({ queryKey: ['student-financial-history'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard-stats'] }),
      ]);
      setShowPaymentModal(false);
      setSelectedCharge(null);
    },
  });

  const openPaymentModal = (charge: PaymentCharge) => {
    const eligibleAccounts = (data?.accounts ?? []).filter((account) => (
      account.role === 'employee' && account.modality === charge.modality
    ));
    setSelectedCharge(charge);
    setPaymentAmount(charge.balanceCents === null ? '' : (charge.balanceCents / 100).toFixed(2));
    setPaymentMethod('pix');
    setPaymentAccountId(charge.mode === 'session'
      ? charge.accountId
      : charge.accountId || (eligibleAccounts.length === 1 ? eligibleAccounts[0].id : ''));
    setFormError('');
    paymentMutation.reset();
    setShowPaymentModal(true);
  };

  const closePaymentModal = () => {
    if (paymentMutation.isPending) return;
    setShowPaymentModal(false);
    setSelectedCharge(null);
    setFormError('');
  };

  const handlePaymentSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError('');
    if (!selectedCharge) return;
    if (!paymentAccountId) {
      setFormError('Selecione o professor responsável pelo recebimento.');
      return;
    }
    if (selectedCharge.balanceCents === null) {
      setFormError('Esta cobrança não tem um valor definido no sistema.');
      return;
    }
    const amount = Number(paymentAmount.replace(',', '.')) * 100;
    const amountCents = Math.round(amount);
    if (!Number.isFinite(amountCents) || amountCents <= 0) {
      setFormError('Informe um valor válido para o pagamento.');
      return;
    }
    if (amountCents > selectedCharge.balanceCents) {
      setFormError(`O valor não pode ser maior que o saldo de ${formatBRL(selectedCharge.balanceCents)}.`);
      return;
    }

    paymentMutation.mutate({
      charge: selectedCharge,
      accountId: paymentAccountId,
      amountCents,
      paymentMethod,
    });
  };

  const eligibleAccounts = selectedCharge && selectedCharge.mode === 'monthly'
    ? (data?.accounts ?? []).filter((account) => (
      account.role === 'employee' && account.modality === selectedCharge.modality
    ))
    : [];
  const selectedAccountName = data?.accounts.find((account) => account.id === paymentAccountId)?.name;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-surface-900">
            {modalityLabel ? `Financeiro · ${modalityLabel}` : 'Financeiro'}
          </h1>
          <p className="mt-1 text-surface-500">
            {financeSummary}
          </p>
        </div>
        <Button
          variant="secondary"
          onClick={() => setShowCommissionModal(true)}
          disabled={isLoading || isError}
        >
          <Percent className="h-4 w-4" />
          Gerenciar comissões
        </Button>
      </div>

      <Card className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="block text-sm font-medium text-surface-700">
            Mês
            <input
              type="month"
              value={selectedMonth}
              onChange={(event) => setSelectedMonth(event.target.value)}
              className="mt-1 w-full rounded-lg border border-surface-300 bg-white px-3 py-2 text-sm text-surface-900 focus:outline-none focus:ring-2 focus:ring-primary-500"
            />
          </label>
          {!modality && (
            <label className="block text-sm font-medium text-surface-700">
              Modalidade
              <select
                value={selectedModality}
                onChange={(event) => setSelectedModality(event.target.value as Modality | 'all')}
                className="mt-1 w-full rounded-lg border border-surface-300 bg-white px-3 py-2 text-sm text-surface-900 focus:outline-none focus:ring-2 focus:ring-primary-500"
              >
                <option value="all">Todas as modalidades</option>
                {MODALIDADES.map((item) => (
                  <option key={item.id} value={item.id}>{item.label}</option>
                ))}
              </select>
            </label>
          )}
          <label className="block text-sm font-medium text-surface-700">
            Funcionário
            <select
              value={selectedEmployeeId}
              onChange={(event) => setSelectedEmployeeId(event.target.value)}
              className="mt-1 w-full rounded-lg border border-surface-300 bg-white px-3 py-2 text-sm text-surface-900 focus:outline-none focus:ring-2 focus:ring-primary-500"
            >
              <option value="all">Todos os funcionários</option>
              {employeeOptions.map((employee) => (
                <option key={employee.id} value={employee.id}>{employee.name}</option>
              ))}
              <option value="unassigned">Sem funcionário vinculado</option>
            </select>
          </label>
          <label className="block text-sm font-medium text-surface-700">
            Situação
            <select
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}
              className="mt-1 w-full rounded-lg border border-surface-300 bg-white px-3 py-2 text-sm text-surface-900 focus:outline-none focus:ring-2 focus:ring-primary-500"
            >
              <option value="all">Todas</option>
              <option value="pending">Pendentes</option>
              <option value="partial">Parciais</option>
              <option value="paid">Pagos</option>
            </select>
          </label>
        </div>
        <label className="block text-sm font-medium text-surface-700">
          Buscar aluno
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Digite o nome do aluno"
            className="mt-1 w-full rounded-lg border border-surface-300 bg-white px-3 py-2 text-sm text-surface-900 focus:outline-none focus:ring-2 focus:ring-primary-500 sm:max-w-md"
          />
        </label>
      </Card>

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <p className="text-sm font-medium text-surface-500">Recebido</p>
          <p className="mt-1 text-2xl font-bold text-green-700">{formatBRL(receivedCents)}</p>
        </Card>
        <Card>
          <p className="text-sm font-medium text-surface-500">Em aberto</p>
          <p className="mt-1 text-2xl font-bold text-amber-700">{formatBRL(pendingCents)}</p>
        </Card>
        <Card>
          <p className="text-sm font-medium text-surface-500">Cobranças com saldo</p>
          <p className="mt-1 text-2xl font-bold text-surface-900">{pendingCount}</p>
        </Card>
      </div>

      <Card>
        <CardHeader
          title={`Pagamentos · ${monthLabel}`}
          subtitle={paymentSubtitle}
        />
        {isLoading ? (
          <p className="py-8 text-center text-sm text-surface-500">Carregando pagamentos...</p>
        ) : isError ? (
          <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700" role="alert">
            Não foi possível carregar os pagamentos: {(error as Error).message}
          </p>
        ) : (
          studentCharges.length === 0 ? (
            <p className="py-8 text-center text-sm text-surface-500">
              {charges.length === 0
                ? 'Nenhuma mensalidade ou sessão para controlar neste mês.'
                : 'Nenhum pagamento corresponde aos filtros.'}
            </p>
          ) : (
            <div className="divide-y divide-surface-200 overflow-hidden rounded-lg border border-surface-200">
              {studentCharges.map((studentGroup) => {
                const expanded = expandedStudentId === studentGroup.studentId;
                const detailsId = `student-finance-${studentGroup.studentId}`;
                const received = studentGroup.charges.reduce((total, charge) => total + charge.totalPaidCents, 0);
                const remaining = studentGroup.charges.reduce((total, charge) => total + (charge.balanceCents ?? 0), 0);

                return (
                  <section key={studentGroup.studentId} className="bg-white">
                    <button
                      type="button"
                      aria-expanded={expanded}
                      aria-controls={detailsId}
                      onClick={() => {
                        setExpandedStudentId(expanded ? null : studentGroup.studentId);
                        setExpandedChargeId(null);
                      }}
                      className="flex w-full items-center justify-between gap-4 px-4 py-4 text-left transition-colors hover:bg-surface-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-500 sm:px-5"
                    >
                      <span className="flex min-w-0 items-center gap-3">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary-50 text-sm font-semibold text-primary-700">
                          {studentGroup.studentName.trim().charAt(0).toLocaleUpperCase('pt-BR')}
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate font-semibold text-surface-900">{studentGroup.studentName}</span>
                          <span className="mt-0.5 block text-xs text-surface-500">
                            {studentGroup.charges.length} {studentGroup.charges.length === 1 ? 'cobrança' : 'cobranças'} neste mês
                          </span>
                        </span>
                      </span>
                      <span className="flex shrink-0 items-center gap-3">
                        <span className="hidden text-right sm:block">
                          <span className="block text-xs text-surface-500">Recebido · Em aberto</span>
                          <span className="mt-0.5 block text-sm font-semibold text-surface-800">
                            {formatBRL(received)} · <span className={remaining > 0 ? 'text-amber-700' : 'text-green-700'}>{formatBRL(remaining)}</span>
                          </span>
                        </span>
                        <ChevronDown
                          className={`h-5 w-5 text-surface-400 transition-transform ${expanded ? 'rotate-180' : ''}`}
                          aria-hidden="true"
                        />
                      </span>
                    </button>
                    {expanded && (
                      <div id={detailsId} className="space-y-3 border-t border-surface-100 bg-surface-50 p-3 sm:p-4">
                        {studentGroup.charges.map((charge) => {
                          const chargeExpanded = expandedChargeId === charge.id;
                          const chargeDetailsId = `charge-details-${charge.id}`;
                          const chargeStatus = charge.balanceCents === null || (charge.balanceCents > 0 && charge.totalPaidCents === 0)
                            ? 'Pendente'
                            : charge.balanceCents > 0 ? 'Parcial' : 'Pago';
                          const statusVariant = chargeStatus === 'Pago' ? 'success' : chargeStatus === 'Parcial' ? 'info' : 'warning';
                          const employeeName = data?.accounts.find((account) => account.id === charge.accountId)?.name ?? 'Não vinculado';
                          const modalityName = MODALIDADES.find((item) => item.id === charge.modality)?.label ?? charge.modality;

                          return (
                            <article key={charge.id} className="overflow-hidden rounded-lg border border-surface-200 bg-white">
                              <button
                                type="button"
                                aria-expanded={chargeExpanded}
                                aria-controls={chargeDetailsId}
                                onClick={() => setExpandedChargeId(chargeExpanded ? null : charge.id)}
                                className="flex w-full items-center justify-between gap-3 p-4 text-left transition-colors hover:bg-surface-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-500"
                              >
                                <span className="min-w-0">
                                  <span className="block font-semibold text-surface-900">{charge.description}</span>
                                  <span className="mt-1 block text-sm text-surface-500">
                                    {charge.planName} · {modalityName} · {employeeName}
                                  </span>
                                </span>
                                <span className="flex shrink-0 items-center gap-2">
                                  <Badge variant={statusVariant}>{chargeStatus}</Badge>
                                  <ChevronDown
                                    className={`h-5 w-5 text-surface-400 transition-transform ${chargeExpanded ? 'rotate-180' : ''}`}
                                    aria-hidden="true"
                                  />
                                </span>
                              </button>
                              {chargeExpanded && (
                                <div id={chargeDetailsId} className="border-t border-surface-100 p-4">
                                  <dl className="grid grid-cols-2 gap-3 rounded-lg bg-surface-50 p-3 text-sm sm:grid-cols-3">
                                    <div>
                                      <dt className="text-xs text-surface-500">Devido</dt>
                                      <dd className="mt-0.5 font-medium text-surface-900">
                                        {charge.amountDueCents === null ? 'Valor não definido' : formatBRL(charge.amountDueCents)}
                                      </dd>
                                    </div>
                                    <div>
                                      <dt className="text-xs text-surface-500">Pago</dt>
                                      <dd className="mt-0.5 font-medium text-green-700">{formatBRL(charge.totalPaidCents)}</dd>
                                    </div>
                                    <div>
                                      <dt className="text-xs text-surface-500">Restante</dt>
                                      <dd className={`mt-0.5 font-semibold ${charge.balanceCents !== null && charge.balanceCents > 0 ? 'text-amber-700' : 'text-surface-900'}`}>
                                        {charge.balanceCents === null ? '—' : formatBRL(charge.balanceCents)}
                                      </dd>
                                    </div>
                                  </dl>
                                  {charge.payments.length > 0 && (
                                    <div className="mt-3">
                                      <p className="text-xs font-medium text-surface-600">Pagamentos recebidos</p>
                                      <ul className="mt-1 space-y-1 text-sm text-surface-600">
                                        {charge.payments.map((payment) => (
                                          <li key={payment.id} className="flex flex-wrap justify-between gap-x-3">
                                            <span>{formatDateBR(payment.date)} · {paymentMethodLabels[payment.payment_method ?? 'other']}</span>
                                            <span className="font-medium text-surface-800">{formatBRL(payment.amount_cents)}</span>
                                          </li>
                                        ))}
                                      </ul>
                                    </div>
                                  )}
                                  {charge.balanceCents !== null && charge.balanceCents > 0 && (
                                    <div className="mt-4 flex justify-end">
                                      <Button size="sm" onClick={() => openPaymentModal(charge)}>
                                        Receber pagamento
                                      </Button>
                                    </div>
                                  )}
                                </div>
                              )}
                            </article>
                          );
                        })}
                      </div>
                    )}
                  </section>
                );
              })}
            </div>
          )
        )}
      </Card>

      <Modal
        isOpen={showCommissionModal}
        onClose={() => setShowCommissionModal(false)}
        title={`Comissões · ${monthLabel}`}
        size="xl"
      >
        <div className="space-y-5">
          <p className="text-sm text-surface-600">
            A comissão é 50% do valor mensal de cada aluna com pagamento registrado e aula concluída no mês. Se mais de uma professora atender a aluna, o valor integral fica com quem deu mais aulas concluídas. O total não muda quando o repasse é semanal. Aulas avulsas, sessões de Fisio e aulas canceladas ficam fora do cálculo.
          </p>
          <div className="grid gap-3 sm:grid-cols-3">
            <Card>
              <p className="text-sm font-medium text-surface-500">Caixa recebido no mês</p>
              <p className="mt-1 text-xl font-bold text-surface-900">{formatBRL(commissionCashCents)}</p>
            </Card>
            <Card>
              <p className="text-sm font-medium text-surface-500">Comissões do mês</p>
              <p className="mt-1 text-xl font-bold text-amber-700">{formatBRL(commissionTotalCents)}</p>
            </Card>
            <Card>
              <p className="text-sm font-medium text-surface-500">Caixa após comissões</p>
              <p className="mt-1 text-xl font-bold text-green-700">
                {formatBRL(commissionCashCents - commissionTotalCents)}
              </p>
            </Card>
          </div>

          <section>
            <h3 className="mb-2 font-semibold text-surface-900">Comissões por funcionária</h3>
            {employeeCommissionSummaries.length === 0 ? (
              <p className="rounded-lg border border-surface-200 p-4 text-sm text-surface-500">
                Nenhuma funcionária cadastrada.
              </p>
            ) : (
              <div className="divide-y divide-surface-200 rounded-lg border border-surface-200">
                {employeeCommissionSummaries.map((employee) => {
                  const details = commissionDetails.filter((detail) => detail.employeeId === employee.id);
                  const expanded = expandedCommissionEmployeeId === employee.id;
                  const detailsId = `commission-details-${employee.id}`;

                  return (
                    <div key={employee.id}>
                      <button
                        type="button"
                        aria-expanded={expanded}
                        aria-controls={detailsId}
                        onClick={() => setExpandedCommissionEmployeeId(expanded ? null : employee.id)}
                        className="flex w-full items-center justify-between gap-4 px-4 py-3 text-left hover:bg-surface-50"
                      >
                        <span className="min-w-0">
                          <span className="block truncate font-semibold text-surface-900">{employee.name}</span>
                          <span className="block text-xs text-surface-500">
                            {employee.commissionPct}% · {employee.studentCount} alunos · {employee.attendedClasses} aulas atendidas
                          </span>
                        </span>
                        <span className="shrink-0 text-right">
                          <span className="block font-semibold text-green-700">{formatBRL(employee.commissionCents)}</span>
                          <span className="text-xs text-surface-500">{expanded ? 'Ocultar detalhes' : 'Ver detalhes'}</span>
                        </span>
                      </button>
                      {expanded && (
                        <div id={detailsId} className="space-y-2 border-t border-surface-100 bg-surface-50 px-4 py-3">
                          {details.length === 0 ? (
                            <p className="text-sm text-surface-500">
                              Nenhuma aula concluída neste período.
                            </p>
                          ) : details.map((detail) => {
                            return (
                              <div
                                key={`${detail.studentId}-${detail.modality}`}
                                className="flex flex-wrap items-center justify-between gap-3 rounded-md bg-white px-3 py-2 text-sm"
                              >
                                <span>
                                  <span className="block font-medium text-surface-900">{detail.studentName}</span>
                                  <span className="text-xs text-surface-500">
                                    {detail.planName} · {MODALIDADES.find((item) => item.id === detail.modality)?.label}
                                  </span>
                                </span>
                                <span className="text-xs text-surface-600">
                                  Mensalidade de {formatBRL(detail.monthlyAmountCents)} × {detail.commissionPct}% · {detail.attendedClasses} aula(s) atendida(s)
                                </span>
                                <span className="font-semibold text-surface-900">
                                  {formatBRL(detail.commissionCents)}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
          <p className="text-xs text-surface-500">
            O caixa após comissão não desconta despesas nem repasses de Fisio. Aulas avulsas não entram no rateio mensal.
          </p>
          <div className="flex justify-end border-t border-surface-100 pt-4">
            <Button type="button" variant="secondary" onClick={() => setShowCommissionModal(false)}>
              Fechar
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={showPaymentModal && Boolean(selectedCharge)}
        onClose={closePaymentModal}
        title={`Registrar pagamento · ${selectedCharge?.studentName ?? ''}`}
        size="md"
        closeOnOverlayClick={!paymentMutation.isPending}
      >
        {selectedCharge && (
          <form onSubmit={handlePaymentSubmit} className="space-y-4">
            <div className="rounded-lg bg-surface-50 p-3 text-sm text-surface-700">
              <p className="font-medium">{selectedCharge.description}</p>
              <p>{selectedCharge.planName} · {MODALIDADES.find((item) => item.id === selectedCharge.modality)?.label}</p>
              <p className="mt-2">Total: {selectedCharge.amountDueCents === null ? 'Não definido' : formatBRL(selectedCharge.amountDueCents)}</p>
              <p>Já pago: {formatBRL(selectedCharge.totalPaidCents)}</p>
              <p className="font-semibold">Restante: {selectedCharge.balanceCents === null ? 'Não definido' : formatBRL(selectedCharge.balanceCents)}</p>
            </div>
            {selectedCharge.mode === 'monthly' ? (
              <label className="block text-sm font-medium text-surface-700">
                Professor responsável
                <select
                  required
                  value={paymentAccountId}
                  onChange={(event) => setPaymentAccountId(event.target.value)}
                  className="mt-1 w-full rounded-lg border border-surface-300 bg-white px-3 py-2 font-normal text-surface-900 focus:outline-none focus:ring-2 focus:ring-primary-500"
                >
                  <option value="">Selecione o professor</option>
                  {eligibleAccounts.map((account) => (
                    <option key={account.id} value={account.id}>{account.name}</option>
                  ))}
                </select>
                {eligibleAccounts.length === 0 && (
                  <span className="mt-1 block text-xs font-normal text-red-600">
                    Nenhum professor cadastrado para esta modalidade.
                  </span>
                )}
              </label>
            ) : (
              <p className="text-sm text-surface-700">
                <span className="font-medium">Professor responsável:</span> {selectedAccountName ?? 'Responsável pelo agendamento'}
              </p>
            )}
            <label className="block text-sm font-medium text-surface-700">
              Valor recebido (R$)
              <input
                type="number"
                min="0.01"
                max={selectedCharge.balanceCents === null ? undefined : (selectedCharge.balanceCents / 100).toFixed(2)}
                step="0.01"
                required
                value={paymentAmount}
                onChange={(event) => setPaymentAmount(event.target.value)}
                className="mt-1 w-full rounded-lg border border-surface-300 bg-white px-3 py-2 font-normal text-surface-900 focus:outline-none focus:ring-2 focus:ring-primary-500"
              />
            </label>
            <label className="block text-sm font-medium text-surface-700">
              Forma de pagamento
              <select
                value={paymentMethod}
                onChange={(event) => setPaymentMethod(event.target.value as PaymentMethod)}
                className="mt-1 w-full rounded-lg border border-surface-300 bg-white px-3 py-2 font-normal text-surface-900 focus:outline-none focus:ring-2 focus:ring-primary-500"
              >
                {Object.entries(paymentMethodLabels).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </label>
            {formError && (
              <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700" role="alert">
                {formError}
              </p>
            )}
            {paymentMutation.isError && (
              <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700" role="alert">
                Não foi possível registrar o pagamento: {(paymentMutation.error as Error).message}
              </p>
            )}
            <div className="flex justify-end gap-2 border-t border-surface-100 pt-4">
              <Button type="button" variant="secondary" onClick={closePaymentModal}>
                Cancelar
              </Button>
              <Button
                type="submit"
                loading={paymentMutation.isPending}
                disabled={!paymentAccountId || selectedCharge.balanceCents === null}
              >
                <CreditCard className="h-4 w-4" />
                Registrar pagamento
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
