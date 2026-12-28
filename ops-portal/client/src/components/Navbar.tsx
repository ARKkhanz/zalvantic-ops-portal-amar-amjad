import { ReactNode } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';

interface NavbarProps {
  extraActions?: ReactNode;
}

export function Navbar({ extraActions }: NavbarProps) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  if (!user) {
    return null;
  }

  const canViewInterns = user.role === 'admin' || user.role === 'reviewer';

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  return (
    <header className="topbar">
      <div className="topbar-inner">
        <div className="topbar-brand">
          <span>Zalvantic Operations Portal</span>
          <span className={`role-badge role-${user.role}`}>{user.role.toUpperCase()}</span>
        </div>

        <nav className="nav-links" aria-label="Main navigation">
          <NavLink
            to="/dashboard"
            className={({ isActive }) => `nav-link${isActive ? ' nav-link-active' : ''}`}
          >
            Dashboard
          </NavLink>
          <NavLink
            to="/tasks"
            className={({ isActive }) => `nav-link${isActive ? ' nav-link-active' : ''}`}
          >
            Tasks &amp; Submissions
          </NavLink>
          {user.role === 'intern' && (
            <NavLink
              to="/timeline"
              className={({ isActive }) => `nav-link${isActive ? ' nav-link-active' : ''}`}
            >
              My Timeline
            </NavLink>
          )}
          {canViewInterns && (
            <>
              <NavLink
                to="/reviews"
                className={({ isActive }) => `nav-link${isActive ? ' nav-link-active' : ''}`}
              >
                Review Queue
              </NavLink>
              <NavLink
                to="/interns"
                className={({ isActive }) => `nav-link${isActive ? ' nav-link-active' : ''}`}
              >
                Interns Directory
              </NavLink>
              <NavLink
                to="/cohorts"
                className={({ isActive }) => `nav-link${isActive ? ' nav-link-active' : ''}`}
              >
                Cohorts &amp; Domains
              </NavLink>
            </>
          )}
          <NavLink
            to="/certificate"
            className={({ isActive }) => `nav-link${isActive ? ' nav-link-active' : ''}`}
          >
            {user.role === 'intern' ? 'Certificate' : 'Certificates'}
          </NavLink>
        </nav>

        <div className="topbar-actions">
          {extraActions}
          <button className="btn btn-secondary" type="button" onClick={handleLogout}>
            Log out
          </button>
        </div>
      </div>
    </header>
  );
}
