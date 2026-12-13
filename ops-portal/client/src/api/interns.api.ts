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
  cohortId?: {
    id: string;
    name: string;
  } | null;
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
  cohortId?: string;
  status?: InternStatus;
}

export interface UpdateInternPayload {
  name?: string;
  domain?: string;
  cohort?: string;
  cohortId?: string;
  status?: InternStatus;
}

export interface PaginationMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface CsvImportErrorRow {
  row: number;
  email: string;
  reason: string;
}

export interface CsvImportReport {
  summary: {
    totalRows: number;
    importedCount: number;
    failedCount: number;
  };
  imported: InternRecord[];
  errors: CsvImportErrorRow[];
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

export async function getInterns(params?: {
  search?: string;
  status?: InternStatus | '';
  cohort?: string;
  domain?: string;
  page?: number;
  limit?: number;
}): Promise<{ interns: InternRecord[]; total: number; pagination: PaginationMeta }> {
  const query = new URLSearchParams();
  if (params?.search?.trim()) {
    query.set('search', params.search.trim());
  }
  if (params?.status) {
    query.set('status', params.status);
  }
  if (params?.cohort?.trim()) {
    query.set('cohort', params.cohort.trim());
  }
  if (params?.domain?.trim()) {
    query.set('domain', params.domain.trim());
  }
  if (params?.page) {
    query.set('page', String(params.page));
  }
  if (params?.limit) {
    query.set('limit', String(params.limit));
  }

  const qs = query.toString();
  return authorizedRequest<{
    interns: InternRecord[];
    total: number;
    pagination: PaginationMeta;
  }>(`/interns${qs ? `?${qs}` : ''}`);
}

export async function importInternsCsv(
  file: File,
  cohortId?: string
): Promise<CsvImportReport> {
  const formData = new FormData();
  formData.append('file', file);
  if (cohortId) {
    formData.append('cohortId', cohortId);
  }

  const accessToken = localStorage.getItem(ACCESS_TOKEN_KEY);
  const response = await fetch(`${API_BASE_URL}/interns/import`, {
    method: 'POST',
    headers: {
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
    body: formData,
  });

  return parseJsonResponse<CsvImportReport>(response);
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
