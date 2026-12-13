import {
  ACCESS_TOKEN_KEY,
  API_BASE_URL,
  ApiError,
  parseJsonResponse,
  REFRESH_TOKEN_KEY,
  refreshRequest,
} from './auth.api';

export type SubmissionStatus = 'submitted' | 'late' | 'approved' | 'changes_requested';

export interface SubmissionRecord {
  id: string;
  task: {
    id: string;
    weekNumber: number;
    title: string;
    domain: string;
    dueAt: string;
    releaseAt: string;
  };
  intern: {
    id: string;
    domain: string;
    cohort: string;
    user: { id: string; name: string; email: string } | null;
  };
  links: string[];
  note: string;
  submittedAt: string;
  isLate: boolean;
  status: SubmissionStatus;
  createdAt: string;
  updatedAt: string;
}

async function authorizedSubmissionRequest<T>(
  path: string,
  init: RequestInit = {}
): Promise<T> {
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

export async function submitWorkToTask(
  taskId: string,
  payload: { links: string[]; note?: string }
): Promise<{ submission: SubmissionRecord }> {
  return authorizedSubmissionRequest<{ submission: SubmissionRecord }>(
    `/tasks/${taskId}/submit`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

export async function getMySubmissions(): Promise<{ submissions: SubmissionRecord[] }> {
  return authorizedSubmissionRequest<{ submissions: SubmissionRecord[] }>('/submissions/my');
}

export async function getSubmissions(params?: {
  taskId?: string;
  cohort?: string;
  domain?: string;
  status?: SubmissionStatus | '';
  page?: number;
  limit?: number;
}): Promise<{
  submissions: SubmissionRecord[];
  total: number;
  pagination: { total: number; page: number; limit: number; totalPages: number };
}> {
  const query = new URLSearchParams();
  if (params?.taskId) query.set('taskId', params.taskId);
  if (params?.cohort) query.set('cohort', params.cohort);
  if (params?.domain) query.set('domain', params.domain);
  if (params?.status) query.set('status', params.status);
  if (params?.page) query.set('page', String(params.page));
  if (params?.limit) query.set('limit', String(params.limit));

  const qs = query.toString();
  return authorizedSubmissionRequest(`/submissions${qs ? `?${qs}` : ''}`);
}
