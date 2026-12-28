import {
  ACCESS_TOKEN_KEY,
  API_BASE_URL,
  ApiError,
  parseJsonResponse,
  REFRESH_TOKEN_KEY,
  refreshRequest,
} from './auth.api';

export type LatePolicy = 'allow_late' | 'block_late';

export interface TaskRecord {
  id: string;
  cohort: {
    id: string;
    name: string;
    startDate: string;
    domains: string[];
    status: string;
  };
  domain: string;
  weekNumber: number;
  title: string;
  brief: string;
  releaseAt: string;
  dueAt: string;
  latePolicy: LatePolicy;
  gracePeriodHours: number;
  isReleased: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CreateTaskPayload {
  cohort: string;
  domain: string;
  weekNumber: number;
  title: string;
  brief: string;
  releaseAt: string;
  dueAt: string;
  latePolicy: LatePolicy;
  gracePeriodHours?: number;
}

export interface UpdateTaskPayload {
  title?: string;
  brief?: string;
  releaseAt?: string;
  dueAt?: string;
  latePolicy?: LatePolicy;
  gracePeriodHours?: number;
}

async function authorizedTaskRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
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

export async function getTasks(params?: {
  cohort?: string;
  domain?: string;
  weekNumber?: number;
}): Promise<{ tasks: TaskRecord[] }> {
  const query = new URLSearchParams();
  if (params?.cohort) query.set('cohort', params.cohort);
  if (params?.domain) query.set('domain', params.domain);
  if (params?.weekNumber) query.set('weekNumber', String(params.weekNumber));

  const qs = query.toString();
  return authorizedTaskRequest<{ tasks: TaskRecord[] }>(`/tasks${qs ? `?${qs}` : ''}`);
}

export async function createTask(data: CreateTaskPayload): Promise<{ task: TaskRecord }> {
  return authorizedTaskRequest<{ task: TaskRecord }>('/tasks', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function updateTask(
  id: string,
  data: UpdateTaskPayload
): Promise<{ task: TaskRecord }> {
  return authorizedTaskRequest<{ task: TaskRecord }>(`/tasks/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  });
}

export async function deleteTask(id: string): Promise<{ message: string; id: string }> {
  return authorizedTaskRequest<{ message: string; id: string }>(`/tasks/${id}`, {
    method: 'DELETE',
  });
}
