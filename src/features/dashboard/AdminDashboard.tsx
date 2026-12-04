import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState, type ChangeEvent } from 'react';
import { Link } from 'react-router-dom';
import { Card, CardHeader, Badge, Table, SkeletonCard, Button, ConfirmDialog } from '../../shared/components';
import { formatBRL, formatDateBR, getModalityLabel, getModalityColor, cn } from '../../shared/utils/formatters';
import { supabase } from '../../supabase/client';
import { Users, Calendar, CreditCard, Shield, Download, Upload, Database } from 'lucide-react';
import { DashboardTrends } from './DashboardTrends';

const BACKUP_TABLES = [
  'accounts',
  'students',
  'plans',
  'student_modalities',
  'evolution_notes',
  'monthly_charges',
  'schedule_slots',
  'schedule_exceptions',
  'classes',
  'class_records',
  'payments',
  'fisio_repasse_config',
] as const;

type BackupTable = typeof BACKUP_TABLES[number];
type DatabaseBackup = {
  app: 'Power Studio';
  version: 1;
  exportedAt: string;
  tables: Partial<Record<BackupTable, unknown[]>>;
};

interface DashboardStats {
  totalStudents: number;
  totalAccounts: number;
  classesToday: number;
  totalScheduledClasses: number;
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
  ranking: Array<{ studentId: string; name: string; present: number; total: number }>;
}

export function AdminDashboard({ modality }: { modality?: 'pilates' | 'karate' | 'kick' }) {
  const modalityLabel = modality ? getModalityLabel(modality) : null;
  const modalityRoute = modality === 'kick' ? 'kickbox' : modality;
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [pendingBackup, setPendingBackup] = useState<DatabaseBackup | null>(null);
  const [backupMessage, setBackupMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const { data: stats, isLoading: statsLoading } = useQuery<DashboardStats>({
    queryKey: ['dashboard-stats', modality],
    queryFn: async () => {
      const now = new Date();
      const today = [
        now.getFullYear(),
        String(now.getMonth() + 1).padStart(2, '0'),
        String(now.getDate()).padStart(2, '0'),
      ].join('-');
      const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().split('T')[0];

      const [studentsResult, modalitiesResult, accountsResult, classesResult, paymentsResult, recordsResult] = await Promise.all([
        supabase.from('students').select('*'),
        supabase.from('student_modalities').select('*'),
        supabase.from('accounts').select('*'),
        supabase.from('classes').select('*'),
        supabase.from('payments').select('*'),
        supabase.from('class_records').select('class_id,attendance'),
      ]);

      if (studentsResult.error) throw studentsResult.error;
      if (modalitiesResult.error) throw modalitiesResult.error;
      if (accountsResult.error) throw accountsResult.error;
      if (classesResult.error) throw classesResult.error;
      if (paymentsResult.error) throw paymentsResult.error;
      if (recordsResult.error) throw recordsResult.error;

      const allStudents = (studentsResult.data ?? []) as Array<{ id: string; name: string }>;
      const allModalities = (modalitiesResult.data ?? []) as Array<{ student_id: string; modality: string }>;
      const allAccounts = (accountsResult.data ?? []) as Array<{ id: string; name: string; role: string; modality: string | null }>;
      const allClasses = (classesResult.data ?? []) as Array<{
        id: string;
        date: string;
        start_time: string;
        modality: string;
        student_id: string;
        account_id: string;
      }>;
      const allRecords = (recordsResult.data ?? []) as Array<{ class_id: string; attendance: 'present' | 'absent' | null }>;
      const allPayments = (paymentsResult.data ?? []) as Array<{
        id: string;
        date: string;
        amount_cents: number;
        modality: string;
        student_id: string;
        account_id: string;
      }>;

      const studentsById = new Map(allStudents.map((student) => [student.id, student.name]));
      const accountsById = new Map(allAccounts.map((account) => [account.id, account.name]));

      const filteredModalities = modality
        ? allModalities.filter((row) => row.modality === modality)
        : allModalities;
      const filteredClasses = modality
        ? allClasses.filter((row) => row.modality === modality)
        : allClasses;
      const filteredPayments = modality
        ? allPayments.filter((row) => row.modality === modality)
        : allPayments;

      const totalStudents = new Set(filteredModalities.map((row) => row.student_id).filter(Boolean)).size;
      const totalAccounts = modality
        ? new Set(
          allAccounts
            .filter((account) => account.role === 'employee' && account.modality === modality)
            .map((account) => account.id)
        ).size
        : new Set(allAccounts.filter((account) => account.role === 'employee').map((account) => account.id)).size;

      const classesToday = filteredClasses.filter((row) => row.date === today).length;
      const totalScheduledClasses = filteredClasses.length;
      const totalClassesHeld = filteredClasses.filter((row) => row.date < today).length;
      const monthlyRevenue = filteredPayments
        .filter((row) => row.date >= monthStart)
        .reduce((sum, payment) => sum + payment.amount_cents, 0);

      const recentClasses = [...filteredClasses]
        .sort((left, right) => right.date.localeCompare(left.date) || right.start_time.localeCompare(left.start_time))
        .slice(0, 10)
        .map((row) => ({
          id: row.id,
          date: row.date,
          start_time: row.start_time,
          modality: row.modality,
          student: studentsById.get(row.student_id) ? { name: studentsById.get(row.student_id)! } : null,
          account: accountsById.get(row.account_id) ? { name: accountsById.get(row.account_id)! } : null,
        }));

      const ranking = modality === 'karate' || modality === 'kick'
        ? (() => {
            const activeStudentIds = new Set(
              filteredModalities
                .filter((row) => row.modality === modality)
                .map((row) => row.student_id)
                .filter(Boolean),
            );
            const classesById = new Map(filteredClasses.map((row) => [row.id, row.student_id]));
            const counts = new Map<string, { present: number; total: number }>();
            for (const record of allRecords) {
              const studentId = classesById.get(record.class_id);
              if (!studentId || !activeStudentIds.has(studentId)) continue;
              const current = counts.get(studentId) ?? { present: 0, total: 0 };
              current.total += 1;
              if (record.attendance === 'present') current.present += 1;
              counts.set(studentId, current);
            }
            return [...activeStudentIds]
              .map((studentId) => ({
                studentId,
                name: studentsById.get(studentId) ?? 'Aluno',
                present: counts.get(studentId)?.present ?? 0,
                total: counts.get(studentId)?.total ?? 0,
              }))
              .sort((left, right) => right.present - left.present
                || right.total - left.total
                || left.name.localeCompare(right.name, 'pt-BR'));
          })()
        : [];

      const recentPayments = [...filteredPayments]
        .sort((left, right) => right.date.localeCompare(left.date))
        .slice(0, 10)
        .map((row) => ({
          id: row.id,
          date: row.date,
          amount_cents: row.amount_cents,
          modality: row.modality,
          student: studentsById.get(row.student_id) ? { name: studentsById.get(row.student_id)! } : null,
          account: accountsById.get(row.account_id) ? { name: accountsById.get(row.account_id)! } : null,
        }));

      return {
        totalStudents,
        totalAccounts,
        classesToday,
        totalScheduledClasses,
        totalClassesHeld,
        totalPending: monthlyRevenue,
        recentClasses,
        recentPayments,
        ranking,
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
    ...(modality !== 'karate' && modality !== 'kick'
      ? [{
          title: 'Aulas Marcadas',
          value: stats?.totalScheduledClasses ?? 0,
          icon: Calendar,
          color: 'bg-purple-100 text-purple-600',
          iconBg: 'bg-purple-500',
        }]
      : []),
    {
      title: 'Receita (Mês)',
      value: formatBRL(stats?.totalPending ?? 0),
      icon: CreditCard,
      color: 'bg-amber-100 text-amber-600',
      iconBg: 'bg-amber-500',
    },
  ];

  async function handleExportBackup() {
    setIsExporting(true);
    setBackupMessage(null);

    try {
      const tables: Partial<Record<BackupTable, unknown[]>> = {};
      for (const tableName of BACKUP_TABLES) {
        const { data, error } = await supabase.from(tableName).select('*');
        if (error) throw error;
        tables[tableName] = (data ?? []) as unknown[];
      }

      const backup: DatabaseBackup = {
        app: 'Power Studio',
        version: 1,
        exportedAt: new Date().toISOString(),
        tables,
      };
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      const date = new Date().toISOString().slice(0, 10);
      link.href = url;
      link.download = `power-studio-backup-${date}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setBackupMessage({ type: 'success', text: 'Backup exportado com sucesso.' });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Não foi possível exportar os dados.';
      setBackupMessage({ type: 'error', text: message });
    } finally {
      setIsExporting(false);
    }
  }

  function handleChooseBackup(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setBackupMessage(null);
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as Partial<DatabaseBackup>;
        if (
          parsed.app !== 'Power Studio'
          || parsed.version !== 1
          || typeof parsed.tables !== 'object'
          || parsed.tables === null
          || Array.isArray(parsed.tables)
        ) {
          throw new Error('Arquivo de backup inválido.');
        }

        const tables: DatabaseBackup['tables'] = {};
        for (const tableName of BACKUP_TABLES) {
          const rows = parsed.tables[tableName];
          if (rows !== undefined && !Array.isArray(rows)) {
            throw new Error(`Dados inválidos na tabela ${tableName}.`);
          }
          if (Array.isArray(rows)) tables[tableName] = rows;
        }

        setPendingBackup({
          app: 'Power Studio',
          version: 1,
          exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : '',
          tables,
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Não foi possível ler o arquivo.';
        setBackupMessage({ type: 'error', text: message });
      }
    };
    reader.readAsText(file);
  }

  async function handleImportBackup() {
    if (!pendingBackup) return;

    setIsImporting(true);
    setBackupMessage(null);
    try {
      for (const tableName of BACKUP_TABLES) {
        const rows = pendingBackup.tables[tableName];
        if (!rows?.length) continue;

        const { error } = await supabase
          .from(tableName)
          .upsert(rows, { onConflict: 'id' });
        if (error) throw error;
      }

      setPendingBackup(null);
      await queryClient.invalidateQueries();
      setBackupMessage({
        type: 'success',
        text: 'Dados importados com sucesso. Atualize a página se alguma tela não estiver atualizada.',
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Não foi possível importar os dados.';
      setBackupMessage({ type: 'error', text: message });
      setPendingBackup(null);
    } finally {
      setIsImporting(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className={`text-2xl font-bold ${modality === 'pilates' ? 'text-teal-700' : modality === 'karate' ? 'text-orange-700' : modality === 'kick' ? 'text-red-700' : 'text-surface-900'}`}>
            {modalityLabel ? `Visão Geral · ${modalityLabel}` : 'Visão Geral'}
          </h1>
          <p className="text-surface-500 mt-1">
            {modalityLabel ? `Resumo dos indicadores de ${modalityLabel}` : 'Visão geral do studio'}
          </p>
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

      <DashboardTrends modality={modality} />

      {(modality === 'karate' || modality === 'kick') && (
        <Card>
          <CardHeader
            title={`Ranking de frequência · ${modalityLabel}`}
            subtitle="Alunos com mais aulas realizadas aparecem primeiro"
          />
          <div className="overflow-x-auto p-4 pt-0">
            {!stats?.ranking.length ? (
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
                  {stats.ranking.map((item, index) => (
                    <tr key={item.studentId} className="border-b border-surface-100">
                      <td className="py-3 text-center">
                        <span className={`inline-flex h-8 w-8 items-center justify-center rounded-full font-bold ${modality === 'kick' ? 'bg-red-100 text-red-800' : 'bg-orange-100 text-orange-800'}`}>
                          {index + 1}º
                        </span>
                      </td>
                      <td className="py-3 font-medium text-surface-900">{item.name}</td>
                      <td className="py-3 text-center font-semibold text-green-700">{item.present}</td>
                      <td className="py-3 text-center text-surface-700">{item.total}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </Card>
      )}

      {/* Ações rápidas */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Link
          to={modalityRoute ? `/admin/${modalityRoute}/students` : '/admin/students'}
          className="block rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500"
        >
          <Card className="hover:shadow-md transition-shadow cursor-pointer">
            <CardHeader title="Cadastrar Aluno" subtitle={modalityLabel ? `Novo aluno de ${modalityLabel}` : 'Novo aluno no sistema'} />
            <div className="flex items-center justify-center h-12 text-primary-600">
              <Users className="h-8 w-8" />
            </div>
          </Card>
        </Link>
        <Link
          to="/admin/accounts"
          className="block rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500"
        >
          <Card className="hover:shadow-md transition-shadow cursor-pointer">
            <CardHeader title="Nova Conta" subtitle="Adicionar professor" />
            <div className="flex items-center justify-center h-12 text-green-600">
              <Shield className="h-8 w-8" />
            </div>
          </Card>
        </Link>
        <Link
          to={modalityRoute ? `/admin/${modalityRoute}/prices` : '/admin/plans'}
          className="block rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500"
        >
          <Card className="hover:shadow-md transition-shadow cursor-pointer">
            <CardHeader title="Configurar Planos" subtitle="Preços e modalidades" />
            <div className="flex items-center justify-center h-12 text-purple-600">
              <CreditCard className="h-8 w-8" />
            </div>
          </Card>
        </Link>
        <Link
          to={modality === 'pilates' ? '/admin/pilates/schedule' : modality === 'karate' ? '/admin/karate' : modality === 'kick' ? '/admin/kickbox' : '/admin/schedule'}
          className="block rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500"
        >
          <Card className="hover:shadow-md transition-shadow cursor-pointer">
            <CardHeader
              title={modality === 'karate' || modality === 'kick' ? 'Fazer Chamada' : 'Ver Agenda'}
              subtitle={modality === 'karate' || modality === 'kick' ? 'Presença e frequência dos alunos' : 'Agendamentos da semana'}
            />
            <div className="flex items-center justify-center h-12 text-amber-600">
              <Calendar className="h-8 w-8" />
            </div>
          </Card>
        </Link>
      </div>

      {/* Últimas aulas */}
      <Card>
        <CardHeader
          title={modalityLabel ? `Últimas Aulas · ${modalityLabel}` : 'Últimas Aulas'}
          subtitle={stats
            ? `${stats.totalClassesHeld} ${stats.totalClassesHeld === 1 ? 'aula já realizada' : 'aulas já realizadas'}`
            : undefined}
          action={
            <a href={modality === 'kick' ? '/admin/kickbox' : modality === 'karate' ? '/admin/karate' : modality ? `/admin/${modality}/schedule` : '/admin/schedule'} className="text-sm text-primary-600 hover:underline">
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
            <a href={modalityRoute ? `/admin/${modalityRoute}/finance` : '/admin/payments'} className="text-sm text-primary-600 hover:underline">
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

      {!modality && (
        <Card>
          <CardHeader
            title="Backup do banco de dados"
            subtitle="Exporte todas as informações ou restaure um backup anterior"
          />
          <div className="flex flex-col gap-4 p-4 pt-0 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3 text-surface-600">
              <Database className="mt-0.5 h-5 w-5 shrink-0 text-primary-600" />
              <p className="text-sm">
                O arquivo JSON inclui alunos, contas, planos, agendas, aulas, presenças e pagamentos.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={handleChooseBackup}
              />
              <Button
                type="button"
                variant="secondary"
                onClick={() => fileInputRef.current?.click()}
                disabled={isImporting}
              >
                <Upload className="h-4 w-4" />
                Importar
              </Button>
              <Button
                type="button"
                onClick={handleExportBackup}
                loading={isExporting}
                disabled={isImporting}
              >
                <Download className="h-4 w-4" />
                Exportar dados
              </Button>
            </div>
          </div>
          {backupMessage && (
            <div className={`mx-4 mb-4 rounded-lg px-4 py-3 text-sm ${backupMessage.type === 'success'
              ? 'bg-green-50 text-green-700'
              : 'bg-red-50 text-red-700'
              }`}>
              {backupMessage.text}
            </div>
          )}
        </Card>
      )}

      <ConfirmDialog
        isOpen={pendingBackup !== null}
        onClose={() => setPendingBackup(null)}
        onConfirm={handleImportBackup}
        title="Importar backup"
        message="Os dados do arquivo serão adicionados ou atualizados no banco atual. Nenhum registro existente será apagado."
        confirmText="Importar dados"
        variant="primary"
        loading={isImporting}
      />
    </div>
  );
}