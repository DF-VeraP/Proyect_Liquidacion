const API_BASE = import.meta.env.VITE_API_URL || '/api';

export function getStoredToken(): string | null {
  return localStorage.getItem('liq_token');
}

export function setStoredToken(token: string | null) {
  if (token) {
    localStorage.setItem('liq_token', token);
  } else {
    localStorage.removeItem('liq_token');
  }
}

export async function apiRequest<T = any>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err: any = new Error(data.error || 'Error en la solicitud');
    err.status = res.status;
    err.code = data.code;
    err.blocked = data.blocked;
    throw err;
  }

  return data as T;
}
