import { useAuth } from '../../shared/hooks/useAuth';
import { KarateAttendance } from './KarateAttendance';

export function EmployeeKarate() {
  const { account } = useAuth();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-surface-900">Chamada Karatê</h1>
        <p className="mt-1 text-surface-500">Marque presente ou ausente nas aulas do dia</p>
      </div>
      <KarateAttendance accountId={account?.id} />
    </div>
  );
}