import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../../supabase/client';
import { Card, CardHeader, Button, Input, Modal, Badge, Table, SkeletonCard, ConfirmDialog } from '../../shared/components';
import { Plus, Edit, Trash2, Shield, User } from 'lucide-react';
import { useAuth } from '../../shared/hooks/useAuth';
import { TEST_PASSWORD } from '../../shared/constants';
import { getModalityLabel } from '../../shared/utils/formatters';
import { setCurrentAccount } from '../../auth';
import type { Account, Class, ClassRecord, EmployeeModality, Modality, MonthlyCharge, Plan, Student, StudentModality } from '../../supabase/types';
import { isLocalMode } from '../../supabase/client';

type AccountsTab = 'accounts' | 'patients';

interface EmployeePatientSummary {
  id: string;
  employeeName: string;
  studentName: string;
  modality: Modality;
  planName: string;
  attendedClasses: number;
}

interface AccountFormData {
  name: string;
  login_name: string;
  modality: EmployeeModality | '';
  password: string;
}

interface SubmittedAccountFormData extends Omit<AccountFormData, 'modality'> {
  modality: EmployeeModality;
}

interface AccountRow {
  id: string;
  name: string;
  login_name?: string | null;
  email?: string | null;
  role: 'admin' | 'employee';
  modality: EmployeeModality | null;
  commission_pct: number;
  created_at: string;
  updated_at: string;
}

const COMMISSION_PCT = 50;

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

export function AdminAccounts() {
  const { account: currentAccount, refreshAccount } = useAuth();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<AccountsTab>('accounts');
  const [selectedMonth, setSelectedMonth] = useState(getCurrentMonth);
  const [showModal, setShowModal] = useState(false);
  const [editingAccount, setEditingAccount] = useState<AccountRow | null>(null);
  const [deletingAccount, setDeletingAccount] = useState<string | null>(null);
  const [formData, setFormData] = useState<AccountFormData>({ name: '', login_name: '', modality: '', password: '' });
  const [formError, setFormError] = useState('');
  const [ownCredentials, setOwnCredentials] = useState({
    name: currentAccount?.name ?? '',
    loginName: currentAccount?.login_name ?? '',
    password: '',
  });
  const [ownCredentialsMessage, setOwnCredentialsMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Buscar contas
  const { data: accounts, isLoading } = useQuery<AccountRow[]>({
    queryKey: ['accounts'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('accounts')
        .select('*')
        .order('role', { ascending: false })
        .order('name');
      if (error) throw error;
      return data as AccountRow[];
    },
  });

  const {
    data: employeePatients = [],
    isLoading: employeePatientsLoading,
    isError: employeePatientsError,
    error: employeePatientsErrorDetails,
  } = useQuery<EmployeePatientSummary[]>({
    queryKey: ['employee-patient-attendance', selectedMonth],
    enabled: activeTab === 'patients',
    queryFn: async () => {
      const { start, end } = getMonthPeriod(selectedMonth);
      const [
        accountsResult,
        classesResult,
        studentsResult,
        plansResult,
        enrollmentsResult,
        chargesResult,
      ] = await Promise.all([
        supabase.from('accounts').select('*').eq('role', 'employee'),
        supabase.from('classes').select('*').gte('date', start).lte('date', end).order('date'),
        supabase.from('students').select('*'),
        supabase.from('plans').select('*'),
        supabase.from('student_modalities').select('*'),
        supabase.from('monthly_charges')
          .select('student_id,modality,plan_id,plan_name')
          .eq('period_start', start),
      ]);

      if (accountsResult.error) throw accountsResult.error;
      if (classesResult.error) throw classesResult.error;
      if (studentsResult.error) throw studentsResult.error;
      if (plansResult.error) throw plansResult.error;
      if (enrollmentsResult.error) throw enrollmentsResult.error;
      if (chargesResult.error) throw chargesResult.error;

      const classes = classesResult.data as Class[];
      if (classes.length === 0) return [];

      const recordsResult = await supabase
        .from('class_records')
        .select('class_id,status,attendance')
        .in('class_id', classes.map((scheduledClass) => scheduledClass.id));
      if (recordsResult.error) throw recordsResult.error;

      const employeeNames = new Map(
        (accountsResult.data as Account[]).map((employee) => [employee.id, employee.name]),
      );
      const studentNames = new Map(
        (studentsResult.data as Student[]).map((student) => [student.id, student.name]),
      );
      const plansById = new Map(
        (plansResult.data as Plan[]).map((plan) => [plan.id, plan]),
      );
      const recordsByClassId = new Map(
        (recordsResult.data as Array<Pick<ClassRecord, 'class_id' | 'status' | 'attendance'>>)
          .map((record) => [record.class_id, record]),
      );
      const enrollments = enrollmentsResult.data as StudentModality[];
      const charges = chargesResult.data as Array<Pick<MonthlyCharge, 'student_id' | 'modality' | 'plan_id' | 'plan_name'>>;
      const summaries = new Map<string, EmployeePatientSummary>();

      for (const scheduledClass of classes) {
        const record = recordsByClassId.get(scheduledClass.id);
        const employeeName = employeeNames.get(scheduledClass.account_id);
        const studentName = studentNames.get(scheduledClass.student_id);
        if (
          !employeeName
          || !studentName
          || (record?.status !== 'attended' && record?.attendance !== 'present')
        ) continue;

        const charge = charges.find((item) => (
          item.student_id === scheduledClass.student_id
          && item.modality === scheduledClass.modality
        ));
        const enrollment = enrollments
          .filter((item) => (
            item.student_id === scheduledClass.student_id
            && item.modality === scheduledClass.modality
            && item.start_date <= scheduledClass.date
          ))
          .sort((left, right) => right.start_date.localeCompare(left.start_date))[0];
        const planId = scheduledClass.plan_id ?? charge?.plan_id ?? enrollment?.plan_id;
        const planName = plansById.get(planId ?? '')?.name ?? charge?.plan_name ?? 'Plano não identificado';
        const id = `${scheduledClass.account_id}|${scheduledClass.student_id}|${scheduledClass.modality}|${planId ?? planName}`;
        const existing = summaries.get(id);
        if (existing) {
          existing.attendedClasses += 1;
        } else {
          summaries.set(id, {
            id,
            employeeName,
            studentName,
            modality: scheduledClass.modality,
            planName,
            attendedClasses: 1,
          });
        }
      }

      return [...summaries.values()].sort((left, right) => (
        left.employeeName.localeCompare(right.employeeName)
        || left.studentName.localeCompare(right.studentName)
        || left.modality.localeCompare(right.modality)
      ));
    },
  });

  // Mutation: criar conta
  const createMutation = useMutation({
    mutationFn: async (data: SubmittedAccountFormData) => {
      if (!isLocalMode) {
        if (!data.login_name.trim() || data.password.length < 6) {
          throw new Error('Informe um nome de acesso e uma senha com pelo menos 6 caracteres.');
        }
        const { data: result, error } = await supabase.functions.invoke('admin-create-account', {
          body: {
            name: data.name.trim(),
            login_name: data.login_name.trim(),
            password: data.password,
            modality: data.modality,
            commission_pct: COMMISSION_PCT,
          },
        });
        if (error) throw error;
        if (!result?.account) throw new Error(result?.error ?? 'Não foi possível criar a conta.');
        return result.account;
      }

      const { data: result, error } = await supabase
        .from('accounts')
        .insert({
          name: data.name.trim(),
          role: 'employee',
          modality: data.modality,
          commission_pct: COMMISSION_PCT,
        })
        .select()
        .single();
      if (error) throw error;
      return result;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['accounts'] });
      queryClient.invalidateQueries({ queryKey: ['admin-schedule'] });
      queryClient.invalidateQueries({ queryKey: ['employee-patient-attendance'] });
      closeModal();
    },
    onError: (error: Error) => {
      setFormError(error.message);
    },
  });

  // Mutation: atualizar conta
  const updateMutation = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: Partial<Pick<SubmittedAccountFormData, 'name' | 'modality'>> }) => {
      const { data: result, error } = await supabase
        .from('accounts')
        .update({ ...data, updated_at: new Date().toISOString() })
        .eq('id', id)
        .select()
        .single();
      if (error) throw error;
      return result;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['accounts'] });
      queryClient.invalidateQueries({ queryKey: ['admin-schedule'] });
      queryClient.invalidateQueries({ queryKey: ['employee-patient-attendance'] });
      closeModal();
    },
    onError: (error: Error) => {
      setFormError(error.message);
    },
  });

  // Mutation: deletar conta
  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      if (!isLocalMode) {
        const { data, error } = await supabase.functions.invoke('admin-delete-account', {
          body: { account_id: id },
        });
        if (error) throw error;
        if (data?.error) throw new Error(data.error);
        return;
      }
      const { error } = await supabase.from('accounts').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['accounts'] });
      queryClient.invalidateQueries({ queryKey: ['admin-schedule'] });
      queryClient.invalidateQueries({ queryKey: ['employee-patient-attendance'] });
      setDeletingAccount(null);
    },
    onError: (error: Error) => {
      alert(`Erro ao excluir: ${error.message}`);
      setDeletingAccount(null);
    },
  });

  const updateOwnCredentialsMutation = useMutation({
    mutationFn: async () => {
      if (!currentAccount || currentAccount.role !== 'admin') {
        throw new Error('Somente a administradora pode alterar as próprias credenciais.');
      }
      if (!ownCredentials.name.trim() || !ownCredentials.loginName.trim()) {
        throw new Error('Informe seu nome e nome de acesso.');
      }
      if (ownCredentials.password && ownCredentials.password.length < 6) {
        throw new Error('A nova senha deve ter pelo menos 6 caracteres.');
      }

      const { data, error } = await supabase.functions.invoke('admin-update-own-account', {
        body: {
          name: ownCredentials.name.trim(),
          login_name: ownCredentials.loginName.trim(),
          password: ownCredentials.password || undefined,
        },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      if (!data?.account) throw new Error('O Supabase não retornou a conta atualizada.');
      return data.account as Account;
    },
    onSuccess: async (updatedAccount) => {
      if (currentAccount?.id === updatedAccount.id) {
        setCurrentAccount({ ...currentAccount, ...updatedAccount, isCurrentUser: true });
        await refreshAccount();
      }
      setOwnCredentials({
        name: updatedAccount.name,
        loginName: updatedAccount.login_name ?? '',
        password: '',
      });
      setOwnCredentialsMessage({
        type: 'success',
        text: 'Credenciais atualizadas. Use o novo nome de acesso na próxima entrada.',
      });
      await queryClient.invalidateQueries({ queryKey: ['accounts'] });
    },
    onError: (error: Error) => {
      setOwnCredentialsMessage({ type: 'error', text: error.message });
    },
  });

  const openCreateModal = () => {
    setEditingAccount(null);
    setFormData({ name: '', login_name: '', modality: '', password: '' });
    setFormError('');
    setShowModal(true);
  };

  const openEditModal = (acc: AccountRow) => {
    setEditingAccount(acc);
    setFormData({ name: acc.name, login_name: acc.login_name ?? acc.name, modality: acc.modality ?? '', password: '' });
    setFormError('');
    setShowModal(true);
  };

  const closeModal = () => {
    setShowModal(false);
    setEditingAccount(null);
    setFormData({ name: '', login_name: '', modality: '', password: '' });
    setFormError('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (!formData.name.trim()) {
      setFormError('Nome é obrigatório');
      return;
    }
    if (!formData.modality) {
      setFormError('Selecione se o professor trabalha com Pilates, Karatê ou Kickbox.');
      return;
    }
    if (!editingAccount && !isLocalMode) {
      if (!formData.login_name.trim()) {
        setFormError('Nome de acesso é obrigatório.');
        return;
      }
      if (formData.password.length < 6) {
        setFormError('A senha deve ter pelo menos 6 caracteres.');
        return;
      }
    }

    const submittedData: SubmittedAccountFormData = {
      ...formData,
      modality: formData.modality,
    };

    if (editingAccount) {
      updateMutation.mutate({
        id: editingAccount.id,
        data: { name: submittedData.name, modality: submittedData.modality },
      });
    } else {
      createMutation.mutate(submittedData);
    }
  };

  const confirmDelete = (id: string) => {
    if (id === currentAccount?.id) {
      alert('Não é possível excluir sua própria conta');
      return;
    }
    setDeletingAccount(id);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-surface-900">Contas de Professores</h1>
          <p className="text-surface-500 mt-1">Gerenciar acessos e comissões</p>
        </div>
        <Button onClick={openCreateModal}>
          <Plus className="h-5 w-5" />
          Nova Conta
        </Button>
      </div>

      {!isLocalMode && currentAccount?.role === 'admin' && (
        <Card>
          <CardHeader
            title="Minha conta"
            subtitle="Altere seu nome de acesso ou senha"
          />
          <form
            className="space-y-4 p-4 pt-0"
            onSubmit={(event) => {
              event.preventDefault();
              setOwnCredentialsMessage(null);
              updateOwnCredentialsMutation.mutate();
            }}
          >
            <Input
              label="Nome exibido"
              value={ownCredentials.name}
              onChange={(event) => setOwnCredentials({ ...ownCredentials, name: event.target.value })}
              required
            />
            <Input
              label="Nome de acesso"
              value={ownCredentials.loginName}
              onChange={(event) => setOwnCredentials({ ...ownCredentials, loginName: event.target.value })}
              autoComplete="username"
              maxLength={60}
              required
            />
            <Input
              label="Nova senha (opcional)"
              type="password"
              value={ownCredentials.password}
              onChange={(event) => setOwnCredentials({ ...ownCredentials, password: event.target.value })}
              autoComplete="new-password"
              minLength={6}
              placeholder="Deixe vazio para manter a senha atual"
            />
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p className={`text-sm ${ownCredentialsMessage?.type === 'error' ? 'text-red-700' : 'text-green-700'}`}>
                {ownCredentialsMessage?.text}
              </p>
              <Button type="submit" loading={updateOwnCredentialsMutation.isPending}>
                Salvar alterações
              </Button>
            </div>
          </form>
        </Card>
      )}

      <div className="flex gap-2 border-b border-surface-200" role="tablist" aria-label="Contas e pacientes">
        <Button
          type="button"
          role="tab"
          aria-selected={activeTab === 'accounts'}
          aria-controls="account-list-panel"
          variant={activeTab === 'accounts' ? 'primary' : 'ghost'}
          onClick={() => setActiveTab('accounts')}
        >
          Contas de funcionárias
        </Button>
        <Button
          type="button"
          role="tab"
          aria-selected={activeTab === 'patients'}
          aria-controls="employee-patients-panel"
          variant={activeTab === 'patients' ? 'primary' : 'ghost'}
          onClick={() => setActiveTab('patients')}
        >
          Pacientes e planos atendidos
        </Button>
      </div>

      {activeTab === 'accounts' ? (
      <div id="account-list-panel" role="tabpanel">
      <div className="p-4 bg-surface-50 border border-surface-200 rounded-xl flex items-start gap-3">
        <Shield className="h-5 w-5 text-primary-600 mt-0.5 flex-shrink-0" />
        <div className="text-sm text-surface-600">
          <p className="font-medium text-surface-800">{isLocalMode ? 'Modo offline' : 'Acessos protegidos pelo Supabase'}</p>
          <p className="mt-1">
            {isLocalMode
              ? `Todas as contas usam a senha de teste ${TEST_PASSWORD}.`
              : 'Cada funcionária entra com seu nome de acesso e senha.'}
          </p>
        </div>
      </div>

      {/* Tabela de contas */}
      <Card>
        {isLoading ? (
          Array.from({ length: 5 }).map((_, i) => <SkeletonCard key={i} />)
        ) : (
          <Table
            columns={[
              { key: 'name', header: 'Nome', render: (row) => (
                <div className="flex items-center gap-2">
                  <User className="h-4 w-4 text-surface-400" />
                  <span className="font-medium">{row.name}</span>
                  {row.role === 'admin' && <Badge variant="info">Admin</Badge>}
                </div>
              )},
              { key: 'role', header: 'Perfil', render: (row) => (
                <Badge variant={row.role === 'admin' ? 'info' : 'default'}>
                  {row.role === 'admin' ? 'Administrador' : 'Professor'}
                </Badge>
              )},
              { key: 'modality', header: 'Modalidade', render: (row) => (
                row.role !== 'employee' ? '—' : (
                  <Badge variant={row.modality === 'pilates' ? 'success' : 'warning'}>
                    {row.modality === 'karate' ? 'Karatê' : row.modality === 'kick' ? 'Kickbox' : row.modality === 'pilates' ? 'Pilates' : 'Não definida'}
                  </Badge>
                )
              )},
              { key: 'commission_pct', header: 'Comissão', render: (row) => (
                <span className="font-mono tabular-nums">{row.role === 'employee' ? `${COMMISSION_PCT}%` : '—'}</span>
              )},
              { key: 'created_at', header: 'Criado em', render: (row) => (
                new Date(row.created_at).toLocaleDateString('pt-BR')
              )},
              {
                key: 'actions',
                header: 'Ações',
                render: (row) => (
                  <div className="flex items-center gap-1">
                    {row.role !== 'admin' && (
                      <>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => openEditModal(row)}
                          aria-label={`Editar ${row.name}`}
                        >
                          <Edit className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => confirmDelete(row.id)}
                          aria-label={`Excluir ${row.name}`}
                        >
                          <Trash2 className="h-4 w-4 text-red-600" />
                        </Button>
                      </>
                    )}
                  </div>
                ),
              },
            ]}
            data={accounts ?? []}
            keyExtractor={(row) => row.id}
            emptyMessage="Nenhuma conta cadastrada"
          />
        )}
      </Card>

      {/* Modal Criar/Editar */}
      <Modal
        isOpen={showModal}
        onClose={closeModal}
        title={editingAccount ? 'Editar Conta' : 'Nova Conta de Professor'}
        size="sm"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">
              {formError}
            </div>
          )}
          <Input
            label="Nome do professor"
            value={formData.name}
            onChange={(e) => setFormData({ ...formData, name: e.target.value })}
            placeholder="Ex: Maria Silva"
            autoFocus
          />
          {!isLocalMode && !editingAccount && (
            <>
              <Input
                label="Nome para entrar"
                value={formData.login_name}
                onChange={(event) => setFormData({ ...formData, login_name: event.target.value })}
                placeholder="Ex: Maria Silva"
                maxLength={60}
                required
              />
              <Input
                label="Senha de acesso"
                type="password"
                value={formData.password}
                onChange={(event) => setFormData({ ...formData, password: event.target.value })}
                placeholder="Mínimo 6 caracteres"
                minLength={6}
                required
              />
            </>
          )}
          {!isLocalMode && editingAccount && (
            <p className="text-sm text-surface-600">
              Nome de acesso: <span className="font-medium">{editingAccount.login_name ?? editingAccount.name}</span>
            </p>
          )}
          <div>
            <label htmlFor="account-modality" className="mb-1 block text-sm font-medium text-surface-700">
              Modalidade do professor
            </label>
            <select
              id="account-modality"
              value={formData.modality}
              onChange={(e) => setFormData({ ...formData, modality: e.target.value as EmployeeModality | '' })}
              className="w-full rounded-lg border border-surface-300 bg-white px-3 py-2 text-surface-900 focus:outline-none focus:ring-2 focus:ring-primary-500"
              required
            >
              <option value="" disabled>Selecione a modalidade</option>
              <option value="pilates">Pilates</option>
              <option value="karate">Karatê</option>
              <option value="kick">Kickbox</option>
            </select>
          </div>
          <p className="rounded-lg bg-surface-50 p-3 text-sm text-surface-600">
            Comissão fixa: {COMMISSION_PCT}% do valor mensal da aluna atendida.
          </p>
          {isLocalMode && (
            <p className="text-xs text-surface-500">
              Senha padrão no modo offline: <code className="bg-surface-100 px-1 rounded">{TEST_PASSWORD}</code>
            </p>
          )}
          <div className="flex justify-end gap-3 pt-4">
            <Button variant="secondary" type="button" onClick={closeModal} disabled={createMutation.isPending || updateMutation.isPending}>
              Cancelar
            </Button>
            <Button type="submit" loading={createMutation.isPending || updateMutation.isPending}>
              {editingAccount ? 'Salvar' : 'Criar'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal Confirmar Exclusão */}
      <ConfirmDialog
        isOpen={!!deletingAccount}
        onClose={() => setDeletingAccount(null)}
        onConfirm={() => deletingAccount && deleteMutation.mutate(deletingAccount)}
        title="Excluir Conta"
        message="Tem certeza que deseja excluir esta conta? Esta ação não pode ser desfeita."
        confirmText="Excluir"
        variant="danger"
        loading={deleteMutation.isPending}
      />
      </div>
      ) : (
        <div id="employee-patients-panel" role="tabpanel">
        <Card className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-surface-900">Pacientes atendidas por funcionária</h2>
              <p className="mt-1 text-sm text-surface-500">
                Lista pacientes com pelo menos uma aula registrada como realizada no mês.
              </p>
            </div>
            <label className="block text-sm font-medium text-surface-700">
              Mês
              <input
                type="month"
                value={selectedMonth}
                onChange={(event) => {
                  if (event.target.value) setSelectedMonth(event.target.value);
                }}
                className="mt-1 block rounded-lg border border-surface-300 bg-white px-3 py-2 text-sm text-surface-900 focus:outline-none focus:ring-2 focus:ring-primary-500"
              />
            </label>
          </div>

          {employeePatientsLoading ? (
            <p className="py-8 text-center text-sm text-surface-500">Carregando pacientes atendidas...</p>
          ) : employeePatientsError ? (
            <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700" role="alert">
              Não foi possível carregar as pacientes atendidas: {(employeePatientsErrorDetails as Error).message}
            </p>
          ) : (
            <Table
              columns={[
                { key: 'employeeName', header: 'Funcionária' },
                { key: 'studentName', header: 'Paciente' },
                { key: 'modality', header: 'Modalidade', render: (row) => getModalityLabel(row.modality) },
                { key: 'planName', header: 'Plano' },
                { key: 'attendedClasses', header: 'Aulas atendidas', render: (row) => row.attendedClasses },
              ]}
              data={employeePatients}
              keyExtractor={(row) => row.id}
              emptyMessage="Nenhuma paciente com aula realizada neste mês."
            />
          )}
        </Card>
        </div>
      )}
    </div>
  );
}