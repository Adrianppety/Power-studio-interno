import { useQuery } from '@tanstack/react-query';
import { Calendar, CheckCircle2, Clock3, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Card, CardHeader, SkeletonCard } from '../../shared/components';
import { useAuth } from '../../shared/hooks/useAuth';
import { supabase } from '../../supabase/client';
import type { Class, ClassRecord, Modality, Student } from '../../supabase/types';
import { formatDateBR, getModalityLabel } from '../../shared/utils/formatters';

interface OverviewData {
  classes: Class[];
  records: Array<Pick<ClassRecord, 'class_id' | 'attendance'>>;
  students: Student[];
}

export function EmployeeOverview() {
  const { account } = useAuth();
  const modality: Modality = account?.modality ?? 'pilates';
  const now = new Date();
  const monthStart = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;

  const { data, isLoading, isError } = useQuery<OverviewData>({
    queryKey: ['employee-overview', account?.id, modality, monthStart],
    enabled: Boolean(account?.id),
    queryFn: async () => {
      const [classesResult, studentsResult, enrollmentsResult] = await Promise.all([
        supabase
          .from('classes')
          .select('*')
          .eq('account_id', account!.id)
          .eq('modality', modality)
          .gte('date', monthStart)
          .order('date', { ascending: false })
          .order('start_time', { ascending: false }),
        supabase.from('students').select('*').order('name'),
        supabase.from('student_modalities').select('student_id').eq('modality', modality).eq('status', 'active'),
      ]);

      if (classesResult.error) throw classesResult.error;
      if (studentsResult.error) throw studentsResult.error;
      if (enrollmentsResult.error) throw enrollmentsResult.error;

      const classes = classesResult.data as Class[];
      const classIds = classes.map((item) => item.id);
      let records: OverviewData['records'] = [];
      if (classIds.length > 0) {
        const recordsResult = await supabase
          .from('class_records')
          .select('class_id,attendance')
          .in('class_id', classIds);
        if (recordsResult.error) throw recordsResult.error;
        records = recordsResult.data as OverviewData['records'];
      }

      const activeStudentIds = new Set(
        (enrollmentsResult.data as Array<{ student_id: string }>).map((item) => item.student_id),
      );
      const students = (studentsResult.data as Student[]).filter((student) => activeStudentIds.has(student.id));

      return { classes, records, students };
    },
  });

  const attendanceByClass = new Map((data?.records ?? []).map((record) => [record.class_id, record.attendance]));
  const studentsById = new Map((data?.students ?? []).map((student) => [student.id, student.name]));
  const classes = data?.classes ?? [];
  const heldClasses = classes.filter((item) => attendanceByClass.get(item.id) === 'present').length;
  const scheduledClasses = classes.length;
  const modalityLabel = getModalityLabel(modality);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-surface-900">Visão Geral · {modalityLabel}</h1>
        <p className="mt-1 text-surface-500">Resumo das suas aulas neste mês</p>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <SkeletonCard /><SkeletonCard /><SkeletonCard />
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Card>
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-surface-500">Aulas no mês</p>
                  <p className="mt-1 text-2xl font-bold text-surface-900">{scheduledClasses}</p>
                </div>
                <Calendar className="h-8 w-8 text-blue-600" />
              </div>
            </Card>
            <Card>
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-surface-500">Aulas realizadas</p>
                  <p className="mt-1 text-2xl font-bold text-surface-900">{heldClasses}</p>
                </div>
                <CheckCircle2 className="h-8 w-8 text-green-600" />
              </div>
            </Card>
            <Card>
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-surface-500">Alunos ativos</p>
                  <p className="mt-1 text-2xl font-bold text-surface-900">{data?.students.length ?? 0}</p>
                </div>
                <Users className="h-8 w-8 text-teal-600" />
              </div>
            </Card>
          </div>

          {isError ? (
            <Card>
              <p className="py-6 text-center text-sm text-red-600">Não foi possível carregar suas aulas.</p>
            </Card>
          ) : (
            <Card>
              <CardHeader title="Aulas do mês" subtitle="Aulas vinculadas ao seu usuário" />
              {classes.length === 0 ? (
                <p className="py-8 text-center text-sm text-surface-500">Nenhuma aula encontrada neste mês.</p>
              ) : (
                <div className="divide-y divide-surface-100">
                  {classes.map((item) => {
                    const attendance = attendanceByClass.get(item.id);
                    return (
                      <div key={item.id} className="flex items-center justify-between gap-4 px-4 py-3">
                        <div className="min-w-0">
                          <p className="truncate font-medium text-surface-900">
                            {studentsById.get(item.student_id) ?? 'Aluno'}
                          </p>
                          <p className="mt-0.5 flex items-center gap-1 text-sm text-surface-500">
                            <Clock3 className="h-3.5 w-3.5" />
                            {formatDateBR(item.date)} às {item.start_time}
                          </p>
                        </div>
                        <span className={attendance === 'present'
                          ? 'rounded-md bg-green-100 px-2 py-1 text-xs font-semibold text-green-700'
                          : attendance === 'absent'
                            ? 'rounded-md bg-red-100 px-2 py-1 text-xs font-semibold text-red-700'
                            : 'rounded-md bg-amber-100 px-2 py-1 text-xs font-semibold text-amber-700'}>
                          {attendance === 'present' ? 'Realizada' : attendance === 'absent' ? 'Falta' : 'Marcada'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>
          )}

          {modality === 'pilates' && (
            <Link to="/employee/schedule" className="inline-flex text-sm font-medium text-primary-600 hover:underline">
              Abrir minha agenda
            </Link>
          )}
        </>
      )}
    </div>
  );
}
