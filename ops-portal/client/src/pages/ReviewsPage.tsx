import { FormEvent, useCallback, useEffect, useState } from 'react';
import { ApiError } from '../api/auth.api';
import {
  CompletedReviewItem,
  getCompletedReviews,
  getReviewQueue,
  ReviewOutcome,
  ReviewQueueItem,
  submitReview,
} from '../api/reviews.api';
import { Navbar } from '../components/Navbar';

export function ReviewsPage() {
  const [activeTab, setActiveTab] = useState<'queue' | 'completed'>('queue');
  const [queue, setQueue] = useState<ReviewQueueItem[]>([]);
  const [completed, setCompleted] = useState<CompletedReviewItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [pageError, setPageError] = useState<string | null>(null);

  // Rubric Modal State
  const [reviewingItem, setReviewingItem] = useState<ReviewQueueItem | null>(null);
  const [codeQuality, setCodeQuality] = useState(8);
  const [completeness, setCompleteness] = useState(8);
  const [documentation, setDocumentation] = useState(8);
  const [timeliness, setTimeliness] = useState(8);
  const [outcome, setOutcome] = useState<ReviewOutcome>('approved');
  const [feedback, setFeedback] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    setPageError(null);
    try {
      const [queueRes, completedRes] = await Promise.all([
        getReviewQueue(),
        getCompletedReviews(),
      ]);
      setQueue(queueRes.queue);
      setCompleted(completedRes.reviews);
    } catch (err) {
      setPageError(err instanceof ApiError ? err.message : 'Failed to load reviews.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const totalScore = codeQuality + completeness + documentation + timeliness;

  const handleOpenReview = (item: ReviewQueueItem) => {
    setReviewingItem(item);
    setCodeQuality(8);
    setCompleteness(8);
    setDocumentation(8);
    setTimeliness(item.isLate ? 6 : 10);
    setOutcome('approved');
    setFeedback('');
    setFormError(null);
  };

  const handleSubmitReview = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!reviewingItem) return;
    setFormError(null);

    if (feedback.trim().length < 10) {
      setFormError('Written feedback must be at least 10 characters long.');
      return;
    }

    setIsSubmitting(true);
    try {
      await submitReview({
        submissionId: reviewingItem.id,
        scores: { codeQuality, completeness, documentation, timeliness },
        outcome,
        feedback: feedback.trim(),
      });
      setReviewingItem(null);
      await loadData();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Failed to submit review.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="dashboard-shell">
      <Navbar />

      <main className="dashboard-main">
        <section className="panel">
          <div className="panel-header">
            <div>
              <h1 className="panel-title">Reviews &amp; Rubric Grading</h1>
              <p className="auth-subtitle" style={{ marginBottom: 0, marginTop: '0.25rem' }}>
                Grade pending intern submissions with structured rubric scores and written feedback.
              </p>
            </div>
            <div className="row-actions">
              <button
                className={`btn btn-sm ${activeTab === 'queue' ? 'btn-primary-inline' : 'btn-secondary'}`}
                type="button"
                onClick={() => setActiveTab('queue')}
              >
                Pending Queue ({queue.length})
              </button>
              <button
                className={`btn btn-sm ${activeTab === 'completed' ? 'btn-primary-inline' : 'btn-secondary'}`}
                type="button"
                onClick={() => setActiveTab('completed')}
              >
                Completed ({completed.length})
              </button>
            </div>
          </div>

          {pageError && (
            <div className="alert-error" role="alert">
              {pageError}
            </div>
          )}

          {isLoading ? (
            <div className="empty-state">Loading review queue...</div>
          ) : activeTab === 'queue' ? (
            queue.length === 0 ? (
              <div className="empty-state">No pending submissions in your review queue.</div>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Intern</th>
                      <th>Task</th>
                      <th>Links &amp; Note</th>
                      <th>Submitted</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {queue.map((item) => (
                      <tr key={item.id}>
                        <td>
                          <strong>{item.intern?.user?.name ?? 'Unknown'}</strong>
                          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                            {item.intern?.domain}
                          </div>
                        </td>
                        <td>
                          <div>
                            <strong>
                              Week {item.task?.weekNumber}: {item.task?.title}
                            </strong>
                          </div>
                          <span
                            className={`status-badge ${
                              item.isLate ? 'status-upcoming' : 'status-completed'
                            }`}
                          >
                            {item.isLate ? 'Late' : 'On Time'}
                          </span>
                        </td>
                        <td>
                          {item.links.map((url) => (
                            <div key={url}>
                              <a href={url} target="_blank" rel="noreferrer">
                                {url}
                              </a>
                            </div>
                          ))}
                          {item.note && (
                            <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                              Note: {item.note}
                            </div>
                          )}
                        </td>
                        <td>{new Date(item.submittedAt).toLocaleString()}</td>
                        <td>
                          <button
                            className="btn btn-primary-inline btn-sm"
                            type="button"
                            onClick={() => handleOpenReview(item)}
                          >
                            Grade Submission
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : completed.length === 0 ? (
            <div className="empty-state">No completed reviews yet.</div>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Intern</th>
                    <th>Task</th>
                    <th>Score</th>
                    <th>Outcome</th>
                    <th>Feedback</th>
                  </tr>
                </thead>
                <tbody>
                  {completed.map((rev) => (
                    <tr key={rev.id}>
                      <td>
                        <strong>{rev.submission?.intern?.user?.name ?? 'Unknown'}</strong>
                        <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                          {rev.submission?.intern?.domain}
                        </div>
                      </td>
                      <td>
                        Week {rev.submission?.task?.weekNumber}: {rev.submission?.task?.title}
                      </td>
                      <td>
                        <strong>{rev.scores.totalScore} / 40</strong>
                      </td>
                      <td>
                        <span
                          className={`status-badge ${
                            rev.outcome === 'approved' ? 'status-active' : 'status-upcoming'
                          }`}
                        >
                          {rev.outcome === 'approved' ? 'Approved' : 'Changes Requested'}
                        </span>
                      </td>
                      <td>{rev.feedback}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>

      {reviewingItem && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Grade Submission Rubric"
        >
          <div className="modal-card">
            <h2 className="panel-title" style={{ marginBottom: '0.35rem' }}>
              Grade Submission — {reviewingItem.intern?.user?.name}
            </h2>
            <p className="auth-subtitle" style={{ marginBottom: '1rem' }}>
              Week {reviewingItem.task?.weekNumber}: {reviewingItem.task?.title}
            </p>

            {formError && (
              <div className="alert-error" role="alert">
                {formError}
              </div>
            )}

            <form onSubmit={handleSubmitReview} noValidate>
              <div className="profile-grid" style={{ marginBottom: '1rem' }}>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label" htmlFor="score-code">
                    Code Quality (0–10)
                  </label>
                  <input
                    id="score-code"
                    className="form-input"
                    type="number"
                    min={0}
                    max={10}
                    value={codeQuality}
                    onChange={(e) => setCodeQuality(Number(e.target.value))}
                    required
                  />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label" htmlFor="score-complete">
                    Completeness (0–10)
                  </label>
                  <input
                    id="score-complete"
                    className="form-input"
                    type="number"
                    min={0}
                    max={10}
                    value={completeness}
                    onChange={(e) => setCompleteness(Number(e.target.value))}
                    required
                  />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label" htmlFor="score-docs">
                    Documentation (0–10)
                  </label>
                  <input
                    id="score-docs"
                    className="form-input"
                    type="number"
                    min={0}
                    max={10}
                    value={documentation}
                    onChange={(e) => setDocumentation(Number(e.target.value))}
                    required
                  />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label" htmlFor="score-time">
                    Timeliness (0–10)
                  </label>
                  <input
                    id="score-time"
                    className="form-input"
                    type="number"
                    min={0}
                    max={10}
                    value={timeliness}
                    onChange={(e) => setTimeliness(Number(e.target.value))}
                    required
                  />
                </div>
              </div>

              <div className="alert-notice" style={{ marginBottom: '1rem' }}>
                <span>
                  <strong>Total Rubric Score:</strong> {totalScore} / 40
                </span>
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="review-outcome">
                  Outcome
                </label>
                <select
                  id="review-outcome"
                  className="form-input"
                  value={outcome}
                  onChange={(e) => setOutcome(e.target.value as ReviewOutcome)}
                >
                  <option value="approved">Approve</option>
                  <option value="changes_requested">Request Changes</option>
                </select>
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="review-feedback">
                  Written Feedback (min 10 characters)
                </label>
                <textarea
                  id="review-feedback"
                  className="form-input"
                  rows={3}
                  placeholder="Provide clear, actionable feedback..."
                  value={feedback}
                  onChange={(e) => setFeedback(e.target.value)}
                  required
                />
              </div>

              <div className="modal-actions">
                <button
                  className="btn btn-secondary"
                  type="button"
                  onClick={() => setReviewingItem(null)}
                  disabled={isSubmitting}
                >
                  Cancel
                </button>
                <button className="btn btn-primary-inline" type="submit" disabled={isSubmitting}>
                  {isSubmitting ? 'Saving Review...' : 'Submit Review'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
