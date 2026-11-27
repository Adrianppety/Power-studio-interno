import { useMemo, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Calendar, ChevronLeft, ChevronRight, Clock, Filter, Plus, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { supabase } from '../../supabase/client';
import type { Account, Class, ClassRecord, Modality, Plan, Student, StudentModality } from '../../supabase/types';
import { MAX_ALUNOS_POR_HORA, MODALIDADES } from '../../shared/constants';
import { Button, Card, Modal } from '../../shared/components';
import { useCurrentTime } from '../../shared/hooks/useCurrentTime';
import { getModalityLabel } from '../../shared/utils/formatters';
import { findStudentTimeConflict, getClassDisplayStatus, getHourCapacity, hasClassEnded, savePlanSchedule, saveStudentPlan, validateScheduleOccurrences, type ExistingStudentClass, type HourCapacity } from './scheduleValidation';
import { BookingPlanFields, type BookingType } from './BookingPlanFields';
import { createDefaultPlanSlots, generatePlanOccurrences, type PlanScheduleSlot } from './planSchedule';
import { normalizeScheduleDate, shiftScheduleDate } from './scheduleDays';
import { ScheduleClassActionsModal } from './ScheduleClassActionsModal';

interface ScheduleData {
  employees: Account[];
  classes: Class[];
  students: Student[];
  studentModalities: StudentModality[];
  plans: Plan[];
  classRecords: Array<Pick<ClassRecord, 'class_id' | 'status' | 'attendance'>>;
}

interface AdminClassFormData {
  account_id: string;
  student_id: string;
  modality: Modality;
  date: string;
  start_time: string;
  end_time: string;
  booking_type: BookingType;
  plan_id: string;
  plan_slots: PlanScheduleSlot[];
}

type ScheduleView = 'day' | 'week';

const employeeColors = [
  { dot: 'bg-blue-500', badge: 'border-blue-200 bg-blue-50 text-blue-800', event: 'border-blue-500 bg-blue-100 text-blue-950' },
  { dot: 'bg-emerald-500', badge: 'border-emerald-200 bg-emerald-50 text-emerald-800', event: 'border-emerald-500 bg-emerald-100 text-emerald-950' },
  { dot: 'bg-violet-500', badge: 'border-violet-200 bg-violet-50 text-violet-800', event: 'border-violet-500 bg-violet-100 text-violet-950' },
  { dot: 'bg-orange-500', badge: 'border-orange-200 bg-orange-50 text-orange-800', event: 'border-orange-500 bg-orange-100 text-orange-950' },
  { dot: 'bg-pink-500', badge: 'border-pink-200 bg-pink-50 text-pink-800', event: 'border-pink-500 bg-pink-100 text-pink-950' },
  { dot: 'bg-cyan-500', badge: 'border-cyan-200 bg-cyan-50 text-cyan-800', event: 'border-cyan-500 bg-cyan-100 text-cyan-950' },
  { dot: 'bg-amber-500', badge: 'border-amber-200 bg-amber-50 text-amber-800', event: 'border-amber-500 bg-amber-100 text-amber-950' },
  { dot: 'bg-indigo-500', badge: 'border-indigo-200 bg-indigo-50 text-indigo-800', event: 'border-indigo-500 bg-indigo-100 text-indigo-950' },
];

const DAY_START_MINUTES = 7 * 60;
const SLOT_MINUTES = 60;
const SLOT_COUNT = 15;
const NO_EMPLOYEES: Account[] = [];
const BOOKABLE_MODALITIES = MODALIDADES.filter((item) => item.id !== 'karate');
const classStatusLabels = {
  scheduled: 'Agendada',
  attended: 'Realizada',
  missed: 'Falta',
  cancelled: 'Cancelada',
} as const;
const classStatusStyles = {
  scheduled: 'bg-white/70 text-surface-600',
  attended: 'bg-green-200 text-green-900',
  missed: 'bg-red-200 text-red-900',
  cancelled: 'bg-amber-200 text-amber-900',
} as const;

function getLocalDateString(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function shiftDate(date: string, days: number): string {
  const shifted = new Date(`${date}T12:00:00`);
  shifted.setDate(shifted.getDate() + days);
  return getLocalDateString(shifted);
}

function formatSelectedDate(date: string): string {
  return new Date(`${date}T12:00:00`).toLocaleDateString('pt-BR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

function getWeekDates(date: string): string[] {
  const firstDay = new Date(`${date}T12:00:00`);
  firstDay.setDate(firstDay.getDate() - ((firstDay.getDay() + 6) % 7));
  return Array.from({ length: 5 }, (_, index) => {
    const day = new Date(firstDay);
    day.setDate(firstDay.getDate() + index);
    return getLocalDateString(day);
  });
}

function formatWeekRange(dates: string[]): string {
  const options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' };
  const start = new Date(`${dates[0]}T12:00:00`).toLocaleDateString('pt-BR', options);
  const end = new Date(`${dates[4]}T12:00:00`).toLocaleDateString('pt-BR', {
    ...options,
    year: 'numeric',
  });
  return `${start} – ${end}`;
}

function formatWeekday(date: string): string {
  return new Date(`${date}T12:00:00`).toLocaleDateString('pt-BR', {
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
  });
}

function getSlotIndex(time: string): number {
  const [hours, minutes] = time.slice(0, 5).split(':').map(Number);
  return Math.floor((hours * 60 + minutes - DAY_START_MINUTES) / SLOT_MINUTES);
}

export function AdminSchedule({ modality }: { modality?: Modality }) {
  const queryClient = useQueryClient();
  const currentTime = useCurrentTime();
  const [selectedDate, setSelectedDate] = useState(() => normalizeScheduleDate(getLocalDateString(new Date())));
  const [scheduleView, setScheduleView] = useState<ScheduleView>('day');
  const [selectedEmployeeIds, setSelectedEmployeeIds] = useState<string[] | null>(null);
  const [filterOpen, setFilterOpen] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [selectedClass, setSelectedClass] = useState<Class | null>(null);
  const [formError, setFormError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [formData, setFormData] = useState<AdminClassFormData>({
    account_id: '',
    student_id: '',
    modality: modality ?? 'pilates',
    date: normalizeScheduleDate(getLocalDateString(new Date())),
    start_time: '09:00',
    end_time: '10:00',
    booking_type: 'single',
    plan_id: '',
    plan_slots: [],
  });

  const weekDates = getWeekDates(selectedDate);
  const { data, isLoading, isError, error } = useQuery<ScheduleData>({
    queryKey: ['admin-schedule', selectedDate, scheduleView, modality],
    queryFn: async () => {
      let classesQuery = supabase.from('classes').select('*');
      let accountsQuery = supabase.from('accounts').select('*').eq('role', 'employee');
      if (modality) classesQuery = classesQuery.eq('modality', modality);
      if (modality) accountsQuery = accountsQuery.eq('modality', modality);
      if (scheduleView === 'week') {
        classesQuery = classesQuery.gte('date', weekDates[0]).lte('date', weekDates[4]);
      } else {
        classesQuery = classesQuery.eq('date', selectedDate);
      }

      const [accountsResult, classesResult, studentsResult, studentModalitiesResult, plansResult] = await Promise.all([
        accountsQuery.order('name'),
        classesQuery.order('start_time'),
        supabase.from('students').select('*').order('name'),
        supabase.from('student_modalities').select('*'),
        supabase.from('plans').select('*').order('name'),
      ]);

      if (accountsResult.error) throw accountsResult.error;
      if (classesResult.error) throw classesResult.error;
      if (studentsResult.error) throw studentsResult.error;
      if (studentModalitiesResult.error) throw studentModalitiesResult.error;
      if (plansResult.error) throw plansResult.error;

      const classes = (classesResult.data as Class[]).filter((scheduledClass) => (
        scheduledClass.modality !== 'karate'
      ));
      let classRecords: ScheduleData['classRecords'] = [];
      if (classes.length > 0) {
        const classRecordsResult = await supabase
          .from('class_records')
          .select('class_id,status,attendance')
          .in('class_id', classes.map((scheduledClass) => scheduledClass.id));
        if (classRecordsResult.error) throw classRecordsResult.error;
        classRecords = classRecordsResult.data as ScheduleData['classRecords'];
      }

      return {
        employees: (accountsResult.data as Account[]).filter((employee) => employee.modality !== 'karate'),
        classes,
        classRecords,
        students: studentsResult.data as Student[],
        studentModalities: studentModalitiesResult.data as StudentModality[],
        plans: (plansResult.data as Plan[]).filter((plan) => plan.is_active),
      };
    },
  });

  const employees = data?.employees ?? NO_EMPLOYEES;
  const studentModalities = data?.studentModalities ?? [];
  const plans = data?.plans ?? [];
  const studentsForModality = (targetModality: Modality) => (data?.students ?? []).filter((student) => (
    studentModalities.some((enrollment) => (
      enrollment.student_id === student.id
      && enrollment.modality === targetModality
      && enrollment.status === 'active'
    ))
  ));
  const employeesForModality = (targetModality: Modality) => employees.filter((employee) => (
    employee.modality === targetModality
  ));
  const studentPlanFor = (studentId: string, targetModality: Modality) => {
    const enrollment = studentModalities.find((item) => (
      item.student_id === studentId
      && item.modality === targetModality
      && item.status === 'active'
    ));
    return plans.find((plan) => plan.id === enrollment?.plan_id) ?? null;
  };
  const formStudents = studentsForModality(formData.modality);
  const selectedPlan = formData.plan_id
    ? plans.find((plan) => plan.id === formData.plan_id && plan.modality === formData.modality) ?? null
    : null;
  const allEmployeesSelected = selectedEmployeeIds === null;
  const visibleEmployees = allEmployeesSelected
    ? employees
    : employees.filter((employee) => selectedEmployeeIds.includes(employee.id));
  const studentNames = useMemo(
    () => new Map((data?.students ?? []).map((student) => [student.id, student.name])),
    [data?.students],
  );
  const employeeColorsById = useMemo(
    () => new Map(employees.map((employee, index) => [employee.id, employeeColors[index % employeeColors.length]])),
    [employees],
  );
  const classesByEmployee = useMemo(() => {
    const grouped = new Map<string, Class[]>();
    for (const scheduledClass of data?.classes ?? []) {
      const current = grouped.get(scheduledClass.account_id) ?? [];
      current.push(scheduledClass);
      grouped.set(scheduledClass.account_id, current);
    }
    return grouped;
  }, [data?.classes]);
  const classStatusById = useMemo(
    () => new Map((data?.classRecords ?? []).map((record) => [
      record.class_id,
      getClassDisplayStatus(record),
    ])),
    [data?.classRecords],
  );
  const columnWidths = visibleEmployees.map((employee) => {
    const classes = classesByEmployee.get(employee.id) ?? [];
    const countsBySlot = new Map<number, number>();
    for (const scheduledClass of classes) {
      const slot = getSlotIndex(scheduledClass.start_time);
      countsBySlot.set(slot, (countsBySlot.get(slot) ?? 0) + 1);
    }
    const maxEvents = Math.max(1, ...countsBySlot.values());
    return Math.max(190, maxEvents * 140);
  });

  const conflictQuery = useQuery<ExistingStudentClass | null>({
    queryKey: [
      'admin-student-time-conflict',
      formData.booking_type,
      formData.student_id,
      formData.date,
      formData.start_time,
      formData.end_time,
    ],
    enabled: showCreateModal
      && formData.booking_type === 'single'
      && Boolean(formData.student_id)
      && formData.start_time < formData.end_time,
    queryFn: () => findStudentTimeConflict(
      formData.student_id,
      formData.date,
      formData.start_time,
      formData.end_time,
    ),
  });

  const capacityQuery = useQuery<HourCapacity>({
    queryKey: [
      'admin-hour-capacity',
      formData.booking_type,
      formData.account_id,
      formData.date,
      formData.start_time,
      formData.end_time,
    ],
    enabled: showCreateModal
      && formData.booking_type === 'single'
      && Boolean(formData.account_id)
      && formData.start_time < formData.end_time,
    queryFn: () => getHourCapacity(
      formData.account_id,
      formData.date,
      formData.start_time,
      formData.end_time,
    ),
  });

  const createMutation = useMutation({
    mutationFn: async (form: AdminClassFormData) => {
      if (form.modality === 'karate') {
        throw new Error('Karatê não permite agendamento individual.');
      }
      const plan = form.booking_type === 'plan'
        ? plans.find((item) => item.id === form.plan_id && item.modality === form.modality)
        : null;
      if (form.booking_type === 'plan' && !plan) {
        throw new Error('Vincule um plano ativo ao aluno antes de criar a recorrência.');
      }
      if (plan) {
        const occurrences = generatePlanOccurrences(plan, form.date, form.plan_slots);
        const result = await savePlanSchedule(
          form.account_id,
          form.student_id,
          form.modality,
          plan.id,
          form.date,
          occurrences,
        );
        await saveStudentPlan(form.student_id, form.modality, plan.id, form.date);
        return {
          classes: result.classes,
          firstDate: result.classes[0].date,
          replacedExisting: result.replacedExisting,
          createdNew: result.createdNew,
        };
      }

      const occurrence = {
        date: form.date,
        start_time: form.start_time,
        end_time: form.end_time,
        weekday: new Date(`${form.date}T12:00:00`).getDay(),
      };
      await validateScheduleOccurrences(form.account_id, form.student_id, [occurrence]);

      const { data: createdClass, error: createError } = await supabase
        .from('classes')
        .insert({
          account_id: form.account_id,
          student_id: form.student_id,
          modality: form.modality,
          plan_id: null,
          date: occurrence.date,
          start_time: occurrence.start_time,
          end_time: occurrence.end_time,
          source: 'manual',
          slot_id: null,
          exception_id: null,
        })
        .select('*');
      if (createError) throw createError;
      if (!createdClass) throw new Error('O agendamento não retornou os dados salvos.');
      return {
        classes: [createdClass as Class],
        firstDate: occurrence.date,
        replacedExisting: false,
        createdNew: true,
      };
    },
    onSuccess: async (result, form) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-schedule'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-student-time-conflict'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-hour-capacity'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-students'] }),
        queryClient.invalidateQueries({ queryKey: ['employee-students'] }),
        queryClient.invalidateQueries({ queryKey: ['employee-student-modalities'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-payments'] }),
      ]);
      setSelectedDate(result.firstDate);
      setShowCreateModal(false);
      setFormError('');
      setSuccessMessage(
        form.booking_type === 'plan'
          ? result.replacedExisting
            ? `Plano atualizado: ${result.classes.length} aulas futuras ajustadas na agenda.`
            : result.createdNew
              ? `Plano agendado: ${result.classes.length} aulas adicionadas à agenda.`
              : 'Este plano já estava atualizado na agenda.'
          : 'Agendamento criado.',
      );
    },
    onError: (mutationError: Error) => setFormError(mutationError.message),
  });

  const openCreateModal = () => {
    setSuccessMessage('');
    const formModality = (modality && modality !== 'karate' ? modality : undefined)
      ?? employees.find((employee) => employee.modality && employee.modality !== 'karate')?.modality
      ?? 'pilates';
    const initialStudent = studentsForModality(formModality)[0];
    const initialPlan = (initialStudent ? studentPlanFor(initialStudent.id, formModality) : null)
      ?? plans.find((plan) => plan.modality === formModality)
      ?? null;
    const initialDate = selectedDate;
    const startTime = '09:00';
    const endTime = '10:00';
    setFormData({
      account_id: employeesForModality(formModality)[0]?.id ?? '',
      student_id: initialStudent?.id ?? '',
      modality: formModality,
      date: initialDate,
      start_time: startTime,
      end_time: endTime,
      booking_type: formModality === 'pilates' ? 'single' : 'plan',
      plan_id: initialPlan?.id ?? '',
      plan_slots: initialPlan
        ? createDefaultPlanSlots(initialPlan, initialDate, startTime, endTime)
        : [],
    });
    setFormError('');
    setShowCreateModal(true);
  };

  const closeCreateModal = () => {
    if (!createMutation.isPending) {
      setShowCreateModal(false);
      setFormError('');
    }
  };

  const handleCreateSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError('');
    if (formData.modality === 'karate') {
      setFormError('Novos agendamentos não estão disponíveis para Karatê.');
      return;
    }
    if (!formData.account_id || !formData.student_id) {
      setFormError('Selecione um professor e um aluno.');
      return;
    }
    if (formData.booking_type === 'single' && formData.start_time >= formData.end_time) {
      setFormError('O horário final precisa ser depois do horário inicial.');
      return;
    }
    if (formData.booking_type === 'single' && formData.modality !== 'pilates') {
      setFormError('Somente Pilates permite aula avulsa. Selecione um plano para esta modalidade.');
      return;
    }
    if (formData.booking_type === 'plan' && !selectedPlan) {
      setFormError('Selecione um plano ativo cadastrado para esta modalidade.');
      return;
    }
    if (formData.booking_type === 'plan') {
      try {
        const occurrences = generatePlanOccurrences(selectedPlan!, formData.date, formData.plan_slots);
        if (occurrences.length === 0) {
          setFormError('Não há aulas do plano entre a data inicial e o fim deste mês.');
          return;
        }
      } catch (error) {
        setFormError((error as Error).message);
        return;
      }
    }
    createMutation.mutate(formData);
  };

  const updateBookingType = (bookingType: BookingType) => {
    if (bookingType === 'single' && formData.modality !== 'pilates') return;
    const plan = studentPlanFor(formData.student_id, formData.modality)
      ?? plans.find((item) => item.modality === formData.modality)
      ?? null;
    setFormData({
      ...formData,
      booking_type: bookingType,
      plan_id: bookingType === 'plan' ? plan?.id ?? '' : '',
      plan_slots: bookingType === 'plan' && plan
        ? createDefaultPlanSlots(plan, formData.date, formData.start_time, formData.end_time)
        : [],
    });
  };

  const updateStudent = (studentId: string) => {
    const plan = studentPlanFor(studentId, formData.modality);
    setFormData({
      ...formData,
      student_id: studentId,
      booking_type: formData.modality === 'pilates' ? 'single' : 'plan',
      plan_id: plan?.id ?? '',
      plan_slots: plan
        ? createDefaultPlanSlots(plan, formData.date, formData.start_time, formData.end_time)
        : [],
    });
  };

  const updateModality = (nextModality: Modality) => {
    if (nextModality === 'karate') return;
    const nextEmployee = employeesForModality(nextModality)[0];
    const nextStudent = studentsForModality(nextModality)[0];
    const plan = (nextStudent ? studentPlanFor(nextStudent.id, nextModality) : null)
      ?? plans.find((item) => item.modality === nextModality)
      ?? null;
    setFormData({
      ...formData,
      modality: nextModality,
      account_id: nextEmployee?.id ?? '',
      student_id: nextStudent?.id ?? '',
      booking_type: nextModality === 'pilates' ? 'single' : 'plan',
      plan_id: plan?.id ?? '',
      plan_slots: plan
        ? createDefaultPlanSlots(plan, formData.date, formData.start_time, formData.end_time)
        : [],
    });
  };

  const toggleEmployee = (employeeId: string) => {
    const currentlySelected = new Set(selectedEmployeeIds ?? employees.map((employee) => employee.id));
    if (currentlySelected.has(employeeId)) {
      currentlySelected.delete(employeeId);
    } else {
      currentlySelected.add(employeeId);
    }
    setSelectedEmployeeIds([...currentlySelected]);
  };

  const selectAllEmployees = () => setSelectedEmployeeIds(null);
  const formattedDate = scheduleView === 'week' ? formatWeekRange(weekDates) : formatSelectedDate(selectedDate);
  const modalityLabel = modality ? getModalityLabel(modality) : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-surface-900">
            {modalityLabel ? `Agenda · ${modalityLabel}` : 'Agenda'}
          </h1>
          <p className="mt-1 text-surface-500">
            {modality
              ? `Visualize os horários e agendamentos de ${modalityLabel} por professor.`
              : 'Visualize os horários e agendamentos por professor.'}
          </p>
        </div>

        {successMessage && (
          <p className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800" role="status">
            {successMessage}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setSelectedDate((date) => (
              scheduleView === 'week'
                ? normalizeScheduleDate(shiftDate(date, -7))
                : shiftScheduleDate(date, -1)
            ))}
            aria-label={scheduleView === 'week' ? 'Semana anterior' : 'Dia anterior'}
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <input
            type="date"
            value={selectedDate}
            onChange={(event) => {
              if (event.target.value) setSelectedDate(normalizeScheduleDate(event.target.value));
            }}
            className="rounded-lg border border-surface-300 bg-white px-3 py-2 text-sm text-surface-800 focus:outline-none focus:ring-2 focus:ring-primary-500"
            aria-label="Selecionar data da agenda"
          />
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setSelectedDate((date) => (
              scheduleView === 'week'
                ? normalizeScheduleDate(shiftDate(date, 7))
                : shiftScheduleDate(date, 1)
            ))}
            aria-label={scheduleView === 'week' ? 'Próxima semana' : 'Próximo dia'}
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
          <Button variant="secondary" size="sm" onClick={() => setSelectedDate(normalizeScheduleDate(getLocalDateString(new Date())))}>
            Hoje
          </Button>
          <div className="flex rounded-lg border border-surface-200 bg-white p-1" aria-label="Visualização da agenda">
            <Button
              type="button"
              size="sm"
              variant={scheduleView === 'day' ? 'primary' : 'ghost'}
              aria-pressed={scheduleView === 'day'}
              onClick={() => setScheduleView('day')}
            >
              Dia
            </Button>
            <Button
              type="button"
              size="sm"
              variant={scheduleView === 'week' ? 'primary' : 'ghost'}
              aria-pressed={scheduleView === 'week'}
              onClick={() => setScheduleView('week')}
            >
              Semana
            </Button>
          </div>
          <Button
            size="sm"
            onClick={openCreateModal}
            disabled={isLoading}
          >
            <Plus className="h-4 w-4" />
            Novo Agendamento
          </Button>
        </div>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative">
          <Button
            variant="secondary"
            onClick={() => setFilterOpen((open) => !open)}
            aria-expanded={filterOpen}
            aria-haspopup="true"
          >
            <Filter className="h-4 w-4" />
            Professores
            <span className="rounded-full bg-white px-2 py-0.5 text-xs text-surface-600">
              {visibleEmployees.length}/{employees.length}
            </span>
          </Button>

          {filterOpen && (
            <div className="absolute left-0 top-full z-20 mt-2 w-72 rounded-xl border border-surface-200 bg-white p-3 shadow-lg">
              <div className="mb-2 flex items-center justify-between">
                <p className="text-sm font-semibold text-surface-800">Mostrar na agenda</p>
                <button
                  type="button"
                  className="text-xs font-medium text-primary-700 hover:text-primary-800"
                  onClick={selectAllEmployees}
                >
                  Todos
                </button>
              </div>
              {employees.length === 0 ? (
                <p className="py-3 text-sm text-surface-500">Nenhum professor cadastrado.</p>
              ) : (
                <div className="max-h-64 space-y-1 overflow-y-auto">
                  {employees.map((employee) => {
                    const checked = allEmployeesSelected || selectedEmployeeIds.includes(employee.id);
                    const colors = employeeColorsById.get(employee.id)!;
                    return (
                      <label
                        key={employee.id}
                        className="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-2 hover:bg-surface-50"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleEmployee(employee.id)}
                          className="h-4 w-4 rounded border-surface-300 text-primary-600 focus:ring-primary-500"
                        />
                        <span className={`h-3 w-3 rounded-full ${colors.dot}`} />
                        <span className="truncate text-sm text-surface-700">{employee.name}</span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        <p className="flex items-center gap-2 text-sm capitalize text-surface-600">
          <Calendar className="h-4 w-4" />
          {formattedDate}
        </p>
      </div>

      <Card className="overflow-hidden">
        {isLoading ? (
          <div className="p-8 text-center text-sm text-surface-500">Carregando agenda...</div>
        ) : isError ? (
          <div className="p-8 text-center text-sm text-red-700" role="alert">
            Não foi possível carregar a agenda: {(error as Error).message}
          </div>
        ) : employees.length === 0 ? (
          <div className="p-10 text-center">
            <Users className="mx-auto mb-3 h-10 w-10 text-surface-300" />
            <p className="font-medium text-surface-700">Nenhum professor cadastrado</p>
            <p className="mt-1 text-sm text-surface-500">
              Cadastre um professor em <Link to="/admin/accounts" className="font-medium text-primary-700 underline">Contas</Link>.
              Depois, o administrador poderá agendar alunos e escolher o professor responsável.
            </p>
          </div>
        ) : visibleEmployees.length === 0 ? (
          <div className="p-10 text-center text-sm text-surface-500">
            Nenhum professor selecionado. Use o filtro para escolher quem deseja visualizar.
          </div>
        ) : (
          <div className="overflow-x-auto">
            {scheduleView === 'week' ? (
              <div className="min-w-[980px] space-y-4 p-4">
                {visibleEmployees.map((employee) => {
                  const colors = employeeColorsById.get(employee.id)!;
                  const employeeClasses = classesByEmployee.get(employee.id) ?? [];
                  return (
                    <section key={employee.id} className="overflow-hidden rounded-lg border border-surface-200">
                      <h3 className={`border-b border-surface-200 px-4 py-3 text-sm font-semibold ${colors.badge}`}>
                        <span className={`mr-2 inline-block h-2.5 w-2.5 rounded-full ${colors.dot}`} />
                        {employee.name}
                      </h3>
                      <div className="grid grid-cols-5">
                        {weekDates.map((date) => {
                          const dayClasses = employeeClasses.filter((scheduledClass) => scheduledClass.date === date);
                          return (
                            <div key={date} className="min-h-36 border-r border-surface-100 last:border-r-0">
                              <h4 className="border-b border-surface-200 bg-surface-50 px-2 py-2 text-center text-xs font-semibold capitalize text-surface-700">
                                {formatWeekday(date)}
                              </h4>
                              <div className="space-y-2 p-2">
                                {dayClasses.length === 0 ? (
                                  <p className="py-2 text-center text-xs text-surface-300">—</p>
                                ) : dayClasses.map((scheduledClass) => {
                                  const studentName = studentNames.get(scheduledClass.student_id) ?? 'Aluno';
                                  const hasPassed = hasClassEnded(scheduledClass.date, scheduledClass.end_time, currentTime);
                                  const classStatus = classStatusById.get(scheduledClass.id) ?? 'scheduled';
                                  return (
                                    <button
                                      type="button"
                                      key={scheduledClass.id}
                                      className={`w-full cursor-pointer rounded-md border-l-4 px-2 py-2 text-left text-xs hover:brightness-95 focus:outline-none focus:ring-2 focus:ring-primary-500 ${colors.event}`}
                                      onClick={() => setSelectedClass(scheduledClass)}
                                      aria-label={`Abrir aula de ${studentName}, ${scheduledClass.start_time.slice(0, 5)}`}
                                      title={`${scheduledClass.start_time}–${scheduledClass.end_time} · ${studentName} · ${getModalityLabel(scheduledClass.modality)}${hasPassed ? ' · Aula já passou' : ''}`}
                                    >
                                      <p className="font-semibold tabular-nums">
                                        {scheduledClass.start_time.slice(0, 5)}–{scheduledClass.end_time.slice(0, 5)}
                                      </p>
                                      <p className="mt-1 break-words font-bold">{studentName}</p>
                                      <span className={`mt-1 inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold ${classStatusStyles[classStatus]}`}>
                                        {classStatusLabels[classStatus]}
                                      </span>
                                      {hasPassed && <p className="mt-1 text-right text-[10px] font-semibold">Já passou</p>}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </section>
                  );
                })}
              </div>
            ) : (
              <div
                className="w-full"
                style={{
                  display: 'grid',
                  width: '100%',
                  minWidth: `${76 + columnWidths.reduce((total, width) => total + width, 0)}px`,
                  gridTemplateColumns: `76px ${columnWidths.map((width) => `minmax(${width}px, 1fr)`).join(' ')}`,
                }}
              >
                <div className="sticky left-0 z-10 border-b border-r border-surface-200 bg-surface-50 p-3 text-xs font-medium text-surface-500">
                  <Clock className="h-4 w-4" />
                </div>
                {visibleEmployees.map((employee) => {
                  const colors = employeeColorsById.get(employee.id)!;
                  return (
                    <div
                      key={employee.id}
                      className={`border-b border-r border-surface-200 px-3 py-3 text-sm font-semibold ${colors.badge}`}
                    >
                      <span className={`mr-2 inline-block h-2.5 w-2.5 rounded-full ${colors.dot}`} />
                      {employee.name}
                    </div>
                  );
                })}

                {Array.from({ length: SLOT_COUNT }, (_, slotIndex) => {
                  const totalMinutes = DAY_START_MINUTES + slotIndex * SLOT_MINUTES;
                  const time = `${String(Math.floor(totalMinutes / 60)).padStart(2, '0')}:${String(totalMinutes % 60).padStart(2, '0')}`;
                  return (
                    <div key={time} className="contents">
                      <div className="sticky left-0 z-10 h-16 border-b border-r border-surface-200 bg-white px-2 pt-2 text-right text-sm font-semibold tabular-nums text-surface-700">
                        {time}
                      </div>
                      {visibleEmployees.map((employee) => {
                        const events = (classesByEmployee.get(employee.id) ?? []).filter((scheduledClass) => {
                          const eventSlot = getSlotIndex(scheduledClass.start_time);
                          return eventSlot === slotIndex;
                        });
                        const colors = employeeColorsById.get(employee.id)!;
                        return (
                          <div
                            key={`${employee.id}-${time}`}
                            className="flex h-16 gap-2 overflow-x-auto border-b border-r border-surface-100 p-1"
                          >
                            {events.map((scheduledClass) => {
                              const hasPassed = hasClassEnded(scheduledClass.date, scheduledClass.end_time, currentTime);
                              const classStatus = classStatusById.get(scheduledClass.id) ?? 'scheduled';
                              return (
                                <button
                                  type="button"
                                  key={scheduledClass.id}
                                  className={`min-w-0 flex-1 cursor-pointer rounded-md border-l-4 px-2 py-1 text-left text-xs hover:brightness-95 focus:outline-none focus:ring-2 focus:ring-primary-500 ${colors.event}`}
                                  onClick={() => setSelectedClass(scheduledClass)}
                                  aria-label={`Abrir aula de ${studentNames.get(scheduledClass.student_id) ?? 'Aluno'}, ${scheduledClass.start_time.slice(0, 5)}`}
                                  title={`${scheduledClass.start_time}–${scheduledClass.end_time} · ${studentNames.get(scheduledClass.student_id) ?? 'Aluno'} · ${getModalityLabel(scheduledClass.modality)}${hasPassed ? ' · Aula já passou' : ''}`}
                                >
                                  <p className="truncate text-sm font-bold leading-5">
                                    {studentNames.get(scheduledClass.student_id) ?? 'Aluno'}
                                  </p>
                                  <p className="truncate text-[11px] font-medium leading-4">
                                    {scheduledClass.start_time}–{scheduledClass.end_time}
                                  </p>
                                  <span className={`mt-1 inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold ${classStatusStyles[classStatus]}`}>
                                    {classStatusLabels[classStatus]}
                                  </span>
                                  {hasPassed && <p className="text-right text-[10px] font-semibold leading-4">Já passou</p>}
                                </button>
                              );
                            })}
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </Card>

      <Modal
        isOpen={showCreateModal}
        onClose={closeCreateModal}
        title={`Novo Agendamento${modalityLabel ? ` · ${modalityLabel}` : ''}`}
        size="md"
        closeOnOverlayClick={!createMutation.isPending}
      >
        <form onSubmit={handleCreateSubmit} className="space-y-4">
          {formError && (
            <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700" role="alert">
              {formError}
            </p>
          )}
          {formData.booking_type === 'single' && conflictQuery.data && (
            <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700" role="alert">
              Este aluno já está agendado das {conflictQuery.data.start_time.slice(0, 5)} às {conflictQuery.data.end_time.slice(0, 5)}.
            </p>
          )}
          {formData.booking_type === 'single' && conflictQuery.isError && (
            <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700" role="alert">
              Não foi possível verificar os horários do aluno: {(conflictQuery.error as Error).message}
            </p>
          )}
          {formData.booking_type === 'single' && capacityQuery.data && !capacityQuery.data.isFull && (
            <p className="text-sm text-surface-600">
              {capacityQuery.data.hourLabel}: {capacityQuery.data.studentCount} de {MAX_ALUNOS_POR_HORA} alunos antes deste agendamento.
            </p>
          )}
          {formData.booking_type === 'single' && capacityQuery.data?.isFull && (
            <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700" role="alert">
              Este horário já atingiu o máximo de {MAX_ALUNOS_POR_HORA} alunos ({capacityQuery.data.hourLabel}) para este professor.
            </p>
          )}
          {formData.booking_type === 'single' && capacityQuery.isError && (
            <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700" role="alert">
              Não foi possível verificar a lotação do horário: {(capacityQuery.error as Error).message}
            </p>
          )}

          <p className="text-sm font-semibold text-surface-800">1. Modalidade e participantes</p>
          {!modality ? (
            <div>
              <label htmlFor="admin-class-modality" className="mb-1 block text-sm font-medium text-surface-700">
                Modalidade
              </label>
              <select
                id="admin-class-modality"
                value={formData.modality}
                onChange={(event) => updateModality(event.target.value as Modality)}
                className="w-full rounded-lg border border-surface-300 bg-white px-3 py-2 text-surface-900 focus:outline-none focus:ring-2 focus:ring-primary-500"
                required
              >
                {BOOKABLE_MODALITIES.map((item) => (
                  <option key={item.id} value={item.id}>{item.label}</option>
                ))}
              </select>
            </div>
          ) : (
            <p className="text-sm text-surface-600">Modalidade: {modalityLabel}</p>
          )}

          <div>
            <label htmlFor="admin-class-account" className="mb-1 block text-sm font-medium text-surface-700">
              Professor
            </label>
            <select
              id="admin-class-account"
              value={formData.account_id}
              onChange={(event) => setFormData({ ...formData, account_id: event.target.value })}
              className="w-full rounded-lg border border-surface-300 bg-white px-3 py-2 text-surface-900 focus:outline-none focus:ring-2 focus:ring-primary-500"
              required
            >
              {employeesForModality(formData.modality).map((employee) => (
                <option key={employee.id} value={employee.id}>{employee.name}</option>
              ))}
            </select>
            {employeesForModality(formData.modality).length === 0 && (
              <p className="mt-1 text-sm text-red-700">
                Não há professor cadastrado para esta modalidade.{' '}
                <Link to="/admin/accounts" className="font-medium underline">Cadastrar professor</Link>
              </p>
            )}
          </div>

          <div>
            <label htmlFor="admin-class-student" className="mb-1 block text-sm font-medium text-surface-700">
              Aluno
            </label>
            <select
              id="admin-class-student"
              value={formData.student_id}
              onChange={(event) => updateStudent(event.target.value)}
              className="w-full rounded-lg border border-surface-300 bg-white px-3 py-2 text-surface-900 focus:outline-none focus:ring-2 focus:ring-primary-500"
              required
            >
              {formStudents.map((student) => (
                <option key={student.id} value={student.id}>{student.name}</option>
              ))}
            </select>
            {formStudents.length === 0 && (
              <p className="mt-1 text-sm text-red-700">
                Não há aluno ativo vinculado a esta modalidade.{' '}
                <Link to="/admin/students" className="font-medium underline">
                  Cadastrar/vincular aluno
                </Link>
              </p>
            )}
          </div>

          <label className="block text-sm font-medium text-surface-700">
            {formData.booking_type === 'plan' && selectedPlan?.modality !== 'fisio'
              ? '2. Primeira data do plano'
              : '2. Data da aula'}
            <input
              type="date"
              value={formData.date}
              onChange={(event) => {
                if (event.target.value) setFormData({ ...formData, date: normalizeScheduleDate(event.target.value) });
              }}
              className="mt-1 w-full rounded-lg border border-surface-300 bg-white px-3 py-2 font-normal text-surface-900 focus:outline-none focus:ring-2 focus:ring-primary-500"
              required
            />
            {formData.booking_type === 'plan' && selectedPlan?.modality !== 'fisio' && (
              <span className="mt-1 block text-xs font-normal text-surface-500">
                O plano começa nesta data e as próximas aulas vão até o fim do mês.
              </span>
            )}
          </label>

          <BookingPlanFields
            bookingType={formData.booking_type}
            onBookingTypeChange={updateBookingType}
            plan={selectedPlan}
            plans={plans.filter((plan) => plan.modality === formData.modality)}
            selectedPlanId={formData.plan_id}
            onPlanSelect={(planId) => {
              const plan = plans.find((item) => item.id === planId && item.modality === formData.modality);
              setFormData({
                ...formData,
                plan_id: planId,
                plan_slots: plan
                  ? createDefaultPlanSlots(plan, formData.date, formData.start_time, formData.end_time)
                  : [],
              });
            }}
            modality={formData.modality}
            startDate={formData.date}
            slots={formData.plan_slots}
            onSlotsChange={(planSlots) => setFormData({ ...formData, plan_slots: planSlots })}
          />

          {formData.booking_type === 'single' && (
            <>
              <p className="text-sm font-semibold text-surface-800">4. Horário da aula</p>
              <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm font-medium text-surface-700">
              Horário de início
              <input
                type="time"
                value={formData.start_time}
                onChange={(event) => setFormData({ ...formData, start_time: event.target.value })}
                className="mt-1 w-full rounded-lg border border-surface-300 bg-white px-3 py-2 font-normal text-surface-900 focus:outline-none focus:ring-2 focus:ring-primary-500"
                required
              />
            </label>
            <label className="block text-sm font-medium text-surface-700">
              Horário de término
              <input
                type="time"
                value={formData.end_time}
                onChange={(event) => setFormData({ ...formData, end_time: event.target.value })}
                className="mt-1 w-full rounded-lg border border-surface-300 bg-white px-3 py-2 font-normal text-surface-900 focus:outline-none focus:ring-2 focus:ring-primary-500"
                required
              />
            </label>
              </div>
            </>
          )}

          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="secondary" onClick={closeCreateModal} disabled={createMutation.isPending}>
              Cancelar
            </Button>
            <Button
              type="submit"
              loading={createMutation.isPending}
              disabled={
                (formData.booking_type === 'single' && (
                  Boolean(conflictQuery.data)
                  || conflictQuery.isFetching
                  || conflictQuery.isError
                  || Boolean(capacityQuery.data?.isFull)
                  || capacityQuery.isFetching
                  || capacityQuery.isError
                ))
                || (formData.booking_type === 'plan' && !selectedPlan)
                || !formData.account_id
                || !formData.student_id
              }
            >
              Salvar agendamento
            </Button>
          </div>
        </form>
      </Modal>

      {selectedClass && (
        <ScheduleClassActionsModal
          key={selectedClass.id}
          scheduledClass={selectedClass}
          studentName={studentNames.get(selectedClass.student_id) ?? 'Aluno'}
          onClose={() => setSelectedClass(null)}
          onComplete={(message, newDate) => {
            setSelectedClass(null);
            setSuccessMessage(message);
            if (newDate) setSelectedDate(newDate);
          }}
        />
      )}
    </div>
  );
}
