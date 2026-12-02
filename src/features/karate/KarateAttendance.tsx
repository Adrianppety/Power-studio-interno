import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, ClipboardList, Plus, UserX } from 'lucide-react';
import { supabase } from '../../supabase/client';
import type { Account, Class, ClassRecord, Student, StudentModality } from '../../supabase/types';
import { BrazilianDateInput, Button, Card, CardHeader } from '../../shared/components';

interface AttendanceData {
  accounts: Account[];
  students: Student[];
  enrollments: StudentModality[];
  dayClasses: Class[];
  dayRecords: Array<Pick<ClassRecord, 'id' | 'class_id' | 'attendance'>>;
  allClasses: Class[];
  allRecords: Array<Pick<ClassRecord, 'class_id' | 'attendance'>>;
}

function getLocalDateString(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function KarateAttendance({
  accountId,
  modality = 'karate',
}: {
  accountId?: string;
  modality?: 'karate' | 'kick';
}) {
  const queryClient = useQueryClient();
  const modalityLabel = modality === 'kick' ? 'Kickbox' : 'Karatê';
  const [selectedDate, setSelectedDate] = useState(() => getLocalDateString(new Date()));
  const [selectedAccountId, setSelectedAccountId] = useState(accountId ?? '');
  const [startTime, setStartTime] = useState('18:00');
  const [endTime, setEndTime] = useState('19:00');
  const [error, setError] = useState('');

  const dataQuery = useQuery<AttendanceData>({
    queryKey: ['modality-attendance', modality, selectedDate, accountId, selectedAccountId],
    queryFn: async () => {
      const scopeAccountId = accountId ?? selectedAccountId;

      const [accountsResult, studentsResult, enrollmentsResult, dayClassesResult, allClassesResult] = await Promise.all([
        supabase.from('accounts').select('*').eq('role', 'employee').eq('modality', modality),
        supabase.from('students').select('*').order('name'),
        supabase.from('student_modalities').select('*').eq('modality', modality),
        scopeAccountId
          ? supabase.from('classes').select('*').eq('modality', modality).eq('account_id', scopeAccountId).eq('date', selectedDate).order('start_time')
          : supabase.from('classes').select('*').eq('modality', modality).eq('date', selectedDate).order('start_time'),
        supabase.from('classes').select('*').eq('modality', modality).order('date'),
      ]);

      if (accountsResult.error) throw accountsResult.error;
      if (studentsResult.error) throw studentsResult.error;
      if (enrollmentsResult.error) throw enrollmentsResult.error;
      if (dayClassesResult.error) throw dayClassesResult.error;
      if (allClassesResult.error) throw allClassesResult.error;

      const dayClasses = dayClassesResult.data as Class[];
      const allClasses = allClassesResult.data as Class[];
      const classIds = dayClasses.map((item) => item.id);
      const allClassIds = allClasses.map((item) => item.id);

      let dayRecords: AttendanceData['dayRecords'] = [];
      if (classIds.length > 0) {
        const result = await supabase
          .from('class_records')
          .select('id,class_id,attendance')
          .in('class_id', classIds);
        if (result.error) throw result.error;
        dayRecords = result.data as AttendanceData['dayRecords'];
      }

      let allRecords: AttendanceData['allRecords'] = [];
      if (allClassIds.length > 0) {
        const result = await supabase
          .from('class_records')
          .select('class_id,attendance')
          .in('class_id', allClassIds);
        if (result.error) throw result.error;
        allRecords = result.data as AttendanceData['allRecords'];
      }

      return {
        accounts: accountsResult.data as Account[],
        students: studentsResult.data as Student[],
        enrollments: (enrollmentsResult.data as StudentModality[]).filter((item) => item.status === 'active'),
        dayClasses,
        allClasses,
        dayRecords,
        allRecords,
      };
    },
  });

  const invalidate = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['modality-attendance', modality] }),
      queryClient.invalidateQueries({ queryKey: ['dashboard-stats'] }),
      queryClient.invalidateQueries({ queryKey: ['student-detail'] }),
    ]);
  };

  const createClassMutation = useMutation({
    mutationFn: async () => {
      const targetAccountId = accountId ?? selectedAccountId;
      if (!targetAccountId) throw new Error('Selecione o professor da aula.');
      if (startTime >= endTime) throw new Error('O horário final precisa ser depois do horário inicial.');

      const freshData = await dataQuery.refetch();
      const freshStudents = (freshData.data?.students ?? []) as Student[];
      const freshEnrollments = (freshData.data?.enrollments ?? []) as StudentModality[];
      const activeStudents = freshStudents.filter((student) => (
        freshEnrollments.some((enrollment) => (
          enrollment.student_id === student.id && enrollment.status === 'active'
        ))
      ));
      if (activeStudents.length === 0) throw new Error(`Não há alunos ativos em ${modalityLabel} para esta aula.`);

      const conflict = await supabase
        .from('classes')
        .select('student_id')
        .eq('modality', modality)
        .eq('date', selectedDate)
        .in('student_id', activeStudents.map((student) => student.id));
      if (conflict.error) throw conflict.error;

      const existingStudentIds = new Set(
        ((conflict.data ?? []) as Array<{ student_id: string }>).map((item) => item.student_id)
      );
      const studentsToRegister = activeStudents.filter((student) => !existingStudentIds.has(student.id));
      if (studentsToRegister.length === 0) {
        throw new Error('A aula desta turma já foi registrada nesta data.');
      }

      const { error: insertError } = await supabase.from('classes').insert(
        studentsToRegister.map((student) => ({
          account_id: targetAccountId,
          student_id: student.id,
          modality,
          plan_id: null,
          date: selectedDate,
          start_time: startTime,
          end_time: endTime,
          source: 'manual' as const,
          slot_id: null,
          exception_id: null,
        })),
      );
      if (insertError) throw insertError;
    },
    onSuccess: async () => {
      setError('');
      await invalidate();
    },
    onError: (mutationError: Error) => setError(mutationError.message),
  });

  const attendanceMutation = useMutation({
    mutationFn: async ({ classId, studentId, attendance }: { classId?: string; studentId: string; attendance: 'present' | 'absent' }) => {
      const targetAccountId = accountId ?? selectedAccountId;
      if (!targetAccountId) throw new Error('Selecione o professor da aula.');

      let targetClassId = classId;
      if (!targetClassId) {
        const existingClass = await supabase
          .from('classes')
          .select('id')
          .eq('student_id', studentId)
          .eq('modality', modality)
          .eq('date', selectedDate)
          .maybeSingle();
        if (existingClass.error) throw existingClass.error;

        if (existingClass.data) {
          targetClassId = existingClass.data.id;
        } else {
          const createdClass = await supabase
            .from('classes')
            .insert({
              account_id: targetAccountId,
              student_id: studentId,
              modality,
              plan_id: null,
              date: selectedDate,
              start_time: startTime,
              end_time: endTime,
              source: 'manual',
              slot_id: null,
              exception_id: null,
            })
            .select('id')
            .single();
          if (createdClass.error) throw createdClass.error;
          targetClassId = createdClass.data.id;
        }
      }

      const existing = await supabase
        .from('class_records')
        .select('id')
        .eq('class_id', targetClassId)
        .maybeSingle();
      if (existing.error) throw existing.error;

      const record = {
        status: null,
        attendance,
        paid: null,
        discount_cents: 0,
        plan_used: null,
        notes: null,
        recorded_by: targetAccountId,
        recorded_at: new Date().toISOString(),
      };

      const result = existing.data
        ? await supabase.from('class_records').update(record).eq('id', existing.data.id)
        : await supabase.from('class_records').insert({ class_id: targetClassId, ...record });
      if (result.error) throw result.error;
    },
    onSuccess: invalidate,
  });

  useEffect(() => {
    if (!accountId && !selectedAccountId && dataQuery.data?.accounts.length) {
      setSelectedAccountId(dataQuery.data.accounts[0].id);
    }
  }, [accountId, dataQuery.data?.accounts, selectedAccountId]);

  const data = dataQuery.data;
  const accountsById = new Map((data?.accounts ?? []).map((item) => [item.id, item.name]));
  const activeStudentIds = new Set((data?.enrollments ?? []).map((item) => item.student_id));
  const availableStudents = (data?.students ?? []).filter((student) => activeStudentIds.has(student.id));
  const recordsByClassId = new Map((data?.dayRecords ?? []).map((record) => [record.class_id, record]));

  const classCountsByStudent = new Map<string, { present: number; total: number }>();
  for (const scheduledClass of data?.allClasses ?? []) {
    const count = classCountsByStudent.get(scheduledClass.student_id) ?? { present: 0, total: 0 };
    count.total += 1;
    classCountsByStudent.set(scheduledClass.student_id, count);
  }
  for (const record of data?.allRecords ?? []) {
    if (record.attendance !== 'present') continue;
    const scheduledClass = (data?.allClasses ?? []).find((item) => item.id === record.class_id);
    if (!scheduledClass) continue;
    const count = classCountsByStudent.get(scheduledClass.student_id) ?? { present: 0, total: 0 };
    count.present += 1;
    classCountsByStudent.set(scheduledClass.student_id, count);
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader title={`Fazer chamada · ${modalityLabel}`} subtitle="Registre a presença ou ausência de cada aula do dia" />
        <div className="space-y-4 p-4 pt-0">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <label className="block text-sm font-medium text-surface-700">
              Data da chamada
              <BrazilianDateInput
                value={selectedDate}
                onChange={setSelectedDate}
                className="mt-1 block rounded-lg border border-surface-300 bg-white px-3 py-2 text-surface-900 focus:outline-none focus:ring-2 focus:ring-primary-500"
              />
            </label>

            {!accountId && (
              <label className="block text-sm font-medium text-surface-700">
                Professor
                <select
                  value={selectedAccountId}
                  onChange={(event) => setSelectedAccountId(event.target.value)}
                  className="mt-1 block min-w-52 rounded-lg border border-surface-300 bg-white px-3 py-2 text-surface-900 focus:outline-none focus:ring-2 focus:ring-primary-500"
                >
                  <option value="">Todos</option>
                  {(data?.accounts ?? []).map((item) => (
                    <option key={item.id} value={item.id}>{item.name}</option>
                  ))}
                </select>
              </label>
            )}
          </div>

          <div className="grid gap-3 rounded-lg border border-surface-200 bg-surface-50 p-3 md:grid-cols-[140px_140px_auto] md:items-end">
            <label className="block text-sm font-medium text-surface-700">
              Início
              <input type="time" value={startTime} onChange={(event) => setStartTime(event.target.value)} className="mt-1 block w-full rounded-lg border border-surface-300 bg-white px-3 py-2" />
            </label>
            <label className="block text-sm font-medium text-surface-700">
              Término
              <input type="time" value={endTime} onChange={(event) => setEndTime(event.target.value)} className="mt-1 block w-full rounded-lg border border-surface-300 bg-white px-3 py-2" />
            </label>
            <Button
              type="button"
              onClick={() => createClassMutation.mutate()}
              loading={createClassMutation.isPending}
            >
              <Plus className="h-4 w-4" />
              Registrar aula da turma
            </Button>
          </div>

          {error && (
            <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700" role="alert">
              {error}
            </p>
          )}

          {dataQuery.isLoading ? (
            <p className="py-6 text-center text-sm text-surface-500">Carregando chamada...</p>
          ) : availableStudents.length === 0 ? (
            <div className="py-8 text-center text-surface-500">
              <ClipboardList className="mx-auto mb-3 h-10 w-10 text-surface-300" />
              Nenhum aluno ativo em {modalityLabel}.
            </div>
          ) : (
            <div className="space-y-2">
              {availableStudents.map((student) => {
                const scheduledClass = data?.dayClasses.find((item) => item.student_id === student.id);
                const record = scheduledClass ? recordsByClassId.get(scheduledClass.id) : undefined;
                const professor = scheduledClass ? accountsById.get(scheduledClass.account_id) : undefined;
                return (
                  <div key={student.id} className="grid gap-3 rounded-lg border border-surface-200 p-3 sm:grid-cols-[1fr_150px_160px] sm:items-center">
                    <div>
                      <p className="font-semibold text-surface-900">{student.name}</p>
                      <p className="text-sm text-surface-500">
                        {scheduledClass
                          ? `${scheduledClass.start_time.slice(0, 5)}–${scheduledClass.end_time.slice(0, 5)}${professor ? ` · ${professor}` : ''}`
                          : 'Aula ainda não registrada'}
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant={record?.attendance === 'present' ? 'primary' : 'secondary'}
                      loading={attendanceMutation.isPending}
                      onClick={() => attendanceMutation.mutate({ classId: scheduledClass?.id, studentId: student.id, attendance: 'present' })}
                    >
                      <Check className="h-4 w-4" /> Presente
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={record?.attendance === 'absent' ? 'danger' : 'secondary'}
                      loading={attendanceMutation.isPending}
                      onClick={() => attendanceMutation.mutate({ classId: scheduledClass?.id, studentId: student.id, attendance: 'absent' })}
                    >
                      <UserX className="h-4 w-4" /> Ausente
                    </Button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </Card>

      <Card>
        <CardHeader title={`Ranking de frequência · ${modalityLabel}`} subtitle="Alunos com mais aulas realizadas aparecem primeiro" />
        <div className="overflow-x-auto p-4 pt-0">
          {availableStudents.length === 0 ? (
            <p className="py-6 text-center text-sm text-surface-500">Nenhum aluno ativo em {modalityLabel}.</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-surface-200 text-left text-surface-600">
                  <th className="w-14 py-2 text-center">Posição</th>
                  <th className="py-2">Aluno</th>
                  <th className="py-2 text-center">Aulas realizadas</th>
                  <th className="py-2 text-center">Aulas marcadas</th>
                </tr>
              </thead>
              <tbody>
                {[...availableStudents]
                  .map((student) => ({
                    student,
                    count: classCountsByStudent.get(student.id) ?? { present: 0, total: 0 },
                  }))
                  .sort((left, right) => (
                    right.count.present - left.count.present
                    || right.count.total - left.count.total
                    || left.student.name.localeCompare(right.student.name, 'pt-BR')
                  ))
                  .map(({ student, count }, index) => (
                    <tr key={student.id} className="border-b border-surface-100">
                      <td className="py-3 text-center">
                        <span className={`inline-flex h-8 w-8 items-center justify-center rounded-full font-bold ${modality === 'kick' ? 'bg-red-100 text-red-800' : 'bg-orange-100 text-orange-800'}`}>
                          {index + 1}º
                        </span>
                      </td>
                      <td className="py-3 font-medium text-surface-900">{student.name}</td>
                      <td className="py-3 text-center font-semibold text-green-700">{count.present}</td>
                      <td className="py-3 text-center text-surface-700">{count.total}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          )}
        </div>
      </Card>
    </div>
  );
}
