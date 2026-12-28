import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { ApiError } from '../api/auth.api';
import { CohortRecord, getCohorts } from '../api/cohorts.api';
import {
  getMySubmissions,
  getSubmissions,
  SubmissionRecord,
  submitWorkToTask,
} from '../api/submissions.api';
import {
  createTask,
  deleteTask,
  getTasks,
  LatePolicy,
  TaskRecord,
} from '../api/tasks.api';
import { Navbar } from '../components/Navbar';
import { useAuth } from '../hooks/useAuth';

export function TasksPage() {
  const { user } = useAuth();
  const isIntern = user?.role === 'intern';
  const isAdmin = user?.role === 'admin';
  const isStaff = user?.role === 'admin' || user?.role === 'reviewer';

  const [tasks, setTasks] = useState<TaskRecord[]>([]);
  const [cohorts, setCohorts] = useState<CohortRecord[]>([]);
  const [mySubmissions, setMySubmissions] = useState<SubmissionRecord[]>([]);
  const [allSubmissions, setAllSubmissions] = useState<SubmissionRecord[]>([]);
  const [activeTab, setActiveTab] = useState<'tasks' | 'submissions'>('tasks');

  // Staff filters
  const [cohortFilter, setCohortFilter] = useState('');
  const [domainFilter, setDomainFilter] = useState('');
  const [weekFilter, setWeekFilter] = useState('');

  const [isLoading, setIsLoading] = useState(true);
  const [pageError, setPageError] = useState<string | null>(null);

  // Intern Submit Modal
  const [submittingTask, setSubmittingTask] = useState<TaskRecord | null>(null);
  const [linkInputs, setLinkInputs] = useState<string[]>(['']);
  const [noteInput, setNoteInput] = useState('');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Admin Create Task Modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createCohortId, setCreateCohortId] = useState('');
  const [createDomain, setCreateDomain] = useState('');
  const [createWeek, setCreateWeek] = useState(1);
  const [createTitle, setCreateTitle] = useState('');
  const [createBrief, setCreateBrief] = useState('');
  const [createReleaseAt, setCreateReleaseAt] = useState('');
  const [createDueAt, setCreateDueAt] = useState('');
  const [createLatePolicy, setCreateLatePolicy] = useState<LatePolicy>('allow_late');
  const [createGraceHours, setCreateGraceHours] = useState(0);
  const [createError, setCreateError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    setPageError(null);
    try {
      const taskData = await getTasks({
        ...(cohortFilter ? { cohort: cohortFilter } : {}),
        ...(domainFilter ? { domain: domainFilter } : {}),
        ...(weekFilter ? { weekNumber: Number(weekFilter) } : {}),
      });
      setTasks(taskData.tasks);

      if (isIntern) {
        const subData = await getMySubmissions();
        setMySubmissions(subData.submissions);
      } else if (isStaff) {
        const [cohortData, subData] = await Promise.all([
          getCohorts({ page: 1, limit: 100 }),
          getSubmissions({
            ...(cohortFilter ? { cohort: cohortFilter } : {}),
            ...(domainFilter ? { domain: domainFilter } : {}),
            page: 1,
            limit: 50,
          }),
        ]);
        setCohorts(cohortData.cohorts);
        setAllSubmissions(subData.submissions);
      }
    } catch (err) {
      setPageError(err instanceof ApiError ? err.message : 'Failed to load tasks.');
    } finally {
      setIsLoading(false);
    }
  }, [cohortFilter, domainFilter, weekFilter, isIntern, isStaff]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const submissionByTaskId = useMemo(() => {
    const map = new Map<string, SubmissionRecord>();
    for (const sub of mySubmissions) {
      map.set(sub.task.id, sub);
    }
    return map;
  }, [mySubmissions]);

  const allDomains = useMemo(() => {
    const set = new Set<string>();
    for (const c of cohorts) {
      for (const d of c.domains) set.add(d);
    }
    return Array.from(set).sort();
  }, [cohorts]);

  const createCohortDomains = useMemo(() => {
    const found = cohorts.find((c) => c.id === createCohortId);
    return found ? found.domains : [];
  }, [cohorts, createCohortId]);

  const getInternTaskBadge = (task: TaskRecord): { label: string; className: string } => {
    const existing = submissionByTaskId.get(task.id);
    if (existing) {
      if (existing.isLate || existing.status === 'late') {
        return { label: 'Submitted Late', className: 'status-upcoming' };
      }
      return { label: 'Submitted', className: 'status-active' };
    }

    const now = Date.now();
    const dueMs = new Date(task.dueAt).getTime();
    if (now > dueMs) {
      if (task.latePolicy === 'block_late') {
        return { label: 'Closed', className: 'status-dropped' };
      }
      return { label: 'Past Due - Late Allowed', className: 'status-upcoming' };
    }

    const hoursLeft = (dueMs - now) / (1000 * 60 * 60);
    if (hoursLeft <= 48) {
      return { label: 'Due Soon', className: 'status-upcoming' };
    }
    return { label: 'Open', className: 'status-completed' };
  };

  const handleOpenSubmit = (task: TaskRecord) => {
    const existing = submissionByTaskId.get(task.id);
    setSubmittingTask(task);
    setLinkInputs(existing && existing.links.length > 0 ? [...existing.links] : ['']);
    setNoteInput(existing?.note ?? '');
    setSubmitError(null);
  };

  const handleSubmitWork = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!submittingTask) return;
    setSubmitError(null);

    const cleanedLinks = linkInputs.map((l) => l.trim()).filter((l) => l.length > 0);
    if (cleanedLinks.length === 0) {
      setSubmitError('Please provide at least one valid http:// or https:// URL.');
      return;
    }

    setIsSubmitting(true);
    try {
      await submitWorkToTask(submittingTask.id, {
        links: cleanedLinks,
        note: noteInput.trim(),
      });
      setSubmittingTask(null);
      await loadData();
    } catch (err) {
      setSubmitError(err instanceof ApiError ? err.message : 'Failed to submit work.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleOpenCreateTask = () => {
    const defaultCohort = cohorts[0];
    const now = new Date();
    const nextWeek = new Date(now.getTime() + 7 * 24 * 3600 * 1000);
    setCreateCohortId(defaultCohort?.id ?? '');
    setCreateDomain(defaultCohort?.domains[0] ?? '');
    setCreateWeek(1);
    setCreateTitle('');
    setCreateBrief('');
    setCreateReleaseAt(now.toISOString().slice(0, 16));
    setCreateDueAt(nextWeek.toISOString().slice(0, 16));
    setCreateLatePolicy('allow_late');
    setCreateGraceHours(0);
    setCreateError(null);
    setShowCreateModal(true);
  };

  const handleCreateTask = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setCreateError(null);

    if (!createCohortId || !createDomain) {
      setCreateError('Please select a Cohort and Domain.');
      return;
    }
    if (createTitle.trim().length < 3) {
      setCreateError('Title must be at least 3 characters.');
      return;
    }
    if (!createBrief.trim()) {
      setCreateError('Task brief is required.');
      return;
    }

    setIsCreating(true);
    try {
      await createTask({
        cohort: createCohortId,
        domain: createDomain,
        weekNumber: createWeek,
        title: createTitle.trim(),
        brief: createBrief.trim(),
        releaseAt: new Date(createReleaseAt).toISOString(),
        dueAt: new Date(createDueAt).toISOString(),
        latePolicy: createLatePolicy,
        gracePeriodHours: createGraceHours,
      });
      setShowCreateModal(false);
      await loadData();
    } catch (err) {
      setCreateError(err instanceof ApiError ? err.message : 'Failed to create task.');
    } finally {
      setIsCreating(false);
    }
  };

  const handleDeleteTask = async (taskId: string) => {
    try {
      await deleteTask(taskId);
      await loadData();
    } catch (err) {
      setPageError(err instanceof ApiError ? err.message : 'Failed to delete task.');
    }
  };

  return (
    <div className="dashboard-shell">
      <Navbar />

      <main className="dashboard-main">
        <section className="panel">
          <div className="panel-header">
            <div>
              <h1 className="panel-title">Weekly Tasks &amp; Submissions</h1>
              <p className="auth-subtitle" style={{ marginBottom: 0, marginTop: '0.25rem' }}>
                {isIntern
                  ? 'View released weekly tasks for your cohort and domain, and submit your work.'
                  : 'Manage weekly task schedules and review intern submissions.'}
              </p>
            </div>
            <div className="row-actions">
              {isStaff && (
                <>
                  <button
                    className={`btn btn-sm ${activeTab === 'tasks' ? 'btn-primary-inline' : 'btn-secondary'}`}
                    type="button"
                    onClick={() => setActiveTab('tasks')}
                  >
                    Tasks ({tasks.length})
                  </button>
                  <button
                    className={`btn btn-sm ${activeTab === 'submissions' ? 'btn-primary-inline' : 'btn-secondary'}`}
                    type="button"
                    onClick={() => setActiveTab('submissions')}
                  >
                    Submissions ({allSubmissions.length})
                  </button>
                </>
              )}
              {isAdmin && (
                <button
                  className="btn btn-primary-inline"
                  type="button"
                  onClick={handleOpenCreateTask}
                >
                  + Create Task
                </button>
              )}
            </div>
          </div>

          {isStaff && (
            <div className="toolbar">
              <div className="toolbar-filters">
                <select
                  className="form-input status-select"
                  aria-label="Filter by cohort"
                  value={cohortFilter}
                  onChange={(e) => setCohortFilter(e.target.value)}
                >
                  <option value="">All cohorts</option>
                  {cohorts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <select
                  className="form-input status-select"
                  aria-label="Filter by domain"
                  value={domainFilter}
                  onChange={(e) => setDomainFilter(e.target.value)}
                >
                  <option value="">All domains</option>
                  {allDomains.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
                <select
                  className="form-input status-select"
                  aria-label="Filter by week"
                  value={weekFilter}
                  onChange={(e) => setWeekFilter(e.target.value)}
                >
                  <option value="">All weeks</option>
                  {[1, 2, 3, 4, 5, 6, 7, 8].map((w) => (
                    <option key={w} value={String(w)}>
                      Week {w}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {pageError && (
            <div className="alert-error" role="alert">
              {pageError}
            </div>
          )}

          {isLoading ? (
            <div className="empty-state">Loading tasks &amp; submissions...</div>
          ) : activeTab === 'tasks' ? (
            tasks.length === 0 ? (
              <div className="empty-state">
                {isIntern
                  ? 'No released tasks are available for your cohort and domain yet.'
                  : 'No tasks match your current filters.'}
              </div>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Week</th>
                      <th>Title</th>
                      {isStaff && <th>Cohort / Domain</th>}
                      <th>Due Date</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tasks.map((task) => {
                      const badge = isIntern ? getInternTaskBadge(task) : null;
                      const existingSub = submissionByTaskId.get(task.id);
                      const isClosed =
                        isIntern &&
                        Date.now() > new Date(task.dueAt).getTime() &&
                        task.latePolicy === 'block_late';

                      return (
                        <tr key={task.id}>
                          <td>
                            <strong>Week {task.weekNumber}</strong>
                          </td>
                          <td>
                            <div>
                              <strong>{task.title}</strong>
                            </div>
                            <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                              {task.brief}
                            </div>
                            {existingSub && (
                              <div style={{ marginTop: '0.35rem', fontSize: '0.8rem' }}>
                                Submitted: {existingSub.links.join(', ')}
                              </div>
                            )}
                          </td>
                          {isStaff && (
                            <td>
                              <div>{task.cohort.name}</div>
                              <span className="domain-chip">{task.domain}</span>
                            </td>
                          )}
                          <td>{new Date(task.dueAt).toLocaleString()}</td>
                          <td>
                            {badge ? (
                              <span className={`status-badge ${badge.className}`}>
                                {badge.label}
                              </span>
                            ) : (
                              <span
                                className={`status-badge ${
                                  task.isReleased ? 'status-active' : 'status-upcoming'
                                }`}
                              >
                                {task.isReleased ? 'Released' : 'Scheduled'}
                              </span>
                            )}
                          </td>
                          <td>
                            {isIntern ? (
                              <button
                                className="btn btn-primary-inline btn-sm"
                                type="button"
                                disabled={isClosed}
                                onClick={() => handleOpenSubmit(task)}
                              >
                                {existingSub ? 'Update Submission' : 'Submit Work'}
                              </button>
                            ) : isAdmin ? (
                              <button
                                className="btn btn-danger btn-sm"
                                type="button"
                                onClick={() => void handleDeleteTask(task.id)}
                              >
                                Delete
                              </button>
                            ) : (
                              <span style={{ color: 'var(--text-muted)', fontSize: '0.82rem' }}>
                                View only
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )
          ) : allSubmissions.length === 0 ? (
            <div className="empty-state">No submissions found.</div>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Intern</th>
                    <th>Task</th>
                    <th>Links</th>
                    <th>Submitted At</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {allSubmissions.map((sub) => (
                    <tr key={sub.id}>
                      <td>
                        <strong>{sub.intern.user?.name ?? 'Unknown'}</strong>
                        <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                          {sub.intern.user?.email}
                        </div>
                      </td>
                      <td>
                        Week {sub.task.weekNumber}: {sub.task.title}
                      </td>
                      <td>
                        {sub.links.map((url) => (
                          <div key={url}>
                            <a href={url} target="_blank" rel="noreferrer">
                              {url}
                            </a>
                          </div>
                        ))}
                        {sub.note && (
                          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                            Note: {sub.note}
                          </div>
                        )}
                      </td>
                      <td>{new Date(sub.submittedAt).toLocaleString()}</td>
                      <td>
                        <span
                          className={`status-badge ${
                            sub.isLate ? 'status-upcoming' : 'status-active'
                          }`}
                        >
                          {sub.isLate ? 'Late' : sub.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>

      {submittingTask && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Submit Work">
          <div className="modal-card">
            <h2 className="panel-title" style={{ marginBottom: '0.4rem' }}>
              Submit Work — Week {submittingTask.weekNumber}
            </h2>
            <p className="auth-subtitle" style={{ marginBottom: '1rem' }}>
              {submittingTask.title}
            </p>

            {Date.now() > new Date(submittingTask.dueAt).getTime() && (
              <div className="alert-notice" style={{ marginBottom: '1rem' }}>
                Deadline has passed. Your submission will be marked as <strong>Late</strong>.
              </div>
            )}

            {submitError && (
              <div className="alert-error" role="alert">
                {submitError}
              </div>
            )}

            <form onSubmit={handleSubmitWork} noValidate>
              <div className="form-group">
                <label className="form-label">Submission Links (GitHub PR, Demo, Video)</label>
                {linkInputs.map((val, idx) => (
                  <div key={idx} className="row-actions" style={{ marginBottom: '0.5rem' }}>
                    <input
                      className="form-input"
                      type="url"
                      placeholder="https://github.com/..."
                      value={val}
                      onChange={(e) => {
                        const next = [...linkInputs];
                        next[idx] = e.target.value;
                        setLinkInputs(next);
                      }}
                      required
                    />
                    {linkInputs.length > 1 && (
                      <button
                        className="btn btn-danger btn-sm"
                        type="button"
                        onClick={() => setLinkInputs(linkInputs.filter((_, i) => i !== idx))}
                      >
                        Remove
                      </button>
                    )}
                  </div>
                ))}
                <button
                  className="btn btn-secondary btn-sm"
                  type="button"
                  onClick={() => setLinkInputs([...linkInputs, ''])}
                >
                  + Add Link
                </button>
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="submit-note">
                  Notes (optional)
                </label>
                <textarea
                  id="submit-note"
                  className="form-input"
                  rows={3}
                  placeholder="Summary of what you built and tested..."
                  value={noteInput}
                  onChange={(e) => setNoteInput(e.target.value)}
                />
              </div>

              <div className="modal-actions">
                <button
                  className="btn btn-secondary"
                  type="button"
                  onClick={() => setSubmittingTask(null)}
                  disabled={isSubmitting}
                >
                  Cancel
                </button>
                <button className="btn btn-primary-inline" type="submit" disabled={isSubmitting}>
                  {isSubmitting ? 'Submitting...' : 'Submit Work'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showCreateModal && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Create Task">
          <div className="modal-card">
            <h2 className="panel-title" style={{ marginBottom: '1rem' }}>
              Create Weekly Task
            </h2>

            {createError && (
              <div className="alert-error" role="alert">
                {createError}
              </div>
            )}

            <form onSubmit={handleCreateTask} noValidate>
              <div className="form-group">
                <label className="form-label" htmlFor="task-cohort">
                  Cohort
                </label>
                <select
                  id="task-cohort"
                  className="form-input"
                  value={createCohortId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setCreateCohortId(nextId);
                    const found = cohorts.find((c) => c.id === nextId);
                    setCreateDomain(found?.domains[0] ?? '');
                  }}
                >
                  {cohorts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="task-domain">
                  Domain
                </label>
                <select
                  id="task-domain"
                  className="form-input"
                  value={createDomain}
                  onChange={(e) => setCreateDomain(e.target.value)}
                >
                  {createCohortDomains.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="task-week">
                  Week Number (1–8)
                </label>
                <input
                  id="task-week"
                  className="form-input"
                  type="number"
                  min={1}
                  max={8}
                  value={createWeek}
                  onChange={(e) => setCreateWeek(Number(e.target.value))}
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="task-title">
                  Title
                </label>
                <input
                  id="task-title"
                  className="form-input"
                  type="text"
                  placeholder="Week 1: Project Setup & Auth"
                  value={createTitle}
                  onChange={(e) => setCreateTitle(e.target.value)}
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="task-brief">
                  Brief / Instructions
                </label>
                <textarea
                  id="task-brief"
                  className="form-input"
                  rows={3}
                  value={createBrief}
                  onChange={(e) => setCreateBrief(e.target.value)}
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="task-release">
                  Release At
                </label>
                <input
                  id="task-release"
                  className="form-input"
                  type="datetime-local"
                  value={createReleaseAt}
                  onChange={(e) => setCreateReleaseAt(e.target.value)}
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="task-due">
                  Due At
                </label>
                <input
                  id="task-due"
                  className="form-input"
                  type="datetime-local"
                  value={createDueAt}
                  onChange={(e) => setCreateDueAt(e.target.value)}
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="task-policy">
                  Late Policy
                </label>
                <select
                  id="task-policy"
                  className="form-input"
                  value={createLatePolicy}
                  onChange={(e) => setCreateLatePolicy(e.target.value as LatePolicy)}
                >
                  <option value="allow_late">Allow Late (flag as late)</option>
                  <option value="block_late">Block Late (reject after deadline)</option>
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
                  {isCreating ? 'Creating...' : 'Create Task'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
