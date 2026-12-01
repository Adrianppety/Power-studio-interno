import { KarateAttendance } from './KarateAttendance';

export function AdminKarate() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-surface-900">Chamada Karatê</h1>
        <p className="mt-1 text-surface-500">Presente/Ausente e relatório de frequência</p>
      </div>
      <KarateAttendance />
    </div>
  );
}