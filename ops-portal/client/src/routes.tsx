import { Navigate, Route, Routes } from 'react-router-dom';
import { ProtectedRoute } from './components/ProtectedRoute';
import { AuditLogsPage } from './pages/AuditLogsPage';
import { CertificatePage } from './pages/CertificatePage';
import { CohortsPage } from './pages/CohortsPage';
import { DashboardPage } from './pages/DashboardPage';
import { InternsPage } from './pages/InternsPage';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { ReviewsPage } from './pages/ReviewsPage';
import { TasksPage } from './pages/TasksPage';
import { TimelinePage } from './pages/TimelinePage';
import { VerifyCertificatePage } from './pages/VerifyCertificatePage';

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/dashboard" replace />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/verify" element={<VerifyCertificatePage />} />
      <Route path="/verify/:code" element={<VerifyCertificatePage />} />
      <Route element={<ProtectedRoute />}>
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/tasks" element={<TasksPage />} />
        <Route path="/certificate" element={<CertificatePage />} />
      </Route>
      <Route element={<ProtectedRoute allowedRoles={['intern']} />}>
        <Route path="/timeline" element={<TimelinePage />} />
      </Route>
      <Route element={<ProtectedRoute allowedRoles={['admin', 'reviewer']} />}>
        <Route path="/interns" element={<InternsPage />} />
        <Route path="/cohorts" element={<CohortsPage />} />
        <Route path="/reviews" element={<ReviewsPage />} />
      </Route>
      <Route element={<ProtectedRoute allowedRoles={['admin']} />}>
        <Route path="/audit-logs" element={<AuditLogsPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
}
