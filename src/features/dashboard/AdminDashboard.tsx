import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Card, CardHeader, Badge, Table, SkeletonCard } from '../../shared/components';
import { formatBRL, formatDateBR, getModalityLabel, getModalityColor, cn } from '../../shared/utils/formatters';
import { supabase } from '../../supabase/client';
import { Users, Calendar, CreditCard, AlertTriangle, Shield } from 'lucide-react';

interface DashboardStats {
  totalStudents: number;
  totalAccounts: number;
  classesToday: number;
  totalClassesHeld: number;
  totalPending: number;
  recentClasses: Array<{
    id: string;
    date: string;
    start_time: string;
    student?: { name: string } | null;
    modality: string;
    account?: { name: string } | null;
  }>;
  recentPayments: Array<{
    id: string;
    date: string;
    amount_cents: number;
    student?: { name: string } | null;
    modality: string;
    account?: { name: string } | null;
  }>;
}

export function AdminDashboard({ modality }: { modality?: 'pilates' | 'karate' }) {
  const modalityLabel = modality === 'pilates' ? 'Pilates' : modality === 'karate' ? 'Karatê' : null;

  const { data: stats, isLoading: statsLoading } = useQuery<DashboardStats>({
    queryKey: ['dashboard-stats', modality],
    queryFn: async () => {
      const studentsQuery = modality
        ? supabase
            .from('student_modalities')
            .select('student_id', { count: 'exact', head: true })
            .eq('modality', modality)
            .eq('status', 'active')
        : supabase.from('students').select('*', { count: 'exact', head: true });
      const accountsQuery = modality
        ? supabase.from('classes').select('account_id').eq('modality', modality)
        : supabase.from('accounts').select('*', { count: 'exact', head: true });
      let recentClassesQuery = supabase
        .from('classes')
        .select('*, student:students(name), account:accounts(name)')
        .order('date', { ascending: false })
        .limit(10);
      let recentPaymentsQuery = supabase
        .from('payments')
        .select('*, student:students(name), account:accounts(name)')
        .order('date', { ascending: false })
        .limit(10);
      const now = new Date();
      const today = [
        now.getFullYear(),
        String(now.getMonth() + 1).padStart(2, '0'),
        String(now.getDate()).padStart(2, '0'),
      ].join('-');
      let totalClassesQuery = supabase
        .from('classes')
        .select('id', { count: 'exact', head: true })
        .lt('date', today);

      if (modality) {
        recentClassesQuery = recentClassesQuery.eq('modality', modality);
        recentPaymentsQuery = recentPaymentsQuery.eq('modality', modality);
        totalClassesQuery = totalClassesQuery.eq('modality', modality);
      }

      const [
        studentsResult,
        accountsResult,
        recentClassesResult,
        recentPaymentsResult,
        totalClassesResult,
      ] = await Promise.all([
        studentsQuery,
        accountsQuery,
        recentClassesQuery,
        recentPaymentsQuery,
        totalClassesQuery,
      ]);

      const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().split('T')[0];
      let monthlyPaymentsQuery = supabase
        .from('payments')
        .select('amount_cents')
        .gte('date', monthStart);
      if (modality) monthlyPaymentsQuery = monthlyPaymentsQuery.eq('modality', modality);
      const { data: monthlyPayments } = await monthlyPaymentsQuery;

      const monthlyRevenue = (monthlyPayments as Array<{ amount_cents: number }> | null)
        ?.reduce((sum, payment) => sum + payment.amount_cents, 0) ?? 0;

      let todayClassesQuery = supabase
        .from('classes')
        .select('*', { count: 'exact', head: true })
        .eq('date', today);
      if (modality) todayClassesQuery = todayClassesQuery.eq('modality', modality);
      const { count: classesToday } = await todayClassesQuery;
      const totalAccounts = modality
        ? new Set((accountsResult.data ?? []).map((item: { account_id: string }) => item.account_id)).size
        : accountsResult.count ?? 0;

      return {
        totalStudents: studentsResult.count ?? 0,
        totalAccounts,
        classesToday: classesToday ?? 0,
        totalClassesHeld: totalClassesResult.count ?? 0,
        totalPending: monthlyRevenue,
        recentClasses: (recentClassesResult.data as DashboardStats['recentClasses']) ?? [],
        recentPayments: (recentPaymentsResult.data as DashboardStats['recentPayments']) ?? [],
      };
    },
  });

  const statCards = [
    {
      title: modality ? 'Alunos Ativos' : 'Total de Alunos',
      value: stats?.totalStudents ?? 0,
      icon: Users,
      color: 'bg-blue-100 text-blue-600',
      iconBg: 'bg-blue-500',
    },
    {
      title: modality ? 'Instrutores' : 'Professores',
      value: stats?.totalAccounts ?? 0,
      icon: Shield,
      color: 'bg-green-100 text-green-600',
      iconBg: 'bg-green-500',
    },
    {
      title: 'Aulas Hoje',
      value: stats?.classesToday ?? 0,
      icon: Calendar,
      color: 'bg-purple-100 text-purple-600',
      iconBg: 'bg-purple-500',
    },
    {
      title: 'Receita (Mês)',
      value: formatBRL(stats?.totalPending ?? 0),
      icon: CreditCard,
      color: 'bg-amber-100 text-amber-600',
      iconBg: 'bg-amber-500',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className={`text-2xl font-bold ${modality === 'pilates' ? 'text-teal-700' : modality === 'karate' ? 'text-orange-700' : 'text-surface-900'}`}>
            {modalityLabel ? `Visão Geral · ${modalityLabel}` : 'Visão Geral'}
          </h1>
          <p className="text-surface-500 mt-1">
            {modalityLabel ? `Resumo dos indicadores de ${modalityLabel}` : 'Visão geral do studio'}
          </p>
        </div>
        <div className="flex items-center gap-2 text-sm text-surface-500">
          <AlertTriangle className="h-4 w-4 text-amber-500" />
          <span>Versão de teste — dados apenas visuais</span>
        </div>
      </div>

      {/* Cards de estatísticas */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {statCards.map((stat) => (
          <Card key={stat.title} className="hover:shadow-md transition-shadow">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-sm font-medium text-surface-600">{stat.title}</p>
                <p className="text-2xl font-bold text-surface-900 mt-1">{stat.value}</p>
              </div>
              <div className={cn('w-12 h-12 rounded-xl flex items-center justify-center', stat.iconBg)}>
                <stat.icon className="h-6 w-6 text-white" />
              </div>
            </div>
          </Card>
        ))}
      </div>

      {/* Ações rápidas */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Link
          to={modality ? `/admin/${modality}/students` : '/admin/students'}
          className="block rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500"
        >
          <Card className="hover:shadow-md transition-shadow cursor-pointer">
            <CardHeader title="Cadastrar Aluno" subtitle={modalityLabel ? `Novo aluno de ${modalityLabel}` : 'Novo aluno no sistema'} />
            <div className="flex items-center justify-center h-12 text-primary-600">
              <Users className="h-8 w-8" />
            </div>
          </Card>
        </Link>
        <Card className="hover:shadow-md transition-shadow cursor-pointer">
          <CardHeader title="Nova Conta" subtitle="Adicionar professor" />
          <div className="flex items-center justify-center h-12 text-green-600">
            <Shield className="h-8 w-8" />
          </div>
        </Card>
        <Card className="hover:shadow-md transition-shadow cursor-pointer">
          <CardHeader title="Configurar Planos" subtitle="Preços e modalidades" />
          <div className="flex items-center justify-center h-12 text-purple-600">
            <CreditCard className="h-8 w-8" />
          </div>
        </Card>
        <Card className="hover:shadow-md transition-shadow cursor-pointer">
          <CardHeader title="Ver Agenda" subtitle="Agendamentos da semana" />
          <div className="flex items-center justify-center h-12 text-amber-600">
            <Calendar className="h-8 w-8" />
          </div>
        </Card>
      </div>

      {/* Últimas aulas */}
      <Card>
        <CardHeader
          title={modalityLabel ? `Últimas Aulas · ${modalityLabel}` : 'Últimas Aulas'}
          subtitle={stats
            ? `${stats.totalClassesHeld} ${stats.totalClassesHeld === 1 ? 'aula já realizada' : 'aulas já realizadas'}`
            : undefined}
          action={
            <a href={modality ? `/admin/${modality}/schedule` : '/admin/schedule'} className="text-sm text-primary-600 hover:underline">
              Ver todas →
            </a>
          }
        />
        {statsLoading ? (
          Array.from({ length: 3 }).map((_, i) => <SkeletonCard key={i} />)
        ) : !stats || stats.recentClasses.length === 0 ? (
          <div className="text-center py-8 text-surface-500">Nenhuma aula registrada</div>
        ) : (
          <Table
            columns={[
              { key: 'date', header: 'Data', render: (row) => formatDateBR(row.date) },
              { key: 'start_time', header: 'Hora', render: (row) => row.start_time?.slice(0, 5) },
              { key: 'student', header: 'Aluno', render: (row) => row.student?.name ?? '—' },
              { key: 'modality', header: 'Modalidade', render: (row) => (
                <Badge className={getModalityColor(row.modality)}>{getModalityLabel(row.modality)}</Badge>
              )},
              { key: 'account', header: 'Professor', render: (row) => row.account?.name ?? '—' },
            ]}
            data={stats.recentClasses ?? []}
            keyExtractor={(row) => row.id}
            emptyMessage="Nenhuma aula recente"
          />
        )}
      </Card>

      {/* Últimos pagamentos */}
      <Card>
        <CardHeader
          title={modalityLabel ? `Últimos Pagamentos · ${modalityLabel}` : 'Últimos Pagamentos'}
          action={
            <a href={modality ? `/admin/${modality}/finance` : '/admin/payments'} className="text-sm text-primary-600 hover:underline">
              Ver todos →
            </a>
          }
        />
        {statsLoading ? (
          Array.from({ length: 3 }).map((_, i) => <SkeletonCard key={i} />)
        ) : !stats || stats.recentPayments.length === 0 ? (
          <div className="text-center py-8 text-surface-500">Nenhum pagamento registrado</div>
        ) : (
          <Table
            columns={[
              { key: 'date', header: 'Data', render: (row) => formatDateBR(row.date) },
              { key: 'student', header: 'Aluno', render: (row) => row.student?.name ?? '—' },
              { key: 'modality', header: 'Modalidade', render: (row) => (
                <Badge className={getModalityColor(row.modality)}>{getModalityLabel(row.modality)}</Badge>
              )},
              { key: 'amount_cents', header: 'Valor', render: (row) => formatBRL(row.amount_cents) },
              { key: 'account', header: 'Recebido por', render: (row) => row.account?.name ?? '—' },
            ]}
            data={stats.recentPayments ?? []}
            keyExtractor={(row) => row.id}
            emptyMessage="Nenhum pagamento recente"
          />
        )}
      </Card>
    </div>
  );
}