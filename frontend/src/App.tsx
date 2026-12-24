import { lazy, Suspense, type ReactNode } from 'react';
import { Box, CircularProgress } from '@mui/material';
import { Navigate, Outlet, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { MedoraMark } from './components/brand/MedoraBrand';
import { useAuth } from './contexts/AuthContext';
import { AppLayout } from './layouts/AppLayout';
import { AuthLayout } from './layouts/AuthLayout';

// Route-level code splitting keeps the initial login bundle small.
const LoginPage = lazy(() => import('./pages/auth/LoginPage'));
const RegisterPage = lazy(() => import('./pages/auth/RegisterPage'));
const ForgotPasswordPage = lazy(() => import('./pages/auth/ForgotPasswordPage'));
const ResetPasswordPage = lazy(() => import('./pages/auth/ResetPasswordPage'));
const ConfirmEmailChangePage = lazy(() => import('./pages/auth/ConfirmEmailChangePage'));
const DashboardPage = lazy(() => import('./pages/DashboardPage'));
const DoctorDashboardPage = lazy(() => import('./pages/DoctorDashboardPage'));
const AnalyticsPage = lazy(() => import('./pages/AnalyticsPage'));
const AppointmentsPage = lazy(() => import('./pages/appointments/AppointmentsPage'));
const DoctorsPage = lazy(() => import('./pages/doctors/DoctorsPage'));
const DoctorProfilePage = lazy(() => import('./pages/doctors/DoctorProfilePage'));
const PatientsPage = lazy(() => import('./pages/patients/PatientsPage'));
const PatientProfilePage = lazy(() => import('./pages/patients/PatientProfilePage'));
const CabinsPage = lazy(() => import('./pages/cabins/CabinsPage'));
const AdmissionsPage = lazy(() => import('./pages/admissions/AdmissionsPage'));
const OperationsPage = lazy(() => import('./pages/operations/OperationsPage'));
const BillingPage = lazy(() => import('./pages/billing/BillingPage'));
const InvoicePrintPage = lazy(() => import('./pages/billing/InvoicePrintPage'));
const DepartmentsPage = lazy(() => import('./pages/departments/DepartmentsPage'));
const UsersPage = lazy(() => import('./pages/admin/UsersPage'));
const AuditLogsPage = lazy(() => import('./pages/admin/AuditLogsPage'));
const ProfilePage = lazy(() => import('./pages/profile/ProfilePage'));
const NotFoundPage = lazy(() => import('./pages/NotFoundPage'));

function FullPageLoader() {
  return (
    <Box sx={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 1.75, backgroundColor: 'background.default' }}>
      <MedoraMark size={44} />
      <CircularProgress size={22} thickness={4.5} sx={{ color: 'primary.main' }} />
      <Box component="span" sx={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>
        Loading Medora HMS
      </Box>
    </Box>
  );
}

/** Only unauthenticated visitors may view login/registration. */
function GuestOnly() {
  const { status, isAuthenticated } = useAuth();
  if (status === 'loading') return <FullPageLoader />;
  if (isAuthenticated) return <Navigate to="/" replace />;
  return <Outlet />;
}

/** Requires a valid, active session; otherwise sends the visitor to sign in. */
function RequireAuth() {
  const { status, isAuthenticated } = useAuth();
  const location = useLocation();
  if (status === 'loading') return <FullPageLoader />;
  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: `${location.pathname}${location.search}` }} />;
  }
  return <Outlet />;
}

/** Non-doctor pages (analytics, billing, departments, cabins) are hidden from Doctor accounts. */
function RequireNonDoctor() {
  const { isDoctor, status } = useAuth();
  if (status === 'loading') return <FullPageLoader />;
  if (isDoctor) return <Navigate to="/" replace />;
  return <Outlet />;
}

function NonDoctorOnly({ children }: { children: ReactNode }) {
  const { isDoctor, status } = useAuth();
  if (status === 'loading') return <FullPageLoader />;
  if (isDoctor) return <Navigate to="/" replace />;
  return <>{children}</>;
}

/** Doctors may only open their own professional profile; administrators and staff keep full access. */
function DoctorProfileRoute() {
  const { id } = useParams();
  const { user, isDoctor, status } = useAuth();
  if (status === 'loading') return <FullPageLoader />;
  if (isDoctor && Number(id) !== user?.doctorId) return <Navigate to="/" replace />;
  return <DoctorProfilePage />;
}

function DashboardRouter() {
  const { isDoctor } = useAuth();
  return isDoctor ? <DoctorDashboardPage /> : <DashboardPage />;
}

/** Server-side RBAC is authoritative; this guard hides admin pages from staff. */
function RequireAdmin() {
  const { isAdmin, status } = useAuth();
  if (status === 'loading') return <FullPageLoader />;
  if (!isAdmin) return <Navigate to="/" replace />;
  return <Outlet />;
}

export default function App() {
  return (
    <Suspense fallback={<FullPageLoader />}>
      <Routes>
        <Route element={<GuestOnly />}>
          <Route element={<AuthLayout />}>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />
          </Route>
        </Route>

        <Route element={<AuthLayout />}>
          <Route path="/confirm-email-change" element={<ConfirmEmailChangePage />} />
        </Route>

        <Route element={<RequireAuth />}>
          {/* Printable invoice uses a clean full-page layout without the app chrome. */}
          <Route path="/billing/:id/print" element={<NonDoctorOnly><InvoicePrintPage /></NonDoctorOnly>} />
          <Route element={<AppLayout />}>
            <Route index element={<DashboardRouter />} />
            <Route path="appointments" element={<AppointmentsPage />} />
            <Route path="doctors/:id" element={<DoctorProfileRoute />} />
            <Route path="patients" element={<PatientsPage />} />
            <Route path="patients/:id" element={<PatientProfilePage />} />
            <Route path="admissions" element={<AdmissionsPage />} />
            <Route path="operations" element={<OperationsPage />} />
            <Route path="profile" element={<ProfilePage />} />
            <Route element={<RequireNonDoctor />}>
              <Route path="analytics" element={<AnalyticsPage />} />
              <Route path="doctors" element={<DoctorsPage />} />
              <Route path="cabins" element={<CabinsPage />} />
              <Route path="billing" element={<BillingPage />} />
              <Route path="departments" element={<DepartmentsPage />} />
            </Route>
            <Route element={<RequireAdmin />}>
              <Route path="admin/users" element={<UsersPage />} />
              <Route path="admin/audit-log" element={<AuditLogsPage />} />
            </Route>
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Route>
      </Routes>
    </Suspense>
  );
}
