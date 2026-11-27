import { useMemo } from 'react';
import type { Modality, Plan } from '../../supabase/types';
import { DIAS_SEMANA } from '../../shared/constants';
import { PILATES_SINGLE_CLASS_PRICE_CENTS } from '../../shared/constants';
import { formatBRL, formatDateBR } from '../../shared/utils/formatters';
import {
  generatePlanOccurrences,
  getPlanSessionCount,
  type PlanScheduleSlot,
} from './planSchedule';

export type BookingType = 'single' | 'plan';

export function BookingPlanFields({
  bookingType,
  onBookingTypeChange,
  plan,
  plans,
  selectedPlanId,
  onPlanSelect,
  modality,
  startDate,
  slots,
  onSlotsChange,
}: {
  bookingType: BookingType;
  onBookingTypeChange: (value: BookingType) => void;
  plan: Plan | null;
  plans: Plan[];
  selectedPlanId: string;
  onPlanSelect: (planId: string) => void;
  modality: Modality;
  startDate: string;
  slots: PlanScheduleSlot[];
  onSlotsChange: (slots: PlanScheduleSlot[]) => void;
}) {
  const canBookSingle = modality === 'pilates';
  const preview = useMemo(() => {
    if (bookingType !== 'plan' || !plan) return { occurrences: [], error: '' };
    try {
      return { occurrences: generatePlanOccurrences(plan, startDate, slots), error: '' };
    } catch (error) {
      return { occurrences: [], error: (error as Error).message };
    }
  }, [bookingType, plan, startDate, slots]);

  const isKarateMonthlyPlan = plan?.frequency === 'monthly_tue_thu';
  const isFisioPlan = plan?.modality === 'fisio';
  let requiredSlots = 0;
  if (plan) {
    try {
      requiredSlots = getPlanSessionCount(plan);
    } catch {
      requiredSlots = 0;
    }
  }

  return (
    <div className="space-y-3">
      <fieldset>
        <legend className="mb-2 text-sm font-semibold text-surface-800">
          3. Como deseja agendar?
        </legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {canBookSingle && (
            <button
              type="button"
              aria-pressed={bookingType === 'single'}
              onClick={() => onBookingTypeChange('single')}
              className={`rounded-lg border p-3 text-left transition-colors ${
                bookingType === 'single'
                  ? 'border-primary-500 bg-primary-50 ring-1 ring-primary-500'
                  : 'border-surface-200 bg-white hover:bg-surface-50'
              }`}
            >
              <span className="block text-sm font-semibold text-surface-900">Aula avulsa · {formatBRL(PILATES_SINGLE_CLASS_PRICE_CENTS)}</span>
              <span className="mt-1 block text-xs text-surface-600">
                Criar somente uma aula na data escolhida.
              </span>
            </button>
          )}
          <button
            type="button"
            aria-pressed={bookingType === 'plan'}
            disabled={plans.length === 0}
            onClick={() => onBookingTypeChange('plan')}
            className={`rounded-lg border p-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
              bookingType === 'plan'
                ? 'border-primary-500 bg-primary-50 ring-1 ring-primary-500'
                : 'border-surface-200 bg-white hover:bg-surface-50'
            }`}
          >
            <span className="block text-sm font-semibold text-surface-900">Plano da aluna</span>
            <span className="mt-1 block text-xs text-surface-600">
              {plans.length > 0 ? 'Criar as aulas previstas neste plano.' : 'Não há planos ativos para esta modalidade.'}
            </span>
          </button>
        </div>
      </fieldset>

      {bookingType === 'plan' && (
        <label className="block text-sm font-medium text-surface-700">
          Plano cadastrado
          <select
            value={selectedPlanId}
            onChange={(event) => onPlanSelect(event.target.value)}
            required
            className="mt-1 w-full rounded-lg border border-surface-300 bg-white px-3 py-2 text-surface-900 focus:outline-none focus:ring-2 focus:ring-primary-500"
          >
            <option value="">Selecione um plano</option>
            {plans.map((availablePlan) => (
              <option key={availablePlan.id} value={availablePlan.id}>
                {availablePlan.name} · {formatBRL(availablePlan.price_cents)} · {availablePlan.description ?? availablePlan.frequency}
              </option>
            ))}
          </select>
        </label>
      )}

      {bookingType === 'plan' && !plan && (
        <p className="text-sm text-amber-700">Selecione um plano cadastrado para continuar.</p>
      )}

      {bookingType === 'plan' && plan && (
        <div className="space-y-3 rounded-lg border border-surface-200 bg-surface-50 p-3">
          <div>
            <p className="text-sm font-semibold text-surface-800">
              {plan.name} · {formatBRL(plan.price_cents)}
            </p>
            <p className="text-xs text-surface-600">
              {isFisioPlan
                ? 'O plano de Fisio corresponde a uma sessão; será criada somente na data escolhida.'
                : 'As aulas serão repetidas nos dias e horários abaixo, a partir da data inicial até o último dia deste mês.'}
            </p>
            {!isFisioPlan && (
              <p className="mt-1 text-xs text-surface-600">
                Se este plano já tiver aulas futuras neste mês, elas serão ajustadas aos novos dias. Aulas passadas ou com registros serão preservadas.
              </p>
            )}
          </div>

          {!isFisioPlan && (
            <div className="space-y-2">
              <p className="text-xs font-medium text-surface-700">
                Defina o dia e o horário de cada aula da semana:
              </p>
              {slots.slice(0, requiredSlots).map((slot, index) => (
                <div key={index} className="grid gap-2 rounded-lg border border-surface-200 bg-white p-2 sm:grid-cols-[1fr_1fr_1fr]">
                  <label className="block text-xs font-medium text-surface-600">
                    Aula {index + 1} da semana
                    {isKarateMonthlyPlan ? (
                      <span className="mt-1 block rounded-lg border border-surface-300 bg-surface-50 px-3 py-2 text-sm text-surface-900">
                        {index === 0 ? 'Terça-feira' : 'Quinta-feira'}
                      </span>
                    ) : (
                      <select
                        value={slot.weekday}
                        onChange={(event) => onSlotsChange(slots.map((item, itemIndex) => (
                          itemIndex === index ? { ...item, weekday: Number(event.target.value) } : item
                        )))}
                        className="mt-1 w-full rounded-lg border border-surface-300 bg-white px-3 py-2 text-sm text-surface-900 focus:outline-none focus:ring-2 focus:ring-primary-500"
                      >
                        {DIAS_SEMANA.filter((day) => day.id >= 1 && day.id <= 5).map((day) => (
                          <option key={day.id} value={day.id}>{day.label}</option>
                        ))}
                      </select>
                    )}
                  </label>
                  <label className="block text-xs font-medium text-surface-600">
                    Horário de início
                    <input
                      type="time"
                      value={slot.start_time}
                      onChange={(event) => onSlotsChange(slots.map((item, itemIndex) => (
                        itemIndex === index ? { ...item, start_time: event.target.value } : item
                      )))}
                      className="mt-1 w-full rounded-lg border border-surface-300 bg-white px-3 py-2 text-sm text-surface-900 focus:outline-none focus:ring-2 focus:ring-primary-500"
                      required
                    />
                  </label>
                  <label className="block text-xs font-medium text-surface-600">
                    Horário de término
                    <input
                      type="time"
                      value={slot.end_time}
                      onChange={(event) => onSlotsChange(slots.map((item, itemIndex) => (
                        itemIndex === index ? { ...item, end_time: event.target.value } : item
                      )))}
                      className="mt-1 w-full rounded-lg border border-surface-300 bg-white px-3 py-2 text-sm text-surface-900 focus:outline-none focus:ring-2 focus:ring-primary-500"
                      required
                    />
                  </label>
                </div>
              ))}
            </div>
          )}

          {isFisioPlan && slots[0] && (
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="block text-xs font-medium text-surface-600">
                Horário de início
                <input
                  type="time"
                  value={slots[0].start_time}
                  onChange={(event) => onSlotsChange([{ ...slots[0], start_time: event.target.value }])}
                  className="mt-1 w-full rounded-lg border border-surface-300 bg-white px-3 py-2 text-sm text-surface-900 focus:outline-none focus:ring-2 focus:ring-primary-500"
                  required
                />
              </label>
              <label className="block text-xs font-medium text-surface-600">
                Horário de término
                <input
                  type="time"
                  value={slots[0].end_time}
                  onChange={(event) => onSlotsChange([{ ...slots[0], end_time: event.target.value }])}
                  className="mt-1 w-full rounded-lg border border-surface-300 bg-white px-3 py-2 text-sm text-surface-900 focus:outline-none focus:ring-2 focus:ring-primary-500"
                  required
                />
              </label>
            </div>
          )}

          {preview.error ? (
            <p className="text-sm text-red-700" role="alert">{preview.error}</p>
          ) : (
            <details className="rounded-lg border border-primary-200 bg-primary-50 p-3 text-sm text-primary-900">
              <summary className="cursor-pointer font-medium">
                Serão criadas {preview.occurrences.length} aula(s). Ver datas e horários
              </summary>
              <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto text-xs">
                {preview.occurrences.map((occurrence, index) => (
                  <li key={`${occurrence.date}-${occurrence.start_time}-${index}`}>
                    {formatDateBR(occurrence.date)} · {occurrence.start_time}–{occurrence.end_time}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
    </div>
  );
}
