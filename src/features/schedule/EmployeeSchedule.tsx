import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Calendar, ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { Link, Navigate } from 'react-router-dom';
import { supabase } from '../../supabase/client';
import type { Class, ClassRecord, Modality, Plan, Student, StudentModality } from '../../supabase/types';
import { Button, Card, Modal } from '../../shared/components';
import { useAuth } from '../../shared/hooks/useAuth';
import { useCurrentTime } from '../../shared/hooks/useCurrentTime';
import { MAX_ALUNOS_POR_HORA, MODALIDADES } from '../../shared/constants';
import { findStudentTimeConflict, getClassDisplayStatus, getHourCapacity, hasClassEnded, savePlanSchedule, saveStudentPlan, validateScheduleOccurrences, type ExistingStudentClass, type HourCapacity } from './scheduleValidation';
import { BookingPlanFields, type BookingType } from './BookingPlanFields';
import { createDefaultPlanSlots, generatePlanOccurrences, type PlanScheduleSlot } from './planSchedule';
import { normalizeScheduleDate, shiftScheduleDate } from './scheduleDays';
import { ScheduleClassActionsModal } from './ScheduleClassActionsModal';

interface ClassFormData {
  student_id: string;
  date: string;
  start_time: string;
  end_time: string;
  booking_type: BookingType;
  plan_id: string;
  plan_slots: PlanScheduleSlot[];
}

const DAY_START_MINUTES = 7 * 60;
const SLOT_MINUTES = 60;
const SLOT_COUNT = 15;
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

function getTimeSlotIndex(time: string): number {
  const [hours, minutes] = time.slice(0, 5).split(':').map(Number);
  return Math.floor((hours * 60 + minutes - DAY_START_MINUTES) / SLOT_MINUTES);
}

export function EmployeeSchedule() {
  const { account } = useAuth();
  if (account?.modality === 'karate') {
    return <Navigate to="/employee/karate" replace />;
  }
  return <EmployeeScheduleContent />;
}

function EmployeeScheduleContent() {
  const { account } = useAuth();
  const currentTime = useCurrentTime();
  const queryClient = useQueryClient();
  const modality: Modality = account?.modality ?? 'pilates';
  const modalityLabel = MODALIDADES.find((item) => item.id === modality)?.label ?? modality;
  const [selectedDate, setSelectedDate] = useState(() => normalizeScheduleDate(getLocalDateString(new Date())));
  const [showModal, setShowModal] = useState(false);
  const [selectedClass, setSelectedClass] = useState<Class | null>(null);
  const [formError, setFormError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [formData, setFormData] = useState<ClassFormData>(() => ({
    student_id: '',
    date: normalizeScheduleDate(getLocalDateString(new Date())),
    start_time: '09:00',
    end_time: '10:00',
    booking_type: modality === 'pilates' ? 'single' : 'plan',
    plan_id: '',
    plan_slots: [],
  }));

  const { data: students = [], isLoading: studentsLoading, error: studentsError } = useQuery<Student[]>({
    queryKey: ['employee-students', modality],
    queryFn: async () => {
      const [studentsResult, modalitiesResult] = await Promise.all([
        supabase
        .from('students')
        .select('*')
        .order('name'),
        supabase
          .from('student_modalities')
          .select('student_id')
          .eq('modality', modality),
      ]);
      if (studentsResult.error) throw studentsResult.error;
      if (modalitiesResult.error) throw modalitiesResult.error;
      const studentIds = new Set((modalitiesResult.data as Array<{ student_id: string }>).map((row) => row.student_id));
      return (studentsResult.data as Student[]).filter((student) => studentIds.has(student.id));
    },
  });

  const {
    data: studentModalities = [],
    isError: studentModalitiesError,
    error: studentModalitiesErrorDetails,
  } = useQuery<StudentModality[]>({
    queryKey: ['employee-student-modalities', modality],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('student_modalities')
        .select('*')
        .eq('modality', modality)
        .eq('status', 'active');
      if (error) throw error;
      return data as StudentModality[];
    },
  });

  const { data: plans = [], isError: plansError, error: plansErrorDetails } = useQuery<Plan[]>({
    queryKey: ['active-plans', modality],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('plans')
        .select('*')
        .eq('modality', modality);
      if (error) throw error;
      return (data as Plan[]).filter((plan) => plan.is_active);
    },
  });

  const planForStudent = (studentId: string): Plan | null => {
    const enrollment = studentModalities.find((item) => item.student_id === studentId);
    return plans.find((plan) => plan.id === enrollment?.plan_id) ?? null;
  };
  const selectedPlan = formData.plan_id
    ? plans.find((plan) => plan.id === formData.plan_id) ?? null
    : null;

  const {
    data: scheduledClasses = [],
    isLoading: classesLoading,
    isError: classesError,
    error: classesErrorDetails,
  } = useQuery<Class[]>({
    queryKey: ['employee-schedule', account?.id, selectedDate, modality],
    enabled: Boolean(account?.id),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('classes')
        .select('*')
        .eq('account_id', account!.id)
        .eq('date', selectedDate)
        .eq('modality', modality)
        .order('start_time');
      if (error) throw error;
      return data as Class[];
    },
  });

  const classRecordsQuery = useQuery<Array<Pick<ClassRecord, 'class_id' | 'status' | 'attendance'>>>({
    queryKey: ['employee-class-records', scheduledClasses.map((scheduledClass) => scheduledClass.id)],
    enabled: scheduledClasses.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('class_records')
        .select('class_id,status,attendance')
        .in('class_id', scheduledClasses.map((scheduledClass) => scheduledClass.id));
      if (error) throw error;
      return data as Array<Pick<ClassRecord, 'class_id' | 'status' | 'attendance'>>;
    },
  });
  const classStatusById = new Map((classRecordsQuery.data ?? []).map((record) => [
    record.class_id,
    getClassDisplayStatus(record),
  ]));

  const conflictQuery = useQuery<ExistingStudentClass | null>({
    queryKey: [
      'student-time-conflict',
      formData.student_id,
      formData.date,
      formData.start_time,
      formData.end_time,
    ],
    enabled: showModal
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
    queryKey: ['employee-hour-capacity', account?.id, formData.date, formData.start_time, formData.end_time],
    enabled: showModal
      && formData.booking_type === 'single'
      && Boolean(account?.id)
      && formData.start_time < formData.end_time,
    queryFn: () => getHourCapacity(
      account!.id,
      formData.date,
      formData.start_time,
      formData.end_time,
    ),
  });

  const createMutation = useMutation({
    mutationFn: async (form: ClassFormData) => {
      if (!account?.id) throw new Error('Não foi possível identificar o professor logado.');
      const plan = form.booking_type === 'plan'
        ? plans.find((item) => item.id === form.plan_id)
        : null;
      if (form.booking_type === 'plan' && !plan) {
        throw new Error('Vincule um plano ativo à aluna antes de criar a recorrência.');
      }
      if (plan) {
        const occurrences = generatePlanOccurrences(plan, form.date, form.plan_slots);
        const result = await savePlanSchedule(
          account.id,
          form.student_id,
          modality,
          plan.id,
          form.date,
          occurrences,
        );
        await saveStudentPlan(form.student_id, modality, plan.id, form.date);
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
      await validateScheduleOccurrences(account.id, form.student_id, [occurrence]);

      const { data, error } = await supabase
        .from('classes')
        .insert({
          account_id: account.id,
          student_id: form.student_id,
          modality,
          plan_id: null,
          date: occurrence.date,
          start_time: occurrence.start_time,
          end_time: occurrence.end_time,
          source: 'manual',
          slot_id: null,
          exception_id: null,
        })
        .select('*');
      if (error) throw error;
      if (!data) throw new Error('O agendamento não retornou os dados salvos.');
      return {
        classes: [data as Class],
        firstDate: occurrence.date,
        replacedExisting: false,
        createdNew: true,
      };
    },
    onSuccess: async (result, form) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['employee-schedule'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-schedule'] }),
        queryClient.invalidateQueries({ queryKey: ['student-time-conflict'] }),
        queryClient.invalidateQueries({ queryKey: ['employee-hour-capacity'] }),
        queryClient.invalidateQueries({ queryKey: ['employee-student-modalities'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-students'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-payments'] }),
      ]);
      setSelectedDate(result.firstDate);
      setShowModal(false);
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
    onError: (error: Error) => setFormError(error.message),
  });

  const studentNames = new Map(students.map((student) => [student.id, student.name]));
  const classesByTimeSlot = new Map<number, Class[]>();
  const classesOutsideGrid: Class[] = [];
  for (const scheduledClass of scheduledClasses) {
    const slotIndex = getTimeSlotIndex(scheduledClass.start_time);
    if (slotIndex < 0 || slotIndex >= SLOT_COUNT) {
      classesOutsideGrid.push(scheduledClass);
      continue;
    }
    const classesInSlot = classesByTimeSlot.get(slotIndex) ?? [];
    classesInSlot.push(scheduledClass);
    classesByTimeSlot.set(slotIndex, classesInSlot);
  }
  const maxEventsInTimeSlot = Math.max(
    1,
    ...Array.from(classesByTimeSlot.values(), (events) => events.length),
  );
  const scheduleColumnMinWidth = Math.max(280, maxEventsInTimeSlot * 140);

  const openModal = () => {
    setSuccessMessage('');
    const firstStudentId = students[0]?.id ?? '';
    const plan = planForStudent(firstStudentId)
      ?? plans.find((item) => item.modality === modality)
      ?? null;
    const date = selectedDate;
    const startTime = '09:00';
    const endTime = '10:00';
    setFormData({
      student_id: firstStudentId,
      date,
      start_time: startTime,
      end_time: endTime,
      booking_type: modality === 'pilates' ? 'single' : 'plan',
      plan_id: plan?.id ?? '',
      plan_slots: plan ? createDefaultPlanSlots(plan, date, startTime, endTime) : [],
    });
    setFormError('');
    setShowModal(true);
  };

  const closeModal = () => {
    if (!createMutation.isPending) {
      setShowModal(false);
      setFormError('');
    }
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError('');
    if (!formData.student_id) {
      setFormError('Cadastre ou selecione um aluno antes de agendar.');
      return;
    }
    if (formData.booking_type === 'single' && formData.start_time >= formData.end_time) {
      setFormError('O horário final precisa ser depois do horário inicial.');
      return;
    }
    if (formData.booking_type === 'single' && modality !== 'pilates') {
      setFormError('Somente Pilates permite aula avulsa. Selecione um plano para esta modalidade.');
      return;
    }
    if (formData.booking_type === 'plan' && !selectedPlan) {
      setFormError('Vincule um plano ativo à aluna antes de criar a recorrência.');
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
    if (bookingType === 'single' && modality !== 'pilates') return;
    const plan = planForStudent(formData.student_id)
      ?? plans.find((item) => item.modality === modality)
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
    const plan = planForStudent(studentId);
    setFormData({
      ...formData,
      student_id: studentId,
      booking_type: modality === 'pilates' ? 'single' : 'plan',
      plan_id: plan?.id ?? '',
      plan_slots: plan
        ? createDefaultPlanSlots(plan, formData.date, formData.start_time, formData.end_time)
        : [],
    });
  };

  const selectedDateLabel = new Date(`${selectedDate}T12:00:00`).toLocaleDateString('pt-BR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-surface-900">Minha Agenda</h1>
          <p className="mt-1 text-surface-500">Agendamentos de {modalityLabel}</p>
        </div>
        <Button onClick={openModal} disabled={studentsLoading || students.length === 0}>
          <Plus className="h-5 w-5" />
          Novo agendamento
        </Button>
      </div>

      {successMessage && (
        <p className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800" role="status">
          {successMessage}
        </p>
      )}

      {studentsError && (
        <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700" role="alert">
          Não foi possível carregar os alunos: {(studentsError as Error).message}
        </p>
      )}
      {studentModalitiesError && (
        <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700" role="alert">
          Não foi possível carregar os planos vinculados aos alunos: {(studentModalitiesErrorDetails as Error).message}
        </p>
      )}
      {plansError && (
        <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700" role="alert">
          Não foi possível carregar os planos: {(plansErrorDetails as Error).message}
        </p>
      )}

      {students.length === 0 && !studentsLoading && !studentsError && (
        <p className="rounded-lg border border-surface-200 bg-white p-4 text-sm text-surface-600">
          Ainda não há alunos de {modalityLabel}.{' '}
          <Link to="/employee/students" className="font-medium text-primary-700 underline">
            Cadastre um aluno
          </Link>{' '}
          para adicioná-lo à agenda.
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="secondary"
          size="sm"
          onClick={() => setSelectedDate((date) => shiftScheduleDate(date, -1))}
          aria-label="Dia anterior"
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
          aria-label="Selecionar data"
        />
        <Button
          variant="secondary"
          size="sm"
          onClick={() => setSelectedDate((date) => shiftScheduleDate(date, 1))}
          aria-label="Próximo dia"
        >
          <ChevronRight className="h-4 w-4" />
        </Button>
        <Button variant="secondary" size="sm" onClick={() => setSelectedDate(normalizeScheduleDate(getLocalDateString(new Date())))}>
          Hoje
        </Button>
        <p className="ml-1 flex items-center gap-2 text-sm capitalize text-surface-600">
          <Calendar className="h-4 w-4" />
          {selectedDateLabel}
        </p>
      </div>

      <Card>
        {classesLoading ? (
          <p className="p-8 text-center text-surface-500">Carregando agenda...</p>
        ) : classesError || classRecordsQuery.isError ? (
          <p className="p-8 text-center text-sm text-red-700" role="alert">
            Não foi possível carregar a agenda: {((classesErrorDetails ?? classRecordsQuery.error) as Error).message}
          </p>
        ) : (
          <>
            {scheduledClasses.length === 0 && (
              <p className="border-b border-surface-100 p-4 text-sm text-surface-500">
                Nenhum agendamento para este dia.
              </p>
            )}
            <div className="overflow-x-auto">
              <div
                className="min-w-max"
                style={{ display: 'grid', gridTemplateColumns: `76px minmax(${scheduleColumnMinWidth}px, 1fr)` }}
              >
                <div className="sticky left-0 z-10 border-b border-r border-surface-200 bg-surface-50 p-3 text-xs font-medium text-surface-500">
                  <Calendar className="h-4 w-4" />
                </div>
                <div className={`border-b border-surface-200 px-4 py-3 text-sm font-semibold ${
                  modality === 'kick' || modality === 'karate'
                    ? 'bg-orange-50 text-orange-800'
                    : 'bg-teal-50 text-teal-800'
                }`}>
                  Minha agenda · {modalityLabel}
                </div>

                {Array.from({ length: SLOT_COUNT }, (_, slotIndex) => {
                  const totalMinutes = DAY_START_MINUTES + slotIndex * SLOT_MINUTES;
                  const time = `${String(Math.floor(totalMinutes / 60)).padStart(2, '0')}:${String(totalMinutes % 60).padStart(2, '0')}`;
                  const events = classesByTimeSlot.get(slotIndex) ?? [];
                  return (
                    <div key={time} className="contents">
                      <div className="sticky left-0 z-10 h-16 border-b border-r border-surface-200 bg-white px-2 pt-2 text-right text-sm font-semibold tabular-nums text-surface-700">
                        {time}
                      </div>
                      <div className="flex h-16 gap-2 overflow-x-auto border-b border-surface-100 p-1">
                          {events.map((scheduledClass) => {
                            const hasPassed = hasClassEnded(scheduledClass.date, scheduledClass.end_time, currentTime);
                            const classStatus = classStatusById.get(scheduledClass.id) ?? 'scheduled';
                            return (
                              <button
                                type="button"
                                key={scheduledClass.id}
                                className={`min-w-[130px] flex-1 cursor-pointer rounded-md border-l-4 px-2 py-1 text-left text-xs hover:brightness-95 focus:outline-none focus:ring-2 focus:ring-primary-500 ${
                                  modality === 'kick' || modality === 'karate'
                                    ? 'border-orange-500 bg-orange-100 text-orange-950'
                                    : 'border-teal-500 bg-teal-100 text-teal-950'
                                }`}
                                onClick={() => setSelectedClass(scheduledClass)}
                                aria-label={`Abrir aula de ${studentNames.get(scheduledClass.student_id) ?? 'Aluno não encontrado'}, ${scheduledClass.start_time.slice(0, 5)}`}
                                title={`${scheduledClass.start_time}–${scheduledClass.end_time} · ${studentNames.get(scheduledClass.student_id) ?? 'Aluno não encontrado'}${hasPassed ? ' · Aula já passou' : ''}`}
                              >
                                <p className="truncate text-sm font-bold leading-5">
                                  {studentNames.get(scheduledClass.student_id) ?? 'Aluno não encontrado'}
                                </p>
                                <p className="truncate text-[11px] font-medium leading-4">
                                  {scheduledClass.start_time}–{scheduledClass.end_time}
                                </p>
                                <span className={`mt-1 inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold ${classStatusStyles[classStatus]}`}>
                                  {classStatusLabels[classStatus]}
                                </span>
                                {hasPassed && <p className="truncate text-[10px] font-semibold">Aula já passou</p>}
                              </button>
                            );
                          })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
            {classesOutsideGrid.length > 0 && (
              <div className="border-t border-surface-200 p-4">
                <p className="mb-2 text-xs font-medium uppercase tracking-wide text-surface-500">
                  Outros horários
                </p>
                <ul className="space-y-2">
                  {classesOutsideGrid.map((scheduledClass) => (
                    <li key={scheduledClass.id}>
                      <button
                        type="button"
                        className="text-left text-sm text-surface-700 hover:text-primary-700 hover:underline focus:outline-none focus:ring-2 focus:ring-primary-500"
                        onClick={() => setSelectedClass(scheduledClass)}
                      >
                        {scheduledClass.start_time}–{scheduledClass.end_time} · {studentNames.get(scheduledClass.student_id) ?? 'Aluno não encontrado'}
                        {' · '}{classStatusLabels[classStatusById.get(scheduledClass.id) ?? 'scheduled']}
                        {hasClassEnded(scheduledClass.date, scheduledClass.end_time, currentTime) && ' · Aula já passou'}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
      </Card>

      <Modal
        isOpen={showModal}
        onClose={closeModal}
        title={`Novo agendamento · ${modalityLabel}`}
        size="md"
        closeOnOverlayClick={!createMutation.isPending}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700" role="alert">
              {formError}
            </p>
          )}
          {formData.booking_type === 'single' && conflictQuery.data && (
            <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700" role="alert">
              Este aluno já está agendado das {conflictQuery.data.start_time.slice(0, 5)} às {conflictQuery.data.end_time.slice(0, 5)}. Escolha um horário sem sobreposição.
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
              O limite de {MAX_ALUNOS_POR_HORA} alunos já foi atingido em {capacityQuery.data.hourLabel}.
            </p>
          )}
          {formData.booking_type === 'single' && capacityQuery.isError && (
            <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700" role="alert">
              Não foi possível verificar a lotação do horário: {(capacityQuery.error as Error).message}
            </p>
          )}

          <p className="text-sm font-semibold text-surface-800">1. Quem vai participar?</p>
          <div>
            <label htmlFor="class-student" className="mb-1 block text-sm font-medium text-surface-700">
              Aluna
            </label>
            <select
              id="class-student"
              value={formData.student_id}
              onChange={(event) => updateStudent(event.target.value)}
              className="w-full rounded-lg border border-surface-300 bg-white px-3 py-2 text-surface-900 focus:outline-none focus:ring-2 focus:ring-primary-500"
              required
            >
              {students.map((student) => (
                <option key={student.id} value={student.id}>{student.name}</option>
              ))}
            </select>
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
            plans={plans}
            selectedPlanId={formData.plan_id}
            onPlanSelect={(planId) => {
              const plan = plans.find((item) => item.id === planId);
              setFormData({
                ...formData,
                plan_id: planId,
                plan_slots: plan
                  ? createDefaultPlanSlots(plan, formData.date, formData.start_time, formData.end_time)
                  : [],
              });
            }}
            modality={modality}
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
            <Button type="button" variant="secondary" onClick={closeModal} disabled={createMutation.isPending}>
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
          studentName={studentNames.get(selectedClass.student_id) ?? 'Aluno não encontrado'}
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
