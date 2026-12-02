import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Card, CardHeader } from '../../shared/components';
import { getModalityLabel } from '../../shared/utils/formatters';
import { supabase } from '../../supabase/client';
import type { Account, Class, ClassRecord, StudentModality } from '../../supabase/types';

type DashboardModality = 'pilates' | 'karate' | 'kick';

interface MonthBucket {
  key: string;
  start: string;
  end: string;
  label: string;
  shortLabel: string;
}

interface EmployeeTrend {
  id: string;
  name: string;
  modality: Account['modality'];
  monthlyCounts: number[];
  total: number;
}

interface DashboardTrendsData {
  monthlyEnrollments: number[];
  employees: EmployeeTrend[];
}

const defaultEmployeeColors = [
  { bar: 'bg-teal-500', legend: 'bg-teal-500' },
  { bar: 'bg-orange-500', legend: 'bg-orange-500' },
  { bar: 'bg-violet-500', legend: 'bg-violet-500' },
];

const kickEmployeeColors = [
  { bar: 'bg-red-500', legend: 'bg-red-500' },
  { bar: 'bg-rose-500', legend: 'bg-rose-500' },
  { bar: 'bg-orange-500', legend: 'bg-orange-500' },
];

function formatLocalDate(date: Date): string {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
}

function getLastSixMonths(): MonthBucket[] {
  const now = new Date();
  return Array.from({ length: 6 }, (_, index) => {
    const date = new Date(now.getFullYear(), now.getMonth() - 5 + index, 1);
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
    const label = date.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
    const shortLabel = date.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '');
    const end = new Date(date.getFullYear(), date.getMonth() + 1, 0);
    return {
      key,
      start: formatLocalDate(date),
      end: formatLocalDate(end),
      label,
      shortLabel,
    };
  });
}

export function DashboardTrends({ modality }: { modality?: DashboardModality }) {
  const months = useMemo(() => getLastSixMonths(), []);
  const employeeColors = modality === 'kick' ? kickEmployeeColors : defaultEmployeeColors;
  const { data, isLoading, isError, error } = useQuery<DashboardTrendsData>({
    queryKey: ['dashboard-trends', modality ?? 'all', months[0].key, months[months.length - 1].key],
    queryFn: async () => {
      const [enrollmentsResult, classesResult, accountsResult] = await Promise.all([
        supabase.from('student_modalities').select('student_id,modality,start_date'),
        supabase
          .from('classes')
          .select('id,account_id,modality,date')
          .gte('date', months[0].start)
          .lte('date', months[months.length - 1].end),
        supabase.from('accounts').select('id,name,role,modality'),
      ]);
      if (enrollmentsResult.error) throw enrollmentsResult.error;
      if (classesResult.error) throw classesResult.error;
      if (accountsResult.error) throw accountsResult.error;

      const enrollments = enrollmentsResult.data as Array<Pick<StudentModality, 'student_id' | 'modality' | 'start_date'>>;
      const classes = classesResult.data as Array<Pick<Class, 'id' | 'account_id' | 'modality' | 'date'>>;
      const accounts = accountsResult.data as Array<Pick<Account, 'id' | 'name' | 'role' | 'modality'>>;
      const monthIndexes = new Map(months.map((month, index) => [month.key, index]));
      const enrolledStudentsByMonth = months.map(() => new Set<string>());

      for (const enrollment of enrollments) {
        if (modality && enrollment.modality !== modality) continue;
        const monthIndex = monthIndexes.get(enrollment.start_date.slice(0, 7));
        if (monthIndex !== undefined) enrolledStudentsByMonth[monthIndex].add(enrollment.student_id);
      }

      const relevantClasses = classes.filter((scheduledClass) => (
        !modality || scheduledClass.modality === modality
      ));
      let classRecords: Array<Pick<ClassRecord, 'class_id' | 'status' | 'attendance'>> = [];
      if (relevantClasses.length > 0) {
        const recordsResult = await supabase
          .from('class_records')
          .select('class_id,status,attendance')
          .in('class_id', relevantClasses.map((scheduledClass) => scheduledClass.id));
        if (recordsResult.error) throw recordsResult.error;
        classRecords = recordsResult.data as Array<Pick<ClassRecord, 'class_id' | 'status' | 'attendance'>>;
      }

      const recordsByClassId = new Map(classRecords.map((record) => [record.class_id, record]));
      const employeeAccounts = accounts.filter((account) => (
        account.role === 'employee'
        && (!modality || account.modality === modality)
      ));
      const employeeCounts = new Map(employeeAccounts.map((account) => [
        account.id,
        months.map(() => 0),
      ]));

      for (const scheduledClass of relevantClasses) {
        const monthIndex = monthIndexes.get(scheduledClass.date.slice(0, 7));
        const record = recordsByClassId.get(scheduledClass.id);
        const attended = record?.status === 'attended' || record?.attendance === 'present';
        const monthlyCounts = employeeCounts.get(scheduledClass.account_id);
        if (monthIndex === undefined || !attended || !monthlyCounts) continue;
        monthlyCounts[monthIndex] += 1;
      }

      const employees = employeeAccounts
        .map((account) => {
          const monthlyCounts = employeeCounts.get(account.id) ?? months.map(() => 0);
          return {
            id: account.id,
            name: account.name,
            modality: account.modality,
            monthlyCounts,
            total: monthlyCounts.reduce((sum, count) => sum + count, 0),
          };
        })
        .filter((employee) => employee.total > 0)
        .sort((left, right) => right.total - left.total || left.name.localeCompare(right.name))
        .slice(0, 3);

      return {
        monthlyEnrollments: enrolledStudentsByMonth.map((students) => students.size),
        employees,
      };
    },
  });

  if (isLoading) {
    return (
      <Card>
        <p className="py-8 text-center text-sm text-surface-500">Carregando evolução mensal...</p>
      </Card>
    );
  }

  if (isError) {
    return (
      <Card>
        <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700" role="alert">
          Não foi possível carregar os gráficos: {(error as Error).message}
        </p>
      </Card>
    );
  }

  const maxEnrollments = Math.max(...(data?.monthlyEnrollments ?? []), 1);
  const topEmployees = data?.employees ?? [];
  const maxAttendedClasses = Math.max(
    ...topEmployees.flatMap((employee) => employee.monthlyCounts),
    1,
  );
  const enrollmentDescription = months.map((month, index) => (
    `${month.label}: ${data?.monthlyEnrollments[index] ?? 0} novas matrículas`
  )).join('. ');
  const employeeDescription = months.map((month, monthIndex) => {
    const employees = topEmployees
      .map((employee) => `${employee.name}: ${employee.monthlyCounts[monthIndex]}`)
      .join(', ');
    return `${month.label}: ${employees || 'nenhuma aula concluída'}`;
  }).join('. ');

  return (
    <section className="space-y-4" aria-labelledby="dashboard-trends-title">
      <div>
        <h2 id="dashboard-trends-title" className="text-xl font-semibold text-surface-900">
          Evolução dos últimos 6 meses
        </h2>
        <p className="mt-1 text-sm text-surface-500">
          Novas matrículas e aulas concluídas por funcionário.
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Novas matrículas"
            subtitle="Alunos com início de matrícula em cada mês"
          />
          <div
            className="grid h-48 grid-cols-6 items-end gap-2"
            role="img"
            aria-label={enrollmentDescription}
          >
            {months.map((month, index) => {
              const count = data?.monthlyEnrollments[index] ?? 0;
              const height = count === 0 ? 0 : Math.max((count / maxEnrollments) * 100, 6);
              const barColor = modality === 'pilates'
                ? 'bg-teal-500'
                : modality === 'karate'
                  ? 'bg-orange-500'
                  : modality === 'kick'
                    ? 'bg-red-500'
                  : 'bg-primary-600';
              return (
                <div key={month.key} className="flex h-full min-w-0 flex-col items-center justify-end gap-2">
                  <span className="text-xs font-medium tabular-nums text-surface-700">{count}</span>
                  <div className="flex h-32 w-full items-end rounded bg-surface-50">
                    <div
                      className={`w-full rounded-t transition-all ${barColor}`}
                      style={{ height: `${height}%` }}
                    />
                  </div>
                  <span className="truncate text-xs capitalize text-surface-500">{month.shortLabel}</span>
                </div>
              );
            })}
          </div>
          <p className="sr-only">{enrollmentDescription}</p>
        </Card>

        <Card>
          <CardHeader
            title="Aulas concluídas por funcionário"
            subtitle="Evolução mensal dos 3 funcionários com mais aulas"
          />
          {topEmployees.length === 0 ? (
            <p className="py-8 text-center text-sm text-surface-500">
              Nenhuma aula concluída nos últimos 6 meses.
            </p>
          ) : (
            <>
              <div
                className="grid h-48 grid-cols-6 gap-2"
                role="img"
                aria-label={employeeDescription}
              >
                {months.map((month, monthIndex) => (
                  <div key={month.key} className="flex h-full min-w-0 flex-col items-center justify-end gap-2">
                    <div className="flex h-32 w-full items-end justify-center gap-1 rounded bg-surface-50 px-1">
                      {topEmployees.map((employee, employeeIndex) => {
                        const count = employee.monthlyCounts[monthIndex];
                        const height = count === 0 ? 0 : Math.max((count / maxAttendedClasses) * 100, 6);
                        return (
                          <div
                            key={employee.id}
                            className={`w-full max-w-4 rounded-t ${employeeColors[employeeIndex].bar}`}
                            style={{ height: `${height}%` }}
                            title={`${employee.name}: ${count} aulas em ${month.label}`}
                          />
                        );
                      })}
                    </div>
                    <span className="truncate text-xs capitalize text-surface-500">{month.shortLabel}</span>
                  </div>
                ))}
              </div>
              <p className="sr-only">{employeeDescription}</p>
              <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-2">
                {topEmployees.map((employee, index) => (
                  <li key={employee.id} className="flex items-center gap-2 text-xs text-surface-600">
                    <span className={`h-2.5 w-2.5 rounded-sm ${employeeColors[index].legend}`} />
                    <span>
                      {employee.name}
                      {!modality && employee.modality && ` · ${getModalityLabel(employee.modality)}`}
                    </span>
                    <span className="font-semibold tabular-nums text-surface-900">{employee.total}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Card>
      </div>
    </section>
  );
}
