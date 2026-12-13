import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { UserRole } from '../api/auth.api';
import { useAuth } from '../hooks/useAuth';

interface ProtectedRouteProps {
  allowedRoles?: UserRole[];
}

export function ProtectedRoute({ allowedRoles }: ProtectedRouteProps) {
  const { user, isAuthenticated, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return <div className="loading-screen">Verifying your session...</div>;
  }

  if (!isAuthenticated || !user) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return (
      <Navigate
        to="/dashboard"
        replace
        state={{
          accessDeniedNotice:
            'Access restricted: Interns Directory is available to Admin and Reviewer roles only.',
        }}
      />
    );
  }

  return <Outlet />;
}
