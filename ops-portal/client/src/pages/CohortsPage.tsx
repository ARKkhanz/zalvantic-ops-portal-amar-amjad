import { FormEvent, useCallback, useEffect, useState } from 'react';
import { ApiError } from '../api/auth.api';
import {
  CohortRecord,
  CohortStatus,
  createCohort,
  deleteCohort,
  getCohorts,
  updateCohort,
} from '../api/cohorts.api';
import { Navbar } from '../components/Navbar';
import { useAuth } from '../hooks/useAuth';

const COHORT_STATUS_OPTIONS: CohortStatus[] = ['upcoming', 'active', 'completed'];

export function CohortsPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';

  const [cohorts, setCohorts] = useState<CohortRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [pageError, setPageError] = useState<string | null>(null);

  // Create Modal
  const [showCreate, setShowCreate] = useState(false);
  const [createName, setCreateName] = useState('');
  const [createStartDate, setCreateStartDate] = useState('');
  const [createDomains, setCreateDomains] = useState('MERN / MEAN Stack, AI / ML, UI/UX Design');
  const [createStatus, setCreateStatus] = useState<CohortStatus>('active');
  const [createError, setCreateError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);

  // Edit Modal
  const [editing, setEditing] = useState<CohortRecord | null>(null);
  const [editName, setEditName] = useState('');
  const [editStartDate, setEditStartDate] = useState('');
  const [editDomains, setEditDomains] = useState('');
  const [editStatus, setEditStatus] = useState<CohortStatus>('active');
  const [editError, setEditError] = useState<string | null>(null);
  const [isUpdating, setIsUpdating] = useState(false);

  // Delete Modal
  const [deleting, setDeleting] = useState<CohortRecord | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const loadCohorts = useCallback(async () => {
    setIsLoading(true);
    setPageError(null);
    try {
      const data = await getCohorts({ page: 1, limit: 50 });
      setCohorts(data.cohorts);
      setTotal(data.pagination.total);
    } catch (err) {
      setPageError(err instanceof ApiError ? err.message : 'Failed to load cohorts.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCohorts();
  }, [loadCohorts]);

  const parseDomainList = (raw: string): string[] =>
    Array.from(
      new Set(
        raw
          .split(',')
          .map((d) => d.trim())
          .filter((d) => d.length > 0)
      )
    );

  const handleCreateSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setCreateError(null);

    const domains = parseDomainList(createDomains);
    if (createName.trim().length < 2) {
      setCreateError('Cohort name must be at least 2 characters.');
      return;
    }
    if (!createStartDate) {
      setCreateError('Start date is required.');
      return;
    }
    if (domains.length === 0) {
      setCreateError('Provide at least one domain (comma-separated).');
      return;
    }

    setIsCreating(true);
    try {
      await createCohort({
        name: createName.trim(),
        startDate: createStartDate,
        domains,
        status: createStatus,
      });
      setShowCreate(false);
      await loadCohorts();
    } catch (err) {
      setCreateError(err instanceof ApiError ? err.message : 'Failed to create cohort.');
    } finally {
      setIsCreating(false);
    }
  };

  const handleOpenEdit = (cohort: CohortRecord) => {
    setEditing(cohort);
    setEditName(cohort.name);
    setEditStartDate(cohort.startDate.slice(0, 10));
    setEditDomains(cohort.domains.join(', '));
    setEditStatus(cohort.status);
    setEditError(null);
  };

  const handleEditSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!editing) return;
    setEditError(null);

    const domains = parseDomainList(editDomains);
    if (editName.trim().length < 2) {
      setEditError('Cohort name must be at least 2 characters.');
      return;
    }
    if (domains.length === 0) {
      setEditError('Cohort must have at least one domain.');
      return;
    }

    setIsUpdating(true);
    try {
      await updateCohort(editing.id, {
        name: editName.trim(),
        startDate: editStartDate,
        domains,
        status: editStatus,
      });
      setEditing(null);
      await loadCohorts();
    } catch (err) {
      setEditError(err instanceof ApiError ? err.message : 'Failed to update cohort.');
    } finally {
      setIsUpdating(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleting) return;
    setDeleteError(null);
    setIsDeleting(true);
    try {
      await deleteCohort(deleting.id);
      setDeleting(null);
      await loadCohorts();
    } catch (err) {
      setDeleteError(err instanceof ApiError ? err.message : 'Failed to delete cohort.');
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="dashboard-shell">
      <Navbar />

      <main className="dashboard-main">
        <section className="panel">
          <div className="panel-header">
            <div>
              <h1 className="panel-title">Cohorts &amp; Domains</h1>
              <p className="auth-subtitle" style={{ marginBottom: 0, marginTop: '0.25rem' }}>
                {total} {total === 1 ? 'cohort' : 'cohorts'} configured
              </p>
            </div>
            {isAdmin && (
              <button
                className="btn btn-primary-inline"
                type="button"
                onClick={() => {
                  setCreateName('');
                  setCreateStartDate(new Date().toISOString().slice(0, 10));
                  setCreateDomains('MERN / MEAN Stack, AI / ML, UI/UX Design');
                  setCreateStatus('active');
                  setCreateError(null);
                  setShowCreate(true);
                }}
              >
                + Create Cohort
              </button>
            )}
          </div>

          {pageError && (
            <div className="alert-error" role="alert">
              {pageError}
            </div>
          )}

          {isLoading ? (
            <div className="empty-state">Loading cohorts...</div>
          ) : cohorts.length === 0 ? (
            <div className="empty-state">No cohorts found. Create your first cohort to begin.</div>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Cohort Name</th>
                    <th>Start Date</th>
                    <th>Status</th>
                    <th>Domains</th>
                    {isAdmin && <th>Actions</th>}
                  </tr>
                </thead>
                <tbody>
                  {cohorts.map((cohort) => (
                    <tr key={cohort.id}>
                      <td>
                        <strong>{cohort.name}</strong>
                      </td>
                      <td>{new Date(cohort.startDate).toLocaleDateString()}</td>
                      <td>
                        <span className={`status-badge status-${cohort.status}`}>
                          {cohort.status}
                        </span>
                      </td>
                      <td>
                        <div className="chip-list">
                          {cohort.domains.map((domain) => (
                            <span key={domain} className="domain-chip">
                              {domain}
                            </span>
                          ))}
                        </div>
                      </td>
                      {isAdmin && (
                        <td>
                          <div className="row-actions">
                            <button
                              className="btn btn-secondary btn-sm"
                              type="button"
                              onClick={() => handleOpenEdit(cohort)}
                            >
                              Edit
                            </button>
                            <button
                              className="btn btn-danger btn-sm"
                              type="button"
                              onClick={() => {
                                setDeleteError(null);
                                setDeleting(cohort);
                              }}
                            >
                              Delete
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>

      {showCreate && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Create Cohort">
          <div className="modal-card">
            <h2 className="panel-title" style={{ marginBottom: '1rem' }}>
              Create Cohort
            </h2>
            {createError && (
              <div className="alert-error" role="alert">
                {createError}
              </div>
            )}
            <form onSubmit={handleCreateSubmit} noValidate>
              <div className="form-group">
                <label className="form-label" htmlFor="cohort-name">
                  Cohort Name
                </label>
                <input
                  id="cohort-name"
                  className="form-input"
                  type="text"
                  placeholder="Cohort 2026-Q4"
                  value={createName}
                  onChange={(e) => setCreateName(e.target.value)}
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="cohort-start">
                  Start Date
                </label>
                <input
                  id="cohort-start"
                  className="form-input"
                  type="date"
                  value={createStartDate}
                  onChange={(e) => setCreateStartDate(e.target.value)}
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="cohort-domains">
                  Domains (comma-separated)
                </label>
                <input
                  id="cohort-domains"
                  className="form-input"
                  type="text"
                  placeholder="MERN / MEAN Stack, AI / ML, DevOps"
                  value={createDomains}
                  onChange={(e) => setCreateDomains(e.target.value)}
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="cohort-status">
                  Status
                </label>
                <select
                  id="cohort-status"
                  className="form-input"
                  value={createStatus}
                  onChange={(e) => setCreateStatus(e.target.value as CohortStatus)}
                >
                  {COHORT_STATUS_OPTIONS.map((status) => (
                    <option key={status} value={status}>
                      {status.charAt(0).toUpperCase() + status.slice(1)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="modal-actions">
                <button
                  className="btn btn-secondary"
                  type="button"
                  onClick={() => setShowCreate(false)}
                  disabled={isCreating}
                >
                  Cancel
                </button>
                <button className="btn btn-primary-inline" type="submit" disabled={isCreating}>
                  {isCreating ? 'Creating...' : 'Create Cohort'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {editing && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Edit Cohort">
          <div className="modal-card">
            <h2 className="panel-title" style={{ marginBottom: '1rem' }}>
              Edit Cohort
            </h2>
            {editError && (
              <div className="alert-error" role="alert">
                {editError}
              </div>
            )}
            <form onSubmit={handleEditSubmit} noValidate>
              <div className="form-group">
                <label className="form-label" htmlFor="edit-cohort-name">
                  Cohort Name
                </label>
                <input
                  id="edit-cohort-name"
                  className="form-input"
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="edit-cohort-start">
                  Start Date
                </label>
                <input
                  id="edit-cohort-start"
                  className="form-input"
                  type="date"
                  value={editStartDate}
                  onChange={(e) => setEditStartDate(e.target.value)}
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="edit-cohort-domains">
                  Domains (comma-separated)
                </label>
                <input
                  id="edit-cohort-domains"
                  className="form-input"
                  type="text"
                  value={editDomains}
                  onChange={(e) => setEditDomains(e.target.value)}
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="edit-cohort-status">
                  Status
                </label>
                <select
                  id="edit-cohort-status"
                  className="form-input"
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as CohortStatus)}
                >
                  {COHORT_STATUS_OPTIONS.map((status) => (
                    <option key={status} value={status}>
                      {status.charAt(0).toUpperCase() + status.slice(1)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="modal-actions">
                <button
                  className="btn btn-secondary"
                  type="button"
                  onClick={() => setEditing(null)}
                  disabled={isUpdating}
                >
                  Cancel
                </button>
                <button className="btn btn-primary-inline" type="submit" disabled={isUpdating}>
                  {isUpdating ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {deleting && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm Delete Cohort"
        >
          <div className="modal-card">
            <h2 className="panel-title" style={{ marginBottom: '0.75rem' }}>
              Delete Cohort
            </h2>
            <p className="auth-subtitle" style={{ marginBottom: '1rem' }}>
              Are you sure you want to delete <strong>{deleting.name}</strong>? Cohorts with
              assigned interns cannot be deleted.
            </p>
            {deleteError && (
              <div className="alert-error" role="alert">
                {deleteError}
              </div>
            )}
            <div className="modal-actions">
              <button
                className="btn btn-secondary"
                type="button"
                onClick={() => setDeleting(null)}
                disabled={isDeleting}
              >
                Cancel
              </button>
              <button
                className="btn btn-danger"
                type="button"
                onClick={() => void handleDeleteConfirm()}
                disabled={isDeleting}
              >
                {isDeleting ? 'Deleting...' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
