import { useEffect, useState } from 'react';
import { AuditLogEntry, getAuditLogs } from '../api/audit.api';
import { Navbar } from '../components/Navbar';

const ACTION_OPTIONS = [
  '',
  'AUTH_LOGIN_SUCCESS',
  'AUTH_LOGIN_FAILED',
  'INTERN_CREATED',
  'INTERN_CSV_IMPORTED',
  'TASK_CREATED',
  'TASK_AUTO_RELEASED',
  'TASK_DEADLINE_CLOSED',
  'SUBMISSION_CREATED',
  'REVIEW_SUBMITTED',
  'CERTIFICATE_ISSUED',
];

const ENTITY_OPTIONS = [
  '',
  'User',
  'Intern',
  'Cohort',
  'Task',
  'Submission',
  'Review',
  'Certificate',
  'System',
];

export function AuditLogsPage() {
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [actionFilter, setActionFilter] = useState('');
  const [entityFilter, setEntityFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    getAuditLogs({
      page,
      limit: 20,
      action: actionFilter || undefined,
      entityType: entityFilter || undefined,
    })
      .then((res) => {
        if (!active) return;
        setLogs(res.data);
        setTotalPages(res.pagination.totalPages);
        setTotal(res.pagination.total);
      })
      .catch((err: Error) => {
        if (!active) return;
        setError(err.message || 'Failed to load audit logs.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [page, actionFilter, entityFilter]);

  return (
    <div className="app-shell">
      <Navbar />
      <main className="main-content">
        <div className="page-header">
          <div>
            <h1>Security &amp; System Audit Logs</h1>
            <p className="muted-text">
              Chronological trail of authentication, task releases, reviews, and certificate issuances ({total} events).
            </p>
          </div>
        </div>

        <section className="card" style={{ marginBottom: '1.25rem' }}>
          <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', alignItems: 'end' }}>
            <div>
              <label htmlFor="audit-action-filter" style={{ display: 'block', marginBottom: '0.35rem', fontWeight: 600 }}>
                Action
              </label>
              <select
                id="audit-action-filter"
                className="input"
                value={actionFilter}
                onChange={(e) => {
                  setActionFilter(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">All Actions</option>
                {ACTION_OPTIONS.filter(Boolean).map((act) => (
                  <option key={act} value={act}>
                    {act}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="audit-entity-filter" style={{ display: 'block', marginBottom: '0.35rem', fontWeight: 600 }}>
                Entity Type
              </label>
              <select
                id="audit-entity-filter"
                className="input"
                value={entityFilter}
                onChange={(e) => {
                  setEntityFilter(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">All Entities</option>
                {ENTITY_OPTIONS.filter(Boolean).map((ent) => (
                  <option key={ent} value={ent}>
                    {ent}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </section>

        {error && <div className="alert alert-error">{error}</div>}

        <section className="card">
          {loading ? (
            <p>Loading audit events...</p>
          ) : logs.length === 0 ? (
            <p className="muted-text">No audit log records match the selected filters.</p>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Timestamp</th>
                    <th>Actor</th>
                    <th>Role</th>
                    <th>Action</th>
                    <th>Entity</th>
                    <th>Metadata</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.map((entry) => (
                    <tr key={entry._id}>
                      <td style={{ whiteSpace: 'nowrap' }}>{new Date(entry.createdAt).toLocaleString()}</td>
                      <td>
                        {entry.actor ? `${entry.actor.name} (${entry.actor.email})` : 'System / Anonymous'}
                      </td>
                      <td>
                        <span className={`role-badge role-${entry.actorRole}`}>
                          {entry.actorRole.toUpperCase()}
                        </span>
                      </td>
                      <td>
                        <code>{entry.action}</code>
                      </td>
                      <td>
                        {entry.entityType}
                        {entry.entityId ? ` #${entry.entityId.slice(-6)}` : ''}
                      </td>
                      <td>
                        <code style={{ fontSize: '0.8rem' }}>
                          {entry.metadata ? JSON.stringify(entry.metadata) : '—'}
                        </code>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '1rem' }}>
            <span className="muted-text">
              Page {page} of {totalPages}
            </span>
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Next
              </button>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
