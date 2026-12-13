import { Navigate, Route, Routes } from 'react-router-dom';
import { ProtectedRoute } from './components/ProtectedRoute';
import { CohortsPage } from './pages/CohortsPage';
import { DashboardPage } from './pages/DashboardPage';
import { InternsPage } from './pages/InternsPage';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { ReviewsPage } from './pages/ReviewsPage';
import { TasksPage } from './pages/TasksPage';
import { TimelinePage } from './pages/TimelinePage';

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/dashboard" replace />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route element={<ProtectedRoute />}>
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/tasks" element={<TasksPage />} />
      </Route>
      <Route element={<ProtectedRoute allowedRoles={['intern']} />}>
        <Route path="/timeline" element={<TimelinePage />} />
      </Route>
      <Route element={<ProtectedRoute allowedRoles={['admin', 'reviewer']} />}>
        <Route path="/interns" element={<InternsPage />} />
        <Route path="/cohorts" element={<CohortsPage />} />
        <Route path="/reviews" element={<ReviewsPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
}
