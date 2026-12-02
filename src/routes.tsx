import { createBrowserRouter, Navigate } from 'react-router-dom';
import { AdminLayout } from './features/layout/AdminLayout';
import { EmployeeLayout } from './features/layout/EmployeeLayout';
import { LoginPage } from './features/auth/LoginPage';
import { AdminDashboard } from './features/dashboard/AdminDashboard';
import { AdminAccounts } from './features/accounts/AdminAccounts';
import { AdminStudents } from './features/students/AdminStudents';
import { AdminPlans } from './features/plans/AdminPlans';
import { AdminSchedule } from './features/schedule/AdminSchedule';
import { AdminPayments } from './features/payments/AdminPayments';
import { AdminVacancies } from './features/vacancies/AdminVacancies';
import { EmployeeSchedule } from './features/schedule/EmployeeSchedule';
import { EmployeeStudents } from './features/students/EmployeeStudents';
import { EmployeePilates } from './features/pilates/EmployeePilates';
import { EmployeeKarate } from './features/karate/EmployeeKarate';
import { AdminKarate } from './features/karate/AdminKarate';
import { EmployeeOverview } from './features/dashboard/EmployeeOverview';

// Rotas protegidas - verificação de role será feita no layout
export const router = createBrowserRouter([
  {
    path: '/',
    element: <LoginPage />,
  },
  {
    element: <AdminLayout />,
    children: [
      { path: 'admin/dashboard', element: <AdminDashboard /> },
      { path: 'admin/accounts', element: <AdminAccounts /> },
      { path: 'admin/students', element: <AdminStudents /> },
      { path: 'admin/plans', element: <AdminPlans /> },
      { path: 'admin/schedule', element: <AdminSchedule /> },
      { path: 'admin/pilates', element: <AdminDashboard modality="pilates" /> },
      { path: 'admin/pilates/overview', element: <AdminDashboard modality="pilates" /> },
      { path: 'admin/karate', element: <AdminKarate /> },
      { path: 'admin/karate/overview', element: <AdminDashboard modality="karate" /> },
      { path: 'admin/kickbox', element: <AdminKarate modality="kick" /> },
      { path: 'admin/kickbox/overview', element: <AdminDashboard modality="kick" /> },
      { path: 'admin/payments', element: <AdminPayments /> },
      { path: 'admin/vacancies', element: <AdminVacancies /> },
      { path: 'admin/pilates/students', element: <AdminStudents modality="pilates" /> },
      { path: 'admin/pilates/schedule', element: <AdminSchedule modality="pilates" /> },
      { path: 'admin/pilates/finance', element: <AdminPayments modality="pilates" /> },
      { path: 'admin/pilates/prices', element: <AdminPlans modality="pilates" /> },
      { path: 'admin/karate/students', element: <AdminStudents modality="karate" /> },
      { path: 'admin/karate/schedule', element: <Navigate to="/admin/karate" replace /> },
      { path: 'admin/karate/finance', element: <AdminPayments modality="karate" /> },
      { path: 'admin/karate/prices', element: <AdminPlans modality="karate" /> },
      { path: 'admin/kickbox/attendance', element: <AdminKarate modality="kick" /> },
      { path: 'admin/kickbox/students', element: <AdminStudents modality="kick" /> },
      { path: 'admin/kickbox/finance', element: <AdminPayments modality="kick" /> },
      { path: 'admin/kickbox/prices', element: <AdminPlans modality="kick" /> },
    ],
  },
  {
    element: <EmployeeLayout />,
    children: [
      { path: 'employee/overview', element: <EmployeeOverview /> },
      { path: 'employee/schedule', element: <EmployeeSchedule /> },
      { path: 'employee/students', element: <EmployeeStudents /> },
      { path: 'employee/pilates', element: <EmployeePilates /> },
      { path: 'employee/kick', element: <EmployeeKarate modality="kick" /> },
      { path: 'employee/karate', element: <EmployeeKarate /> },
    ],
  },
]);

// Para uso com <RouterProvider> se preferir
// import { RouterProvider } from 'react-router-dom';
// export default function App() { return <RouterProvider router={router} />; }