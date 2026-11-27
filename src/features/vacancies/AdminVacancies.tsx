import { Card, CardHeader, Button } from '../../shared/components';
import { Plus, BarChart3 } from 'lucide-react';

export function AdminVacancies() {
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-surface-900">Relatório de Vagas</h1>
          <p className="text-surface-500 mt-1">Por dia e hora, vagas livres, destaque quando lotado</p>
        </div>
        <Button>
          <Plus className="h-5 w-5" />
          Atualizar
        </Button>
      </div>

      <Card>
        <CardHeader title="Em desenvolvimento" subtitle="Esta funcionalidade será implementada na próxima etapa" />
        <div className="text-center py-12 text-surface-500">
          <BarChart3 className="h-16 w-16 mx-auto mb-4 text-surface-300" />
          <p className="text-lg">Página de relatório de vagas em construção</p>
          <p className="mt-2">Incluirá: grade por dia/hora, vagas disponíveis, indicador de lotação</p>
        </div>
      </Card>
    </div>
  );
}