import {
  ACCESS_TOKEN_KEY,
  API_BASE_URL,
  ApiError,
  parseJsonResponse,
  REFRESH_TOKEN_KEY,
  refreshRequest,
} from './auth.api';

export type CohortStatus = 'upcoming' | 'active' | 'completed';

export interface CohortRecord {
  id: string;
  name: string;
  startDate: string;
  domains: string[];
  status: CohortStatus;
  createdAt: string;
  updatedAt: string;
}

export interface PaginationMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface CreateCohortPayload {
  name: string;
  startDate: string;
  domains: string[];
  status?: CohortStatus;
}

export interface UpdateCohortPayload {
  name?: string;
  startDate?: string;
  domains?: string[];
  status?: CohortStatus;
}

async function authorizedCohortRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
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

export async function getCohorts(params?: {
  search?: string;
  status?: CohortStatus | '';
  page?: number;
  limit?: number;
}): Promise<{ cohorts: CohortRecord[]; pagination: PaginationMeta }> {
  const query = new URLSearchParams();
  if (params?.search?.trim()) query.set('search', params.search.trim());
  if (params?.status) query.set('status', params.status);
  if (params?.page) query.set('page', String(params.page));
  if (params?.limit) query.set('limit', String(params.limit));

  const qs = query.toString();
  return authorizedCohortRequest<{ cohorts: CohortRecord[]; pagination: PaginationMeta }>(
    `/cohorts${qs ? `?${qs}` : ''}`
  );
}

export async function createCohort(
  data: CreateCohortPayload
): Promise<{ cohort: CohortRecord }> {
  return authorizedCohortRequest<{ cohort: CohortRecord }>('/cohorts', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function updateCohort(
  id: string,
  data: UpdateCohortPayload
): Promise<{ cohort: CohortRecord }> {
  return authorizedCohortRequest<{ cohort: CohortRecord }>(`/cohorts/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  });
}

export async function deleteCohort(id: string): Promise<{ message: string; id: string }> {
  return authorizedCohortRequest<{ message: string; id: string }>(`/cohorts/${id}`, {
    method: 'DELETE',
  });
}
