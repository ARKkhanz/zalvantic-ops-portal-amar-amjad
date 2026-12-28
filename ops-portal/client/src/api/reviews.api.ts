import {
  ACCESS_TOKEN_KEY,
  API_BASE_URL,
  ApiError,
  parseJsonResponse,
  REFRESH_TOKEN_KEY,
  refreshRequest,
} from './auth.api';

export type ReviewOutcome = 'approved' | 'changes_requested';

export interface ReviewScores {
  codeQuality: number;
  completeness: number;
  documentation: number;
  timeliness: number;
  totalScore: number;
}

export interface ReviewQueueItem {
  id: string;
  links: string[];
  note: string;
  submittedAt: string;
  isLate: boolean;
  status: string;
  task: {
    id: string;
    weekNumber: number;
    title: string;
    domain: string;
    cohort: string;
    dueAt: string;
  } | null;
  intern: {
    id: string;
    domain: string;
    cohort: string;
    user: { id: string; name: string; email: string } | null;
  } | null;
}

export interface CompletedReviewItem {
  id: string;
  scores: ReviewScores;
  outcome: ReviewOutcome;
  feedback: string;
  reviewedAt: string;
  reviewer: { id: string; name: string; email: string } | null;
  submission: {
    id: string;
    links: string[];
    status: string;
    isLate: boolean;
    submittedAt: string;
    task: {
      id: string;
      weekNumber: number;
      title: string;
      domain: string;
    } | null;
    intern: {
      id: string;
      domain: string;
      cohort: string;
      user: { id: string; name: string; email: string } | null;
    } | null;
  } | null;
}

export interface TimelineEntry {
  task: {
    id: string;
    weekNumber: number;
    title: string;
    brief: string;
    domain: string;
    releaseAt: string;
    dueAt: string;
    latePolicy: string;
  };
  submission: {
    id: string;
    links: string[];
    note: string;
    submittedAt: string;
    isLate: boolean;
    status: string;
  } | null;
  review: {
    id: string;
    scores: ReviewScores;
    outcome: ReviewOutcome;
    feedback: string;
    reviewedAt: string;
    reviewer: { id: string; name: string } | null;
  } | null;
}

export interface InternTimelineResponse {
  summary: {
    totalReleasedTasks: number;
    submittedCount: number;
    approvedCount: number;
    changesRequestedCount: number;
    averageScore: number | null;
  };
  timeline: TimelineEntry[];
}

async function authorizedReviewRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const execute = (token: string | null) =>
    fetch(`${API_BASE_URL}${path}`, {
      ...init,
      headers: {
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        ...(init.headers || {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    });

  const accessToken = localStorage.getItem(ACCESS_TOKEN_KEY);
  const response = await execute(accessToken);

  if (response.status === 401) {
    const refreshToken = localStorage.getItem(REFRESH_TOKEN_KEY);
    if (refreshToken) {
      try {
        const { accessToken: newAccessToken } = await refreshRequest(refreshToken);
        localStorage.setItem(ACCESS_TOKEN_KEY, newAccessToken);
        const retryResponse = await execute(newAccessToken);
        return parseJsonResponse<T>(retryResponse);
      } catch {
        throw new ApiError(401, 'Session expired. Please sign in again.');
      }
    }
  }

  return parseJsonResponse<T>(response);
}

export async function getReviewQueue(filters?: {
  cohort?: string;
  domain?: string;
  weekNumber?: number;
}): Promise<{ queue: ReviewQueueItem[]; total: number }> {
  const query = new URLSearchParams();
  if (filters?.cohort) query.set('cohort', filters.cohort);
  if (filters?.domain) query.set('domain', filters.domain);
  if (filters?.weekNumber) query.set('weekNumber', String(filters.weekNumber));
  const qs = query.toString();
  return authorizedReviewRequest(`/reviews/queue${qs ? `?${qs}` : ''}`);
}

export async function submitReview(payload: {
  submissionId: string;
  scores: {
    codeQuality: number;
    completeness: number;
    documentation: number;
    timeliness: number;
  };
  outcome: ReviewOutcome;
  feedback: string;
}) {
  return authorizedReviewRequest<{ review: CompletedReviewItem }>('/reviews', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function getCompletedReviews(): Promise<{
  reviews: CompletedReviewItem[];
  total: number;
}> {
  return authorizedReviewRequest('/reviews');
}

export async function getReviewBySubmission(submissionId: string) {
  return authorizedReviewRequest<{ review: CompletedReviewItem }>(
    `/reviews/submission/${submissionId}`
  );
}

export async function getMyTimeline(): Promise<InternTimelineResponse> {
  return authorizedReviewRequest<InternTimelineResponse>('/interns/me/timeline');
}
