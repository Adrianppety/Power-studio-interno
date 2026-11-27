import { Card, CardHeader, Button } from '../../shared/components';
import { Plus, ClipboardList } from 'lucide-react';

export function AdminKarate() {
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-surface-900">Chamada Karatê</h1>
          <p className="text-surface-500 mt-1">Presente/Ausente + relatório de frequência</p>
        </div>
        <Button>
          <Plus className="h-5 w-5" />
          Nova Chamada
        </Button>
      </div>

      <Card>
        <CardHeader title="Em desenvolvimento" subtitle="Esta funcionalidade será implementada na próxima etapa" />
        <div className="text-center py-12 text-surface-500">
          <ClipboardList className="h-16 w-16 mx-auto mb-4 text-surface-300" />
          <p className="text-lg">Página de chamada Karatê em construção</p>
          <p className="mt-2">Incluirá: lista de chamada, relatório de frequência, presentes/ausentes</p>
        </div>
      </Card>
    </div>
  );
}