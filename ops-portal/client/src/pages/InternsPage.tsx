import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { ApiError } from '../api/auth.api';
import { CohortRecord, getCohorts } from '../api/cohorts.api';
import {
  createIntern,
  deleteIntern,
  getInterns,
  InternRecord,
  InternStatus,
  updateIntern,
} from '../api/interns.api';
import { CsvImportModal } from '../components/CsvImportModal';
import { Navbar } from '../components/Navbar';
import { useAuth } from '../hooks/useAuth';

const STATUS_OPTIONS: InternStatus[] = ['active', 'inactive', 'completed', 'dropped'];

export function InternsPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';

  const [interns, setInterns] = useState<InternRecord[]>([]);
  const [cohorts, setCohorts] = useState<CohortRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [totalPages, setTotalPages] = useState(1);

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [cohortFilter, setCohortFilter] = useState('');
  const [domainFilter, setDomainFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<InternStatus | ''>('');
  const [isLoading, setIsLoading] = useState(true);
  const [pageError, setPageError] = useState<string | null>(null);

  // CSV Import Modal
  const [showImportModal, setShowImportModal] = useState(false);

  // Create Modal State
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createName, setCreateName] = useState('');
  const [createEmail, setCreateEmail] = useState('');
  const [createPassword, setCreatePassword] = useState('');
  const [createCohortId, setCreateCohortId] = useState('');
  const [createDomain, setCreateDomain] = useState('');
  const [createStatus, setCreateStatus] = useState<InternStatus>('active');
  const [createError, setCreateError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);

  // Edit Modal State
  const [editingIntern, setEditingIntern] = useState<InternRecord | null>(null);
  const [editName, setEditName] = useState('');
  const [editCohortId, setEditCohortId] = useState('');
  const [editDomain, setEditDomain] = useState('');
  const [editStatus, setEditStatus] = useState<InternStatus>('active');
  const [editError, setEditError] = useState<string | null>(null);
  const [isUpdating, setIsUpdating] = useState(false);

  // Delete Confirmation State
  const [deletingIntern, setDeletingIntern] = useState<InternRecord | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput);
      setPage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    const loadCohorts = async () => {
      try {
        const data = await getCohorts({ page: 1, limit: 100 });
        setCohorts(data.cohorts);
      } catch {
        // Non-blocking: filters still work with text/loaded records
      }
    };
    void loadCohorts();
  }, []);

  const allDomains = useMemo(() => {
    const set = new Set<string>();
    for (const c of cohorts) {
      for (const d of c.domains) {
        set.add(d);
      }
    }
    return Array.from(set).sort();
  }, [cohorts]);

  const createCohortDomains = useMemo(() => {
    const selected = cohorts.find((c) => c.id === createCohortId);
    return selected ? selected.domains : allDomains;
  }, [cohorts, createCohortId, allDomains]);

  const editCohortDomains = useMemo(() => {
    const selected = cohorts.find((c) => c.id === editCohortId);
    return selected ? selected.domains : allDomains;
  }, [cohorts, editCohortId, allDomains]);

  const loadInterns = useCallback(async () => {
    setIsLoading(true);
    setPageError(null);
    try {
      const data = await getInterns({
        search: debouncedSearch,
        status: statusFilter,
        cohort: cohortFilter,
        domain: domainFilter,
        page,
        limit,
      });
      setInterns(data.interns);
      setTotal(data.pagination.total);
      setTotalPages(data.pagination.totalPages);
    } catch (err) {
      if (err instanceof ApiError) {
        setPageError(err.message);
      } else {
        setPageError('Failed to fetch interns from the server.');
      }
    } finally {
      setIsLoading(false);
    }
  }, [debouncedSearch, statusFilter, cohortFilter, domainFilter, page, limit]);

  useEffect(() => {
    void loadInterns();
  }, [loadInterns]);

  const formatApiError = (err: unknown, fallback: string): string => {
    if (err instanceof ApiError) {
      if (err.details) {
        const firstDetail = Object.values(err.details).flat()[0];
        if (firstDetail) return firstDetail;
      }
      return err.message;
    }
    return fallback;
  };

  const handleOpenCreate = () => {
    const defaultCohort = cohorts[0];
    setCreateName('');
    setCreateEmail('');
    setCreatePassword('');
    setCreateCohortId(defaultCohort?.id ?? '');
    setCreateDomain(defaultCohort?.domains[0] ?? '');
    setCreateStatus('active');
    setCreateError(null);
    setShowCreateModal(true);
  };

  const handleCreateSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setCreateError(null);

    if (createName.trim().length < 2) {
      setCreateError('Name must be at least 2 characters long.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(createEmail.trim())) {
      setCreateError('Please enter a valid email address.');
      return;
    }
    if (createPassword && createPassword.length < 8) {
      setCreateError('Password must be at least 8 characters when provided.');
      return;
    }
    if (createDomain.trim().length < 2) {
      setCreateError('Domain must be at least 2 characters long.');
      return;
    }

    setIsCreating(true);
    try {
      await createIntern({
        name: createName.trim(),
        email: createEmail.trim(),
        ...(createPassword ? { password: createPassword } : {}),
        domain: createDomain.trim(),
        ...(createCohortId ? { cohortId: createCohortId } : {}),
        status: createStatus,
      });
      setShowCreateModal(false);
      await loadInterns();
    } catch (err) {
      setCreateError(formatApiError(err, 'Failed to create intern.'));
    } finally {
      setIsCreating(false);
    }
  };

  const handleOpenEdit = (intern: InternRecord) => {
    setEditingIntern(intern);
    setEditName(intern.user.name);
    const matchedCohortId =
      intern.cohortId?.id ?? cohorts.find((c) => c.name === intern.cohort)?.id ?? '';
    setEditCohortId(matchedCohortId);
    setEditDomain(intern.domain);
    setEditStatus(intern.status);
    setEditError(null);
  };

  const handleEditSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!editingIntern) return;
    setEditError(null);

    if (editName.trim().length < 2) {
      setEditError('Name must be at least 2 characters long.');
      return;
    }
    if (editDomain.trim().length < 2) {
      setEditError('Domain must be at least 2 characters long.');
      return;
    }

    setIsUpdating(true);
    try {
      await updateIntern(editingIntern.id, {
        name: editName.trim(),
        domain: editDomain.trim(),
        ...(editCohortId ? { cohortId: editCohortId } : {}),
        status: editStatus,
      });
      setEditingIntern(null);
      await loadInterns();
    } catch (err) {
      setEditError(formatApiError(err, 'Failed to update intern.'));
    } finally {
      setIsUpdating(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingIntern) return;
    setDeleteError(null);
    setIsDeleting(true);
    try {
      await deleteIntern(deletingIntern.id);
      setDeletingIntern(null);
      await loadInterns();
    } catch (err) {
      setDeleteError(formatApiError(err, 'Failed to delete intern.'));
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
              <h1 className="panel-title">Interns Directory</h1>
              <p className="auth-subtitle" style={{ marginBottom: 0, marginTop: '0.25rem' }}>
                Showing {interns.length} of {total} {total === 1 ? 'intern' : 'interns'}
              </p>
            </div>
            {isAdmin && (
              <div className="row-actions">
                <button
                  className="btn btn-secondary"
                  type="button"
                  onClick={() => setShowImportModal(true)}
                >
                  Import CSV
                </button>
                <button
                  className="btn btn-primary-inline"
                  type="button"
                  onClick={handleOpenCreate}
                >
                  + Add Intern
                </button>
              </div>
            )}
          </div>

          <div className="toolbar">
            <div className="toolbar-filters">
              <input
                className="form-input search-input"
                type="search"
                aria-label="Search interns"
                placeholder="Search by name, email, domain, or status..."
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
              />
              <select
                className="form-input status-select"
                aria-label="Filter by cohort"
                value={cohortFilter}
                onChange={(e) => {
                  setCohortFilter(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">All cohorts</option>
                {cohorts.map((cohort) => (
                  <option key={cohort.id} value={cohort.id}>
                    {cohort.name}
                  </option>
                ))}
              </select>
              <select
                className="form-input status-select"
                aria-label="Filter by domain"
                value={domainFilter}
                onChange={(e) => {
                  setDomainFilter(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">All domains</option>
                {allDomains.map((domain) => (
                  <option key={domain} value={domain}>
                    {domain}
                  </option>
                ))}
              </select>
              <select
                className="form-input status-select"
                aria-label="Filter by status"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value as InternStatus | '');
                  setPage(1);
                }}
              >
                <option value="">All statuses</option>
                {STATUS_OPTIONS.map((status) => (
                  <option key={status} value={status}>
                    {status.charAt(0).toUpperCase() + status.slice(1)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {pageError && (
            <div className="alert-error" role="alert">
              {pageError}
            </div>
          )}

          {isLoading ? (
            <div className="empty-state">Loading interns directory...</div>
          ) : interns.length === 0 ? (
            <div className="empty-state">No interns match your current search or filter.</div>
          ) : (
            <>
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Email</th>
                      <th>Domain</th>
                      <th>Cohort</th>
                      <th>Status</th>
                      <th>Created</th>
                      {isAdmin && <th>Actions</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {interns.map((intern) => (
                      <tr key={intern.id}>
                        <td>
                          <strong>{intern.user.name}</strong>
                        </td>
                        <td>{intern.user.email}</td>
                        <td>{intern.domain}</td>
                        <td>{intern.cohort}</td>
                        <td>
                          <span className={`status-badge status-${intern.status}`}>
                            {intern.status}
                          </span>
                        </td>
                        <td>{new Date(intern.createdAt).toLocaleDateString()}</td>
                        {isAdmin && (
                          <td>
                            <div className="row-actions">
                              <button
                                className="btn btn-secondary btn-sm"
                                type="button"
                                onClick={() => handleOpenEdit(intern)}
                              >
                                Edit
                              </button>
                              <button
                                className="btn btn-danger btn-sm"
                                type="button"
                                onClick={() => {
                                  setDeleteError(null);
                                  setDeletingIntern(intern);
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

              <div className="pagination-bar">
                <div>
                  Page {page} of {totalPages}
                </div>
                <div className="pagination-controls">
                  <select
                    className="form-input btn-sm"
                    aria-label="Page size"
                    style={{ width: 'auto' }}
                    value={limit}
                    onChange={(e) => {
                      setLimit(Number(e.target.value));
                      setPage(1);
                    }}
                  >
                    <option value={10}>10 / page</option>
                    <option value={25}>25 / page</option>
                    <option value={50}>50 / page</option>
                  </select>
                  <button
                    className="btn btn-secondary btn-sm"
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    Previous
                  </button>
                  <button
                    className="btn btn-secondary btn-sm"
                    type="button"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  >
                    Next
                  </button>
                </div>
              </div>
            </>
          )}
        </section>
      </main>

      {showImportModal && (
        <CsvImportModal
          onClose={() => setShowImportModal(false)}
          onImported={() => loadInterns()}
        />
      )}

      {showCreateModal && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Add Intern">
          <div className="modal-card">
            <h2 className="panel-title" style={{ marginBottom: '1rem' }}>
              Add New Intern
            </h2>

            {createError && (
              <div className="alert-error" role="alert">
                {createError}
              </div>
            )}

            <form onSubmit={handleCreateSubmit} noValidate>
              <div className="form-group">
                <label className="form-label" htmlFor="create-name">
                  Full Name
                </label>
                <input
                  id="create-name"
                  className="form-input"
                  type="text"
                  placeholder="Maya Lin"
                  value={createName}
                  onChange={(e) => setCreateName(e.target.value)}
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="create-email">
                  Email Address
                </label>
                <input
                  id="create-email"
                  className="form-input"
                  type="email"
                  placeholder="maya.intern@example.com"
                  value={createEmail}
                  onChange={(e) => setCreateEmail(e.target.value)}
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="create-password">
                  Initial Password (optional, min 8 chars)
                </label>
                <input
                  id="create-password"
                  className="form-input"
                  type="password"
                  placeholder="Leave blank to assign default temporary password"
                  value={createPassword}
                  onChange={(e) => setCreatePassword(e.target.value)}
                />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="create-cohort">
                  Cohort
                </label>
                <select
                  id="create-cohort"
                  className="form-input"
                  value={createCohortId}
                  onChange={(e) => {
                    const nextCohortId = e.target.value;
                    setCreateCohortId(nextCohortId);
                    const found = cohorts.find((c) => c.id === nextCohortId);
                    if (found && found.domains.length > 0) {
                      setCreateDomain(found.domains[0]);
                    }
                  }}
                >
                  <option value="">Unassigned</option>
                  {cohorts.map((cohort) => (
                    <option key={cohort.id} value={cohort.id}>
                      {cohort.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="create-domain">
                  Domain
                </label>
                {createCohortDomains.length > 0 ? (
                  <select
                    id="create-domain"
                    className="form-input"
                    value={createDomain}
                    onChange={(e) => setCreateDomain(e.target.value)}
                  >
                    {createCohortDomains.map((domain) => (
                      <option key={domain} value={domain}>
                        {domain}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    id="create-domain"
                    className="form-input"
                    type="text"
                    placeholder="MERN / MEAN Stack"
                    value={createDomain}
                    onChange={(e) => setCreateDomain(e.target.value)}
                    required
                  />
                )}
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="create-status">
                  Status
                </label>
                <select
                  id="create-status"
                  className="form-input"
                  value={createStatus}
                  onChange={(e) => setCreateStatus(e.target.value as InternStatus)}
                >
                  {STATUS_OPTIONS.map((status) => (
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
                  onClick={() => setShowCreateModal(false)}
                  disabled={isCreating}
                >
                  Cancel
                </button>
                <button className="btn btn-primary-inline" type="submit" disabled={isCreating}>
                  {isCreating ? 'Creating...' : 'Create Intern'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {editingIntern && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Edit Intern">
          <div className="modal-card">
            <h2 className="panel-title" style={{ marginBottom: '1rem' }}>
              Edit Intern
            </h2>

            {editError && (
              <div className="alert-error" role="alert">
                {editError}
              </div>
            )}

            <form onSubmit={handleEditSubmit} noValidate>
              <div className="form-group">
                <label className="form-label" htmlFor="edit-name">
                  Full Name
                </label>
                <input
                  id="edit-name"
                  className="form-input"
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="edit-cohort">
                  Cohort
                </label>
                <select
                  id="edit-cohort"
                  className="form-input"
                  value={editCohortId}
                  onChange={(e) => {
                    const nextCohortId = e.target.value;
                    setEditCohortId(nextCohortId);
                    const found = cohorts.find((c) => c.id === nextCohortId);
                    if (found && found.domains.length > 0 && !found.domains.includes(editDomain)) {
                      setEditDomain(found.domains[0]);
                    }
                  }}
                >
                  <option value="">Unassigned</option>
                  {cohorts.map((cohort) => (
                    <option key={cohort.id} value={cohort.id}>
                      {cohort.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="edit-domain">
                  Domain
                </label>
                {editCohortDomains.length > 0 ? (
                  <select
                    id="edit-domain"
                    className="form-input"
                    value={editDomain}
                    onChange={(e) => setEditDomain(e.target.value)}
                  >
                    {editCohortDomains.map((domain) => (
                      <option key={domain} value={domain}>
                        {domain}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    id="edit-domain"
                    className="form-input"
                    type="text"
                    value={editDomain}
                    onChange={(e) => setEditDomain(e.target.value)}
                    required
                  />
                )}
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="edit-status">
                  Status
                </label>
                <select
                  id="edit-status"
                  className="form-input"
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as InternStatus)}
                >
                  {STATUS_OPTIONS.map((status) => (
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
                  onClick={() => setEditingIntern(null)}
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

      {deletingIntern && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm Delete Intern"
        >
          <div className="modal-card">
            <h2 className="panel-title" style={{ marginBottom: '0.75rem' }}>
              Delete Intern Record
            </h2>
            <p className="auth-subtitle" style={{ marginBottom: '1rem' }}>
              Are you sure you want to delete <strong>{deletingIntern.user.name}</strong> (
              {deletingIntern.user.email})? This action removes their intern record permanently.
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
                onClick={() => setDeletingIntern(null)}
                disabled={isDeleting}
              >
                Cancel
              </button>
              <button
                className="btn btn-danger"
                type="button"
                onClick={() => void handleConfirmDelete()}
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
