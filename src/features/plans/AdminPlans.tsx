import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CreditCard, Plus } from 'lucide-react';
import { supabase } from '../../supabase/client';
import type { Modality, Plan } from '../../supabase/types';
import { MODALIDADES } from '../../shared/constants';
import { Badge, Button, Card, CardHeader, Input, Modal, Table, Textarea } from '../../shared/components';
import { formatBRL } from '../../shared/utils/formatters';

interface PlanFormData {
  modality: Modality;
  name: string;
  frequency: string;
  price: string;
  description: string;
}

function createInitialFormData(modality?: Modality): PlanFormData {
  return {
    modality: modality ?? 'pilates',
    name: '',
    frequency: 'weekly_1',
    price: '',
    description: '',
  };
}

function parsePriceToCents(value: string): number | null {
  let normalized = value.trim().replace(/\s/g, '').replace(/^R\$/i, '');
  if (normalized.includes(',')) {
    normalized = normalized.replace(/\./g, '').replace(',', '.');
  }
  if (!/^\d+(?:\.\d{1,2})?$/.test(normalized)) return null;

  const cents = Math.round(Number(normalized) * 100);
  return Number.isSafeInteger(cents) && cents > 0 ? cents : null;
}

function getFrequencyLabel(frequency: string, modality: Modality): string {
  if (frequency === 'monthly_tue_thu') return 'Mensal (Ter/Qui)';
  if (modality === 'fisio' && frequency === 'weekly_1') return '1 sessão';

  const weeklyCount = /^weekly_(\d+)$/.exec(frequency)?.[1];
  return weeklyCount ? `${weeklyCount}x por semana` : frequency;
}

function getFrequencyOptions(modality: Modality) {
  const options = Array.from({ length: 7 }, (_, index) => ({
    value: `weekly_${index + 1}`,
    label: modality === 'fisio' && index === 0 ? '1 sessão' : `${index + 1}x por semana`,
  }));
  if (modality === 'karate') {
    options.push({ value: 'monthly_tue_thu', label: 'Mensal (Ter/Qui)' });
  }
  return options;
}

export function AdminPlans({ modality }: { modality?: Modality }) {
  const queryClient = useQueryClient();
  const [showModal, setShowModal] = useState(false);
  const [formData, setFormData] = useState<PlanFormData>(() => createInitialFormData(modality));
  const [formError, setFormError] = useState('');
  const modalityLabel = MODALIDADES.find((item) => item.id === modality)?.label ?? null;

  const { data: plans = [], isLoading, isError, error } = useQuery<Plan[], Error>({
    queryKey: ['admin-plans'],
    queryFn: async () => {
      const { data, error: plansError } = await supabase
        .from('plans')
        .select('*')
        .order('modality')
        .order('name');
      if (plansError) throw plansError;
      return data as Plan[];
    },
  });

  const createMutation = useMutation<Plan, Error, PlanFormData>({
    mutationFn: async (form) => {
      const name = form.name.trim();
      const priceCents = parsePriceToCents(form.price);
      if (!name) throw new Error('Informe o nome do plano.');
      if (priceCents === null) throw new Error('Informe um valor válido, maior que zero, com até duas casas decimais.');

      const { data: existingPlans, error: existingPlansError } = await supabase
        .from('plans')
        .select('name,modality');
      if (existingPlansError) throw existingPlansError;
      const duplicate = (existingPlans as Array<Pick<Plan, 'name' | 'modality'>>).some((plan) => (
        plan.modality === form.modality
        && plan.name.trim().toLocaleLowerCase('pt-BR') === name.toLocaleLowerCase('pt-BR')
      ));
      if (duplicate) throw new Error('Já existe um plano com esse nome nesta modalidade.');

      const { data, error: insertError } = await supabase
        .from('plans')
        .insert({
          modality: form.modality,
          name,
          frequency: form.frequency,
          price_cents: priceCents,
          description: form.description.trim() || null,
          is_active: true,
        })
        .select('*')
        .single();
      if (insertError) throw insertError;
      if (!data) throw new Error('O plano não retornou os dados salvos.');
      return data as Plan;
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-plans'] }),
        queryClient.invalidateQueries({ queryKey: ['active-plans'] }),
        queryClient.invalidateQueries({ queryKey: ['student-detail-plans'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-payments'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-schedule'] }),
        queryClient.invalidateQueries({ queryKey: ['employee-schedule'] }),
      ]);
      setShowModal(false);
      setFormData(createInitialFormData(modality));
      setFormError('');
    },
    onError: (mutationError) => setFormError(mutationError.message),
  });

  const visiblePlans = modality
    ? plans.filter((plan) => plan.modality === modality)
    : plans;

  const openModal = () => {
    setFormData(createInitialFormData(modality));
    setFormError('');
    setShowModal(true);
  };

  const closeModal = () => {
    if (createMutation.isPending) return;
    setShowModal(false);
    setFormError('');
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError('');
    createMutation.mutate(formData);
  };

  const columns = [
    ...(!modality ? [{
      key: 'modality',
      header: 'Modalidade',
      render: (plan: Plan) => MODALIDADES.find((item) => item.id === plan.modality)?.label ?? plan.modality,
    }] : []),
    {
      key: 'name',
      header: 'Plano',
      render: (plan: Plan) => (
        <div>
          <p className="font-medium text-surface-900">{plan.name}</p>
          {plan.description && <p className="mt-1 text-xs text-surface-500">{plan.description}</p>}
        </div>
      ),
    },
    {
      key: 'frequency',
      header: 'Frequência',
      render: (plan: Plan) => getFrequencyLabel(plan.frequency, plan.modality),
    },
    {
      key: 'price_cents',
      header: 'Valor',
      className: 'font-mono tabular-nums',
      render: (plan: Plan) => formatBRL(plan.price_cents),
    },
    {
      key: 'is_active',
      header: 'Situação',
      render: (plan: Plan) => (
        <Badge variant={plan.is_active ? 'success' : 'default'}>
          {plan.is_active ? 'Ativo' : 'Inativo'}
        </Badge>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-surface-900">
            {modalityLabel ? `Valores · ${modalityLabel}` : 'Planos e Preços'}
          </h1>
          <p className="mt-1 text-surface-500">
            {modalityLabel
              ? `Planos e valores cadastrados para ${modalityLabel}`
              : 'Consulte os valores cadastrados e adicione novos planos'}
          </p>
        </div>
        <Button onClick={openModal}>
          <Plus className="h-5 w-5" />
          Novo Plano
        </Button>
      </div>

      <Card>
        <CardHeader
          title={modalityLabel ? `Planos de ${modalityLabel}` : 'Planos cadastrados'}
          subtitle={`${visiblePlans.length} ${visiblePlans.length === 1 ? 'plano cadastrado' : 'planos cadastrados'}`}
        />
        {isLoading ? (
          <div className="py-12 text-center text-surface-500">Carregando planos...</div>
        ) : isError ? (
          <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700" role="alert">
            Não foi possível carregar os planos: {error.message}
          </div>
        ) : visiblePlans.length === 0 ? (
          <div className="py-12 text-center text-surface-500">
            <CreditCard className="mx-auto mb-4 h-12 w-12 text-surface-300" />
            <p>Nenhum plano cadastrado nesta modalidade.</p>
          </div>
        ) : (
          <Table
            columns={columns}
            data={visiblePlans}
            keyExtractor={(plan) => plan.id}
            emptyMessage="Nenhum plano cadastrado"
          />
        )}
      </Card>

      <Modal
        isOpen={showModal}
        onClose={closeModal}
        title={`Novo Plano${modalityLabel ? ` · ${modalityLabel}` : ''}`}
        size="lg"
        closeOnOverlayClick={!createMutation.isPending}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700" role="alert">
              {formError}
            </div>
          )}

          {!modality && (
            <div>
              <label htmlFor="plan-modality" className="mb-1 block text-sm font-medium text-surface-700">
                Modalidade
              </label>
              <select
                id="plan-modality"
                value={formData.modality}
                onChange={(event) => {
                  const nextModality = event.target.value as Modality;
                  setFormData({
                    ...formData,
                    modality: nextModality,
                    frequency: formData.frequency === 'monthly_tue_thu' && nextModality !== 'karate'
                      ? 'weekly_1'
                      : formData.frequency,
                  });
                }}
                className="w-full rounded-lg border border-surface-300 bg-white px-3 py-2 text-surface-900 focus:outline-none focus:ring-2 focus:ring-primary-500"
              >
                {MODALIDADES.map((item) => (
                  <option key={item.id} value={item.id}>{item.label}</option>
                ))}
              </select>
            </div>
          )}

          <Input
            label="Nome do plano"
            value={formData.name}
            onChange={(event) => setFormData({ ...formData, name: event.target.value })}
            placeholder="Ex.: 2x por semana"
            autoFocus
            required
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="plan-frequency" className="mb-1 block text-sm font-medium text-surface-700">
                Frequência
              </label>
              <select
                id="plan-frequency"
                value={formData.frequency}
                onChange={(event) => setFormData({ ...formData, frequency: event.target.value })}
                className="w-full rounded-lg border border-surface-300 bg-white px-3 py-2 text-surface-900 focus:outline-none focus:ring-2 focus:ring-primary-500"
              >
                {getFrequencyOptions(formData.modality).map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
            </div>
            <Input
              label="Valor"
              type="text"
              inputMode="decimal"
              value={formData.price}
              onChange={(event) => setFormData({ ...formData, price: event.target.value })}
              placeholder="Ex.: 160,00"
              helperText="Digite o valor em reais. Ex.: 160,00"
              required
            />
          </div>

          <Textarea
            label="Descrição (opcional)"
            value={formData.description}
            onChange={(event) => setFormData({ ...formData, description: event.target.value })}
            placeholder="Ex.: duas aulas por semana"
            rows={2}
          />

          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="secondary" onClick={closeModal} disabled={createMutation.isPending}>
              Cancelar
            </Button>
            <Button type="submit" loading={createMutation.isPending}>
              Salvar Plano
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
