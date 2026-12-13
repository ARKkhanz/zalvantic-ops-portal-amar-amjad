import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ApiError } from '../api/auth.api';
import { getMyInternProfile, InternRecord } from '../api/interns.api';
import { Navbar } from '../components/Navbar';
import { useAuth } from '../hooks/useAuth';

interface DashboardLocationState {
  accessDeniedNotice?: string;
}

export function DashboardPage() {
  const { user, fetchCurrentUser } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const locationState = location.state as DashboardLocationState | null;

  const [notice, setNotice] = useState<string | null>(
    locationState?.accessDeniedNotice ?? null
  );
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [internProfile, setInternProfile] = useState<InternRecord | null>(null);
  const [internLoading, setInternLoading] = useState(false);
  const [internMissing, setInternMissing] = useState(false);

  useEffect(() => {
    if (locationState?.accessDeniedNotice) {
      setNotice(locationState.accessDeniedNotice);
    }
  }, [locationState]);

  useEffect(() => {
    let active = true;

    const loadData = async () => {
      setIsRefreshing(true);
      try {
        const fetchedUser = await fetchCurrentUser();
        if (!active) return;

        if (!fetchedUser) {
          navigate('/login', { replace: true });
          return;
        }

        if (fetchedUser.role === 'intern') {
          setInternLoading(true);
          setInternMissing(false);
          try {
            const { intern } = await getMyInternProfile();
            if (active) {
              setInternProfile(intern);
            }
          } catch (err) {
            if (!active) return;
            if (err instanceof ApiError && err.status === 404) {
              setInternProfile(null);
              setInternMissing(true);
            } else {
              setError('Could not load your intern profile from /api/interns/me.');
            }
          } finally {
            if (active) {
              setInternLoading(false);
            }
          }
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

    void loadData();

    return () => {
      active = false;
    };
  }, [fetchCurrentUser, navigate]);

  if (!user) {
    return <div className="loading-screen">Loading profile...</div>;
  }

  return (
    <div className="dashboard-shell">
      <Navbar
        extraActions={
          <button
            className="btn btn-secondary"
            type="button"
            onClick={() => void fetchCurrentUser()}
            disabled={isRefreshing}
          >
            {isRefreshing ? 'Syncing...' : 'Refresh Profile'}
          </button>
        }
      />

      <main className="dashboard-main">
        {notice && (
          <div className="alert-notice" role="status">
            <span>{notice}</span>
            <button
              className="btn btn-secondary btn-sm"
              type="button"
              onClick={() => setNotice(null)}
            >
              Dismiss
            </button>
          </div>
        )}

        {error && (
          <div className="alert-error" role="alert">
            {error}
          </div>
        )}

        <section className="panel">
          <div className="panel-header">
            <h1 className="panel-title">Authenticated Profile</h1>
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
                <span className={`role-badge role-${user.role}`}>{user.role.toUpperCase()}</span>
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

        {user.role === 'intern' ? (
          <section className="panel">
            <div className="panel-header">
              <h2 className="panel-title">My Intern Profile</h2>
              {internProfile && (
                <span className={`status-badge status-${internProfile.status}`}>
                  {internProfile.status}
                </span>
              )}
            </div>

            {internLoading ? (
              <p className="auth-subtitle" style={{ marginBottom: 0 }}>
                Loading your intern record...
              </p>
            ) : internProfile ? (
              <div className="profile-grid">
                <div className="profile-item">
                  <div className="profile-label">Domain</div>
                  <div className="profile-value">{internProfile.domain}</div>
                </div>
                <div className="profile-item">
                  <div className="profile-label">Cohort</div>
                  <div className="profile-value">{internProfile.cohort}</div>
                </div>
                <div className="profile-item">
                  <div className="profile-label">Status</div>
                  <div className="profile-value">
                    <span className={`status-badge status-${internProfile.status}`}>
                      {internProfile.status}
                    </span>
                  </div>
                </div>
                <div className="profile-item">
                  <div className="profile-label">Intern Record ID</div>
                  <div className="profile-value">{internProfile.id}</div>
                </div>
              </div>
            ) : internMissing ? (
              <p className="auth-subtitle" style={{ marginBottom: 0 }}>
                Your intern profile has not been assigned by an administrator yet.
              </p>
            ) : null}
          </section>
        ) : (
          <section className="panel">
            <div className="panel-header">
              <div>
                <h2 className="panel-title">Interns Directory</h2>
                <p className="auth-subtitle" style={{ marginBottom: 0, marginTop: '0.35rem' }}>
                  {user.role === 'admin'
                    ? 'You have full administrator access to view, search, create, edit, and remove intern records.'
                    : 'You have reviewer access to inspect and search the intern directory.'}
                </p>
              </div>
              <Link className="btn btn-primary-inline" to="/interns">
                Open Interns Directory
              </Link>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
