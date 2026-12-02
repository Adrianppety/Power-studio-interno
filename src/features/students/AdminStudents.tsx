import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Users } from 'lucide-react';
import { supabase } from '../../supabase/client';
import type { Modality, Plan, Student } from '../../supabase/types';
import { MODALIDADES } from '../../shared/constants';
import { Badge, Button, Card, Input, Modal, Textarea } from '../../shared/components';
import { StudentDetailModal } from './StudentDetailModal';

interface StudentFormData {
  name: string;
  phone: string;
  birth_date: string;
  notes: string;
  modality: Modality;
  plan_id: string;
}

interface StudentRow extends Student {
  modalities: Modality[];
}

const initialFormData: StudentFormData = {
  name: '',
  phone: '',
  birth_date: '',
  notes: '',
  modality: 'pilates',
  plan_id: '',
};

function normalizeStudentName(name: string): string {
  return name.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR');
}

function normalizePhone(phone: string): string {
  return phone.replace(/\D/g, '');
}

export function AdminStudents({ modality }: { modality?: Modality }) {
  const queryClient = useQueryClient();
  const [showModal, setShowModal] = useState(false);
  const [selectedStudent, setSelectedStudent] = useState<StudentRow | null>(null);
  const [formData, setFormData] = useState<StudentFormData>(initialFormData);
  const [formError, setFormError] = useState('');
  const modalityLabel = MODALIDADES.find((item) => item.id === modality)?.label ?? null;
  const { data: plans = [], isError: plansError, error: plansQueryError } = useQuery<Plan[]>({
    queryKey: ['active-plans'],
    queryFn: async () => {
      const { data, error } = await supabase.from('plans').select('*').order('name');
      if (error) throw error;
      return (data as Plan[]).filter((plan) => plan.is_active);
    },
  });

  const { data: students = [], isLoading, isError, error } = useQuery<StudentRow[]>({
    queryKey: ['admin-students', modality],
    queryFn: async () => {
      const { data, error: studentsError } = await supabase
        .from('students')
        .select('*')
        .order('name');
      if (studentsError) throw studentsError;

      const allStudents = data as Student[];

      const { data: modalityRows, error: modalitiesError } = await supabase
        .from('student_modalities')
        .select('student_id,modality');
      if (modalitiesError) throw modalitiesError;

      const modalitiesByStudent = new Map<string, Modality[]>();
      for (const row of modalityRows as Array<{ student_id: string; modality: Modality }>) {
        const modalities = modalitiesByStudent.get(row.student_id) ?? [];
        modalities.push(row.modality);
        modalitiesByStudent.set(row.student_id, modalities);
      }

      const studentsWithModalities: StudentRow[] = allStudents.map((student) => ({
        ...student,
        modalities: modalitiesByStudent.get(student.id) ?? [],
      }));
      return modality
        ? studentsWithModalities.filter((student) => student.modalities?.includes(modality))
        : studentsWithModalities;
    },
  });

  const createMutation = useMutation({
    mutationFn: async (form: StudentFormData) => {
      const { data: existingStudents, error: existingStudentsError } = await supabase
        .from('students')
        .select('id,name,phone');
      if (existingStudentsError) throw existingStudentsError;
      const normalizedName = normalizeStudentName(form.name);
      const normalizedPhone = normalizePhone(form.phone);
      const duplicate = (existingStudents as Array<Pick<Student, 'id' | 'name' | 'phone'>>).find((student) => (
        normalizeStudentName(student.name) === normalizedName
        || (normalizedPhone.length > 0 && normalizePhone(student.phone ?? '') === normalizedPhone)
      ));
      if (duplicate) {
        throw new Error('Já existe uma aluna cadastrada com este nome ou telefone. Abra a ficha existente para atualizar as informações.');
      }

      const { data: student, error: studentError } = await supabase
        .from('students')
        .insert({
          name: form.name.trim(),
          phone: form.phone.trim() || null,
          birth_date: form.birth_date || null,
          notes: form.notes.trim() || null,
        })
        .select('*')
        .single();
      if (studentError) throw studentError;
      if (!student) throw new Error('O cadastro do aluno não retornou os dados salvos.');

      const targetModality = modality ?? form.modality;
      const { error: modalityError } = await supabase
        .from('student_modalities')
        .insert({
          student_id: student.id,
          modality: targetModality,
          plan_id: form.plan_id || null,
          start_date: new Date().toISOString().slice(0, 10),
          status: 'active',
          notes: null,
        });

      if (modalityError) {
        const { error: rollbackError } = await supabase
          .from('students')
          .delete()
          .eq('id', student.id);
        if (rollbackError) {
          throw new Error(
            `O aluno foi criado, mas não foi possível vinculá-lo à modalidade (${modalityError.message}) nem desfazer o cadastro (${rollbackError.message}).`,
          );
        }
        throw new Error(`Não foi possível vincular o aluno à modalidade. O cadastro foi desfeito. ${modalityError.message}`);
      }

      return student as Student;
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-students'] }),
        queryClient.invalidateQueries({ queryKey: ['employee-students'] }),
        queryClient.invalidateQueries({ queryKey: ['employee-student-modalities'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-schedule'] }),
        queryClient.invalidateQueries({ queryKey: ['modality-attendance'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard-stats'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-payments'] }),
      ]);
      setShowModal(false);
      setFormData(initialFormData);
      setFormError('');
    },
    onError: (mutationError: Error) => setFormError(mutationError.message),
  });

  const openModal = () => {
    setFormData({ ...initialFormData, modality: modality ?? 'pilates', plan_id: '' });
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
    if (!formData.name.trim()) {
      setFormError('Informe o nome do aluno.');
      return;
    }
    createMutation.mutate(formData);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-surface-900">
            {modalityLabel ? `Alunos · ${modalityLabel}` : 'Alunos'}
          </h1>
          <p className="mt-1 text-surface-500">
            {modalityLabel
              ? `Cadastro e acompanhamento dos alunos de ${modalityLabel}`
              : 'Cadastro, ficha por modalidade e evolução'}
          </p>
        </div>
        <Button onClick={openModal}>
          <Plus className="h-5 w-5" />
          Novo Aluno
        </Button>
      </div>

      <Card>
        {isLoading ? (
          <p className="p-8 text-center text-surface-500">Carregando alunos...</p>
        ) : isError ? (
          <p className="p-8 text-center text-sm text-red-700" role="alert">
            Não foi possível carregar os alunos: {(error as Error).message}
          </p>
        ) : students.length === 0 ? (
          <div className="py-12 text-center text-surface-500">
            <Users className="mx-auto mb-4 h-16 w-16 text-surface-300" />
            <p className="text-lg">Nenhum aluno cadastrado{modalityLabel ? ` em ${modalityLabel}` : ''}</p>
            <p className="mt-2">Use “Novo Aluno” para adicionar o primeiro cadastro.</p>
          </div>
        ) : (
          <ul className="divide-y divide-surface-100">
            {students.map((student) => (
              <li key={student.id} className="flex flex-col gap-2 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                <button
                  type="button"
                  className="min-w-0 flex-1 text-left"
                  onClick={() => setSelectedStudent(student)}
                  aria-label={`Abrir ficha de ${student.name}`}
                >
                  <p className="truncate font-medium text-primary-700 hover:underline">{student.name}</p>
                  <p className="mt-1 text-sm text-surface-500">
                    {student.phone || 'Sem telefone cadastrado'} · Clique para abrir a ficha
                  </p>
                  {student.modalities && student.modalities.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {student.modalities.map((studentModality) => (
                        <Badge key={studentModality} variant="info">
                          {MODALIDADES.find((item) => item.id === studentModality)?.label ?? studentModality}
                        </Badge>
                      ))}
                    </div>
                  )}
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Modal
        isOpen={showModal}
        onClose={closeModal}
        title={`Novo Aluno${modalityLabel ? ` · ${modalityLabel}` : ''}`}
        size="lg"
        closeOnOverlayClick={!createMutation.isPending}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700" role="alert">
              {formError}
            </div>
          )}

          <Input
            label="Nome completo"
            value={formData.name}
            onChange={(event) => setFormData({ ...formData, name: event.target.value })}
            placeholder="Ex.: Maria Silva"
            autoFocus
            required
          />

          {!modality && (
            <div>
              <label htmlFor="student-modality" className="mb-1 block text-sm font-medium text-surface-700">
                Modalidade
              </label>
              <select
                id="student-modality"
                value={formData.modality}
                onChange={(event) => setFormData({
                  ...formData,
                  modality: event.target.value as Modality,
                  plan_id: '',
                })}
                className="w-full rounded-lg border border-surface-300 bg-white px-3 py-2 text-surface-900 focus:outline-none focus:ring-2 focus:ring-primary-500"
              >
                {MODALIDADES.map((item) => (
                  <option key={item.id} value={item.id}>{item.label}</option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label htmlFor="student-plan" className="mb-1 block text-sm font-medium text-surface-700">
              Plano e frequência
            </label>
            {plansError ? (
              <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700" role="alert">
                Não foi possível carregar os planos: {(plansQueryError as Error).message}
              </p>
            ) : (
              <select
                id="student-plan"
                value={formData.plan_id}
                onChange={(event) => setFormData({ ...formData, plan_id: event.target.value })}
                disabled={!plans.some((plan) => plan.modality === (modality ?? formData.modality))}
                className="w-full rounded-lg border border-surface-300 bg-white px-3 py-2 text-surface-900 focus:outline-none focus:ring-2 focus:ring-primary-500"
              >
                <option value="">Plano não definido</option>
                {plans
                  .filter((plan) => plan.modality === (modality ?? formData.modality))
                  .map((plan) => (
                    <option key={plan.id} value={plan.id}>
                      {plan.name} · {plan.description ?? plan.frequency}
                    </option>
                  ))}
              </select>
            )}
          </div>

          <Input
            label="Telefone"
            type="tel"
            value={formData.phone}
            onChange={(event) => setFormData({ ...formData, phone: event.target.value })}
            placeholder="(00) 00000-0000"
          />

          <Input
            label="Data de nascimento"
            type="text"
            lang="pt-BR"
            value={formData.birth_date}
            onChange={(event) => setFormData({ ...formData, birth_date: event.target.value })}
          />

          <Textarea
            label="Observações"
            value={formData.notes}
            onChange={(event) => setFormData({ ...formData, notes: event.target.value })}
            placeholder="Informações importantes sobre o aluno"
            rows={3}
          />

          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="secondary" onClick={closeModal} disabled={createMutation.isPending}>
              Cancelar
            </Button>
            <Button type="submit" loading={createMutation.isPending}>
              Salvar aluno
            </Button>
          </div>
        </form>
      </Modal>

      {selectedStudent && (
        <StudentDetailModal
          student={selectedStudent}
          modality={modality}
          onClose={() => setSelectedStudent(null)}
        />
      )}
    </div>
  );
}
