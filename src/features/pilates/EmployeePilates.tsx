import { Card, CardHeader, Button } from '../../shared/components';
import { ClipboardList } from 'lucide-react';

export function EmployeePilates({ modality = 'pilates' }: { modality?: 'pilates' | 'kick' }) {
  const isKickbox = modality === 'kick';
  const title = isKickbox ? 'Controle Kickbox' : 'Controle Pilates';

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-surface-900">{title}</h1>
          <p className="text-surface-500 mt-1">Marcar status e pagamento das suas aulas</p>
        </div>
        <Button variant="secondary">
          Filtrar
        </Button>
      </div>

      <Card>
        <CardHeader title="Em desenvolvimento" subtitle="Esta funcionalidade será implementada na próxima etapa" />
        <div className="text-center py-12 text-surface-500">
          <ClipboardList className="h-16 w-16 mx-auto mb-4 text-surface-300" />
          <p className="text-lg">Página de controle {isKickbox ? 'Kickbox' : 'Pilates'} do professor em construção</p>
          <p className="mt-2">Incluirá: marcar vai/não foi/faltou, pago/pendente por aula</p>
        </div>
      </Card>
    </div>
  );
}