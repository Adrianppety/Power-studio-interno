import { AdminStudents } from './AdminStudents';
import { useAuth } from '../../shared/hooks/useAuth';

export function EmployeeStudents() {
  const { account } = useAuth();
  return <AdminStudents modality={account?.modality ?? 'pilates'} />;
}