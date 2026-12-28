import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiError } from '../api/auth.api';
import { getMyTimeline, InternTimelineResponse } from '../api/reviews.api';
import { Navbar } from '../components/Navbar';

export function TimelinePage() {
  const [data, setData] = useState<InternTimelineResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const res = await getMyTimeline();
        if (active) setData(res);
      } catch (err) {
        if (active) {
          setError(err instanceof ApiError ? err.message : 'Failed to load your timeline.');
        }
      } finally {
        if (active) setIsLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="dashboard-shell">
      <Navbar />

      <main className="dashboard-main">
        {error && (
          <div className="alert-error" role="alert">
            {error}
          </div>
        )}

        {isLoading ? (
          <section className="panel">
            <div className="empty-state">Loading your progress timeline...</div>
          </section>
        ) : data ? (
          <>
            <section className="panel">
              <h1 className="panel-title" style={{ marginBottom: '1rem' }}>
                My Progress Timeline
              </h1>
              <div className="profile-grid">
                <div className="profile-item">
                  <div className="profile-label">Released Tasks</div>
                  <div className="profile-value">{data.summary.totalReleasedTasks}</div>
                </div>
                <div className="profile-item">
                  <div className="profile-label">Submitted</div>
                  <div className="profile-value">{data.summary.submittedCount}</div>
                </div>
                <div className="profile-item">
                  <div className="profile-label">Approved</div>
                  <div className="profile-value">{data.summary.approvedCount}</div>
                </div>
                <div className="profile-item">
                  <div className="profile-label">Average Score</div>
                  <div className="profile-value">
                    {data.summary.averageScore !== null ? `${data.summary.averageScore} / 40` : '—'}
                  </div>
                </div>
              </div>
            </section>

            {data.timeline.length === 0 ? (
              <section className="panel">
                <div className="empty-state">No released tasks in your timeline yet.</div>
              </section>
            ) : (
              data.timeline.map((entry) => {
                const subStatus = entry.submission?.status ?? 'pending';
                const badgeClass =
                  subStatus === 'approved'
                    ? 'status-active'
                    : subStatus === 'changes_requested' || subStatus === 'late'
                      ? 'status-upcoming'
                      : subStatus === 'submitted'
                        ? 'status-completed'
                        : 'status-inactive';

                return (
                  <section key={entry.task.id} className="panel">
                    <div className="panel-header" style={{ marginBottom: '0.75rem' }}>
                      <div>
                        <h2 className="panel-title">
                          Week {entry.task.weekNumber}: {entry.task.title}
                        </h2>
                        <div style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>
                          Due: {new Date(entry.task.dueAt).toLocaleString()}
                        </div>
                      </div>
                      <span className={`status-badge ${badgeClass}`}>
                        {subStatus.replace('_', ' ')}
                      </span>
                    </div>

                    {entry.submission ? (
                      <div style={{ marginBottom: entry.review ? '1rem' : 0 }}>
                        <div className="profile-label">Submitted Links</div>
                        {entry.submission.links.map((url) => (
                          <div key={url}>
                            <a href={url} target="_blank" rel="noreferrer">
                              {url}
                            </a>
                          </div>
                        ))}
                        {entry.submission.status === 'changes_requested' && (
                          <div style={{ marginTop: '0.65rem' }}>
                            <Link className="btn btn-primary-inline btn-sm" to="/tasks">
                              Resubmit Updated Work
                            </Link>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div>
                        <Link className="btn btn-primary-inline btn-sm" to="/tasks">
                          Submit Work
                        </Link>
                      </div>
                    )}

                    {entry.review && (
                      <div
                        className="profile-item"
                        style={{ marginTop: '0.75rem', background: 'var(--surface-muted)' }}
                      >
                        <div className="panel-header" style={{ marginBottom: '0.5rem' }}>
                          <strong>
                            Reviewer Feedback ({entry.review.reviewer?.name ?? 'Reviewer'})
                          </strong>
                          <strong>Total: {entry.review.scores.totalScore} / 40</strong>
                        </div>
                        <div className="chip-list" style={{ marginBottom: '0.5rem' }}>
                          <span className="domain-chip">
                            Code: {entry.review.scores.codeQuality}/10
                          </span>
                          <span className="domain-chip">
                            Completeness: {entry.review.scores.completeness}/10
                          </span>
                          <span className="domain-chip">
                            Docs: {entry.review.scores.documentation}/10
                          </span>
                          <span className="domain-chip">
                            Timeliness: {entry.review.scores.timeliness}/10
                          </span>
                        </div>
                        <p style={{ margin: 0, fontSize: '0.9rem' }}>{entry.review.feedback}</p>
                      </div>
                    )}
                  </section>
                );
              })
            )}
          </>
        ) : null}
      </main>
    </div>
  );
}
