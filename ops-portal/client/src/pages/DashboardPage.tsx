import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';

export function DashboardPage() {
  const { user, fetchCurrentUser, logout } = useAuth();
  const navigate = useNavigate();
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    const loadProfile = async () => {
      setIsRefreshing(true);
      try {
        const fetched = await fetchCurrentUser();
        if (active && !fetched) {
          navigate('/login', { replace: true });
        }
      } catch {
        if (active) {
          setError('Could not refresh your profile from /api/auth/me.');
        }
      } finally {
        if (active) {
          setIsRefreshing(false);
        }
      }
    };

    void loadProfile();

    return () => {
      active = false;
    };
  }, [fetchCurrentUser, navigate]);

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  if (!user) {
    return <div className="loading-screen">Loading profile...</div>;
  }

  return (
    <div className="dashboard-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <div className="topbar-brand">
            <span>Zalvantic Operations Portal</span>
            <span className={`role-badge role-${user.role}`}>{user.role}</span>
          </div>
          <div className="topbar-actions">
            <button
              className="btn btn-secondary"
              type="button"
              onClick={() => void fetchCurrentUser()}
              disabled={isRefreshing}
            >
              {isRefreshing ? 'Syncing...' : 'Refresh Profile'}
            </button>
            <button className="btn btn-secondary" type="button" onClick={handleLogout}>
              Log out
            </button>
          </div>
        </div>
      </header>

      <main className="dashboard-main">
        {error && (
          <div className="alert-error" role="alert">
            {error}
          </div>
        )}

        <section className="panel">
          <div className="panel-header">
            <div>
              <h1 className="panel-title">Authenticated Profile</h1>
            </div>
            <span className="status-pill">Session Active (/api/auth/me)</span>
          </div>

          <div className="profile-grid">
            <div className="profile-item">
              <div className="profile-label">Name</div>
              <div className="profile-value">{user.name}</div>
            </div>
            <div className="profile-item">
              <div className="profile-label">Email</div>
              <div className="profile-value">{user.email}</div>
            </div>
            <div className="profile-item">
              <div className="profile-label">Role</div>
              <div className="profile-value">
                <span className={`role-badge role-${user.role}`}>{user.role}</span>
              </div>
            </div>
            <div className="profile-item">
              <div className="profile-label">Account ID</div>
              <div className="profile-value">{user.id}</div>
            </div>
            {user.createdAt && (
              <div className="profile-item">
                <div className="profile-label">Member Since</div>
                <div className="profile-value">
                  {new Date(user.createdAt).toLocaleDateString()}
                </div>
              </div>
            )}
          </div>
        </section>

        <section className="panel">
          <h2 className="panel-title">Week 1 Milestone</h2>
          <p className="auth-subtitle" style={{ marginBottom: 0, marginTop: '0.5rem' }}>
            Repository skeleton, MongoDB user persistence, JWT access/refresh authentication, and
            protected routing are configured and ready for Week 2 RBAC and intern workflows.
          </p>
        </section>
      </main>
    </div>
  );
}
