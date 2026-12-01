import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Class, ClassRecord } from '../../supabase/types';
import { supabase } from '../../supabase/client';
import { BrazilianDateInput, Button, Modal } from '../../shared/components';
import { formatDateBR } from '../../shared/utils/formatters';
import { useCurrentTime } from '../../shared/hooks/useCurrentTime';
import { hasClassEnded, validateScheduleOccurrences } from './scheduleValidation';
import { normalizeScheduleDate } from './scheduleDays';

type ScheduleClassRecord = Pick<ClassRecord, 'id' | 'status' | 'attendance'>;

export function ScheduleClassActionsModal({
  scheduledClass,
  studentName,
  onClose,
  onComplete,
}: {
  scheduledClass: Class;
  studentName: string;
  onClose: () => void;
  onComplete: (message: string, newDate?: string) => void;
}) {
  const queryClient = useQueryClient();
  const currentTime = useCurrentTime();
  const [confirmCancel, setConfirmCancel] = useState(false);
  const today = `${currentTime.getFullYear()}-${String(currentTime.getMonth() + 1).padStart(2, '0')}-${String(currentTime.getDate()).padStart(2, '0')}`;
  const [newDate, setNewDate] = useState(() => (
    normalizeScheduleDate(scheduledClass.date < today ? today : scheduledClass.date)
  ));
  const [newStartTime, setNewStartTime] = useState(() => scheduledClass.start_time.slice(0, 5));
  const [newEndTime, setNewEndTime] = useState(() => scheduledClass.end_time.slice(0, 5));
  const classHasPassed = hasClassEnded(scheduledClass.date, scheduledClass.end_time, currentTime);

  const recordQuery = useQuery<ScheduleClassRecord | null>({
    queryKey: ['schedule-class-record', scheduledClass.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('class_records')
        .select('id,status,attendance')
        .eq('class_id', scheduledClass.id)
        .maybeSingle();
      if (error) throw error;
      return data as ScheduleClassRecord | null;
    },
  });

  const invalidateScheduleData = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['admin-schedule'] }),
      queryClient.invalidateQueries({ queryKey: ['employee-schedule'] }),
      queryClient.invalidateQueries({ queryKey: ['employee-class-records'] }),
      queryClient.invalidateQueries({ queryKey: ['student-detail'] }),
      queryClient.invalidateQueries({ queryKey: ['admin-payments'] }),
      queryClient.invalidateQueries({ queryKey: ['dashboard-stats'] }),
      queryClient.invalidateQueries({ queryKey: ['schedule-class-record', scheduledClass.id] }),
    ]);
  };

  const rescheduleMutation = useMutation({
    mutationFn: async ({ date, startTime, endTime }: { date: string; startTime: string; endTime: string }) => {
      const missedRecord = recordQuery.data?.status === 'missed' || recordQuery.data?.attendance === 'absent';
      if (hasClassEnded(scheduledClass.date, scheduledClass.end_time, currentTime) && !missedRecord) {
        throw new Error('Uma aula que já passou não pode ser remarcada.');
      }
      if (
        date === scheduledClass.date
        && startTime === scheduledClass.start_time.slice(0, 5)
        && endTime === scheduledClass.end_time.slice(0, 5)
      ) {
        throw new Error('Altere o dia ou o horário desta aula antes de remarcar.');
      }
      if (date < today) {
        throw new Error('Escolha hoje ou uma data futura para remarcar a aula.');
      }
      if (startTime >= endTime) {
        throw new Error('O horário de término deve ser depois do horário de início.');
      }

      const occurrence = {
        date,
        start_time: startTime,
        end_time: endTime,
        weekday: new Date(`${date}T12:00:00`).getDay(),
      };
      await validateScheduleOccurrences(
        scheduledClass.account_id,
        scheduledClass.student_id,
        [occurrence],
        [scheduledClass.id],
      );

      const { error } = await supabase
        .from('classes')
        .update({ date, start_time: startTime, end_time: endTime })
        .eq('id', scheduledClass.id);
      if (error) throw error;

      if (missedRecord) {
        const { error: recordError } = await supabase
          .from('class_records')
          .update({
            status: 'scheduled',
            attendance: null,
            recorded_at: new Date().toISOString(),
          })
          .eq('class_id', scheduledClass.id);
        if (recordError) throw recordError;
      }
      return date;
    },
    onSuccess: async (date) => {
      await invalidateScheduleData();
      onComplete(`Aula remarcada para ${formatDateBR(date)}.`, date);
    },
  });

  const missedMutation = useMutation({
    mutationFn: async () => {
      if (!hasClassEnded(scheduledClass.date, scheduledClass.end_time, currentTime)) {
        throw new Error('Só é possível registrar falta depois do horário da aula.');
      }
      const record = recordQuery.data;
      if (
        record?.status === 'attended'
        || record?.attendance === 'present'
        || record?.status === 'missed'
        || record?.attendance === 'absent'
        || record?.status === 'cancelled'
      ) {
        throw new Error('Esta aula já tem um registro de presença ou cancelamento.');
      }

      const attendanceFields = scheduledClass.modality === 'karate'
        ? { attendance: 'absent' as const }
        : {};
      const recordUpdate = {
        status: 'missed' as const,
        ...attendanceFields,
        recorded_at: new Date().toISOString(),
      };
      const { error } = recordQuery.data?.id
        ? await supabase.from('class_records').update(recordUpdate).eq('id', recordQuery.data.id)
        : await supabase.from('class_records').insert({
          class_id: scheduledClass.id,
          ...recordUpdate,
        });
      if (error) throw error;
    },
    onSuccess: async () => {
      await invalidateScheduleData();
      onComplete(`Falta de ${studentName} registrada.`);
    },
  });

  const cancelMutation = useMutation({
    mutationFn: async () => {
      if (hasClassEnded(scheduledClass.date, scheduledClass.end_time, currentTime)) {
        throw new Error('Uma aula que já passou não pode ser cancelada.');
      }
      if (
        recordQuery.data?.status === 'attended'
        || recordQuery.data?.attendance === 'present'
        || recordQuery.data?.status === 'missed'
        || recordQuery.data?.attendance === 'absent'
        || recordQuery.data?.status === 'cancelled'
      ) {
        throw new Error('Esta aula já possui um registro e não pode ser cancelada.');
      }

      const record = {
        status: 'cancelled' as const,
        attendance: null,
        recorded_at: new Date().toISOString(),
      };
      const { error } = recordQuery.data?.id
        ? await supabase.from('class_records').update(record).eq('id', recordQuery.data.id)
        : await supabase.from('class_records').insert({
          class_id: scheduledClass.id,
          ...record,
        });
      if (error) throw error;
    },
    onSuccess: async () => {
      await invalidateScheduleData();
      onComplete(`Aula de ${studentName} cancelada.`);
    },
  });

  const attendedMutation = useMutation({
    mutationFn: async () => {
      if (!hasClassEnded(scheduledClass.date, scheduledClass.end_time, currentTime)) {
        throw new Error('Só é possível registrar a aula realizada depois do horário da aula.');
      }
      const { data: existingRecord, error: existingRecordError } = await supabase
        .from('class_records')
        .select('id,status,attendance')
        .eq('class_id', scheduledClass.id)
        .maybeSingle();
      if (existingRecordError) throw existingRecordError;
      if (
        existingRecord?.status === 'missed'
        || existingRecord?.attendance === 'absent'
        || existingRecord?.status === 'cancelled'
      ) {
        throw new Error('Esta aula já foi registrada como falta ou cancelamento.');
      }

      const attendanceFields = scheduledClass.modality === 'karate'
        ? { attendance: 'present' as const }
        : {};
      const record = {
        status: 'attended' as const,
        ...attendanceFields,
        recorded_at: new Date().toISOString(),
      };
      const { error } = existingRecord
        ? await supabase.from('class_records').update(record).eq('id', existingRecord.id)
        : await supabase.from('class_records').insert({ class_id: scheduledClass.id, ...record });
      if (error) throw error;
    },
    onSuccess: async () => {
      await invalidateScheduleData();
      onComplete(`Aula de ${studentName} registrada como realizada.`);
    },
  });

  const record = recordQuery.data;
  const alreadyMissed = record?.status === 'missed' || record?.attendance === 'absent';
  const alreadyAttended = record?.status === 'attended' || record?.attendance === 'present';
  const cancelled = record?.status === 'cancelled';
  const isPending = rescheduleMutation.isPending || missedMutation.isPending || attendedMutation.isPending || cancelMutation.isPending;
  const actionError = rescheduleMutation.error ?? missedMutation.error ?? attendedMutation.error ?? cancelMutation.error;

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={`Aula de ${studentName}`}
      size="sm"
      closeOnOverlayClick={!isPending}
    >
      <div className="space-y-4">
        <p className="text-sm text-surface-600">
          {formatDateBR(scheduledClass.date)} · {scheduledClass.start_time.slice(0, 5)}–{scheduledClass.end_time.slice(0, 5)}
        </p>

        {recordQuery.isLoading ? (
          <p className="text-sm text-surface-500">Verificando o registro da aula...</p>
        ) : recordQuery.isError ? (
          <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700" role="alert">
            Não foi possível verificar a presença: {(recordQuery.error as Error).message}
          </p>
        ) : (
          <>
            {alreadyMissed && (
              <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800" role="status">
                Falta já registrada.
              </p>
            )}
            {alreadyAttended && (
              <p className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800" role="status">
                Esta aula já está registrada como realizada.
              </p>
            )}
            {classHasPassed && !alreadyMissed && !alreadyAttended && !cancelled && (
              <Button
                type="button"
                className="w-full"
                disabled={recordQuery.isLoading || recordQuery.isError || isPending}
                loading={attendedMutation.isPending}
                onClick={() => attendedMutation.mutate()}
              >
                Registrar aula realizada
              </Button>
            )}
            {cancelled && (
              <p className="rounded-lg border border-surface-200 bg-surface-50 p-3 text-sm text-surface-700" role="status">
                Esta aula está cancelada.
              </p>
            )}

            {!classHasPassed && !alreadyMissed && !alreadyAttended && !cancelled && (
              <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-3">
                <p className="text-sm text-amber-900">Se esta aula não acontecerá, registre o cancelamento para atualizar a agenda.</p>
                {confirmCancel ? (
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="secondary"
                      className="w-full"
                      disabled={isPending}
                      onClick={() => setConfirmCancel(false)}
                    >
                      Manter aula
                    </Button>
                    <Button
                      type="button"
                      className="w-full"
                      loading={cancelMutation.isPending}
                      disabled={recordQuery.isLoading || recordQuery.isError || isPending}
                      onClick={() => cancelMutation.mutate()}
                    >
                      Confirmar cancelamento
                    </Button>
                  </div>
                ) : (
                  <Button
                    type="button"
                    variant="secondary"
                    className="w-full"
                    disabled={recordQuery.isLoading || recordQuery.isError || isPending}
                    onClick={() => setConfirmCancel(true)}
                  >
                    Cancelar aula
                  </Button>
                )}
              </div>
            )}

            {(!classHasPassed || alreadyMissed) && !alreadyAttended && !cancelled && (
              <form
                className="space-y-3 rounded-lg border border-surface-200 p-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  rescheduleMutation.mutate({ date: newDate, startTime: newStartTime, endTime: newEndTime });
                }}
              >
                <div className="grid grid-cols-2 gap-3">
                  <label className="col-span-2 block text-sm font-medium text-surface-700">
                    Dia da aula
                    <BrazilianDateInput
                      min={today}
                      value={newDate}
                      onChange={(value) => setNewDate(normalizeScheduleDate(value))}
                      required
                      className="mt-1 w-full rounded-lg border border-surface-300 bg-white px-3 py-2 font-normal text-surface-900 focus:outline-none focus:ring-2 focus:ring-primary-500"
                    />
                  </label>
                  <label className="flex min-h-16 flex-col justify-end text-sm font-medium text-surface-700">
                    <span>Horário de início</span>
                    <input
                      type="time"
                      value={newStartTime}
                      onChange={(event) => setNewStartTime(event.target.value)}
                      required
                      className="mt-1 w-full rounded-lg border border-surface-300 bg-white px-3 py-2 font-normal text-surface-900 focus:outline-none focus:ring-2 focus:ring-primary-500"
                    />
                  </label>
                  <label className="flex min-h-16 flex-col justify-end text-sm font-medium text-surface-700">
                    <span>Horário de término</span>
                    <input
                      type="time"
                      value={newEndTime}
                      onChange={(event) => setNewEndTime(event.target.value)}
                      required
                      className="mt-1 w-full rounded-lg border border-surface-300 bg-white px-3 py-2 font-normal text-surface-900 focus:outline-none focus:ring-2 focus:ring-primary-500"
                    />
                  </label>
                </div>
                <p className="text-xs text-surface-500">
                  A professora será mantida. Apenas esta aula será alterada.
                  {alreadyMissed && ' A falta será removida ao remarcar.'}
                </p>
                <Button
                  type="submit"
                  loading={rescheduleMutation.isPending}
                  disabled={
                    recordQuery.isLoading
                    || recordQuery.isError
                    || (
                      newDate === scheduledClass.date
                      && newStartTime === scheduledClass.start_time.slice(0, 5)
                      && newEndTime === scheduledClass.end_time.slice(0, 5)
                    )
                  }
                  className="w-full"
                >
                  Remarcar aula
                </Button>
              </form>
            )}
            {classHasPassed && !alreadyMissed && !alreadyAttended && !cancelled && (
              <p className="text-sm text-surface-500">
                Esta aula já passou. Registre a falta para poder remarcá-la.
              </p>
            )}

            {!alreadyMissed && !alreadyAttended && !cancelled && (
              <div className="space-y-2 rounded-lg border border-surface-200 p-3">
                <p className="text-sm text-surface-700">Se a aluna não compareceu, registre a falta após o término da aula.</p>
                <Button
                  type="button"
                  variant="secondary"
                  className="w-full"
                  disabled={!classHasPassed || recordQuery.isLoading || recordQuery.isError || isPending}
                  loading={missedMutation.isPending}
                  onClick={() => missedMutation.mutate()}
                >
                  Registrar falta
                </Button>
                {!classHasPassed && (
                  <p className="text-xs text-surface-500">Disponível após o horário da aula.</p>
                )}
              </div>
            )}
          </>
        )}

        {actionError && (
          <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700" role="alert">
            Não foi possível atualizar a aula: {(actionError as Error).message}
          </p>
        )}
      </div>
    </Modal>
  );
}
