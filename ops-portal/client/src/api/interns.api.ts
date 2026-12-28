import {
  ACCESS_TOKEN_KEY,
  API_BASE_URL,
  ApiError,
  parseJsonResponse,
  REFRESH_TOKEN_KEY,
  refreshRequest,
  UserRole,
} from './auth.api';

export type InternStatus = 'active' | 'inactive' | 'completed' | 'dropped';

export interface InternUserSummary {
  id: string;
  _id: string;
  name: string;
  email: string;
  role: UserRole;
}

export interface InternRecord {
  id: string;
  user: InternUserSummary;
  cohort: string;
  domain: string;
  status: InternStatus;
  createdAt: string;
  updatedAt: string;
}

export interface CreateInternPayload {
  name: string;
  email: string;
  password?: string;
  domain: string;
  cohort?: string;
  status?: InternStatus;
}

export interface UpdateInternPayload {
  name?: string;
  domain?: string;
  cohort?: string;
  status?: InternStatus;
}

async function authorizedRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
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

export async function getInterns(
  search?: string,
  status?: InternStatus | ''
): Promise<{ interns: InternRecord[]; total: number }> {
  const params = new URLSearchParams();
  if (search && search.trim()) {
    params.set('search', search.trim());
  }
  if (status) {
    params.set('status', status);
  }

  const query = params.toString();
  return authorizedRequest<{ interns: InternRecord[]; total: number }>(
    `/interns${query ? `?${query}` : ''}`
  );
}

export async function getMyInternProfile(): Promise<{ intern: InternRecord }> {
  return authorizedRequest<{ intern: InternRecord }>('/interns/me');
}

export async function createIntern(
  data: CreateInternPayload
): Promise<{ intern: InternRecord }> {
  return authorizedRequest<{ intern: InternRecord }>('/interns', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function updateIntern(
  id: string,
  data: UpdateInternPayload
): Promise<{ intern: InternRecord }> {
  return authorizedRequest<{ intern: InternRecord }>(`/interns/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  });
}

export async function deleteIntern(id: string): Promise<{ message: string; id: string }> {
  return authorizedRequest<{ message: string; id: string }>(`/interns/${id}`, {
    method: 'DELETE',
  });
}
