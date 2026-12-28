import {
  ACCESS_TOKEN_KEY,
  API_BASE_URL,
  ApiError,
  parseJsonResponse,
  REFRESH_TOKEN_KEY,
  refreshRequest,
} from './auth.api';

export interface CertificateRecord {
  id?: string;
  code: string;
  holderName: string;
  domain: string;
  cohortName: string;
  issuedAt: string;
}

export interface MyCertificateResponse {
  issued: boolean;
  certificate: CertificateRecord | null;
  progress: {
    approvedCount: number;
    requiredCount: number;
  };
}

export type VerifyCertificateResponse =
  | { valid: true; certificate: CertificateRecord }
  | { valid: false; message: string };

async function authorizedCertRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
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

export async function verifyCertificate(code: string): Promise<VerifyCertificateResponse> {
  const response = await fetch(
    `${API_BASE_URL}/certificates/verify/${encodeURIComponent(code.trim())}`
  );
  const data = (await response.json().catch(() => ({}))) as VerifyCertificateResponse;
  if (response.status === 404) {
    return { valid: false, message: 'Certificate not found' };
  }
  if (!response.ok) {
    throw new ApiError(response.status, 'Failed to verify certificate.');
  }
  return data;
}

export async function getMyCertificate(): Promise<MyCertificateResponse> {
  return authorizedCertRequest<MyCertificateResponse>('/certificates/me');
}

export async function listCertificates(): Promise<{
  certificates: CertificateRecord[];
  total: number;
}> {
  return authorizedCertRequest('/certificates');
}

export async function downloadCertificatePdf(code: string): Promise<void> {
  const accessToken = localStorage.getItem(ACCESS_TOKEN_KEY);
  const response = await fetch(`${API_BASE_URL}/certificates/${encodeURIComponent(code)}/pdf`, {
    headers: {
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
  });

  if (!response.ok) {
    throw new ApiError(response.status, 'Failed to download certificate PDF.');
  }

  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', `zalvantic-certificate-${code}.pdf`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
