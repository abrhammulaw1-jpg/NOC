import { useEffect, useRef } from 'react';
import type { UserBundle } from './types.ts';

// Strictly in-memory token store (never localStorage or sessionStorage)
let memoryAccessToken: string | null = null;
let memoryRefreshToken: string | null = null;

export function setAuthTokens(accessToken: string | null, refreshToken: string | null): void {
  memoryAccessToken = accessToken;
  memoryRefreshToken = refreshToken;
}

export function getAccessToken(): string | null {
  return memoryAccessToken;
}

export function clearAuthTokens(): void {
  memoryAccessToken = null;
  memoryRefreshToken = null;
}

async function tryRefreshTokens(): Promise<boolean> {
  if (!memoryRefreshToken) return false;
  try {
    const res = await fetch('/api/v1/auth/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: memoryRefreshToken }),
    });
    if (!res.ok) {
      clearAuthTokens();
      return false;
    }
    const data = (await res.json()) as { accessToken: string; refreshToken: string };
    setAuthTokens(data.accessToken, data.refreshToken);
    return true;
  } catch {
    clearAuthTokens();
    return false;
  }
}

export class ApiError extends Error {
  status: number;
  code?: string;
  provider?: string;
  missingEnvVars?: string[];

  constructor(
    message: string,
    status: number,
    code?: string,
    provider?: string,
    missingEnvVars?: string[]
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.provider = provider;
    this.missingEnvVars = missingEnvVars;
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
  retryOn401 = true
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body && typeof options.body === 'string') {
    headers.set('Content-Type', 'application/json');
  }
  if (memoryAccessToken) {
    headers.set('Authorization', `Bearer ${memoryAccessToken}`);
  }

  const res = await fetch(`/api/v1${path}`, {
    ...options,
    headers,
  });

  if (res.status === 401 && retryOn401 && memoryRefreshToken) {
    const refreshed = await tryRefreshTokens();
    if (refreshed) {
      return apiRequest<T>(path, options, false);
    }
  }

  if (!res.ok) {
    const errBody = (await res.json().catch(() => ({}))) as {
      error?: string;
      code?: string;
      provider?: string;
      missingEnvVars?: string[];
    };
    throw new ApiError(
      errBody.error || `Request failed (${res.status})`,
      res.status,
      errBody.code,
      errBody.provider,
      errBody.missingEnvVars
    );
  }

  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('text/csv')) {
    return (await res.text()) as unknown as T;
  }
  return (await res.json()) as T;
}

export type RealtimeStatus = 'connecting' | 'connected' | 'reconnecting' | 'offline';

export function useNocRealtime(
  user: UserBundle | null,
  onEvent: (event: { type: string; payload: Record<string, unknown> }) => void,
  onStatusChange?: (status: RealtimeStatus) => void
): void {
  const callbackRef = useRef(onEvent);
  const statusRef = useRef(onStatusChange);
  callbackRef.current = onEvent;
  statusRef.current = onStatusChange;

  useEffect(() => {
    let closed = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;

    const notifyStatus = (s: RealtimeStatus) => {
      statusRef.current?.(s);
    };

    const connect = () => {
      if (closed) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        notifyStatus('offline');
        reconnectTimer = window.setTimeout(connect, 4000);
        return;
      }

      notifyStatus('connecting');
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const tokenQuery = memoryAccessToken ? `?token=${encodeURIComponent(memoryAccessToken)}` : '';
      ws = new WebSocket(`${proto}//${window.location.host}/ws${tokenQuery}`);

      ws.onopen = () => {
        if (!closed) notifyStatus('connected');
      };

      ws.onmessage = (evt) => {
        try {
          const parsed = JSON.parse(evt.data) as { type: string; payload: Record<string, unknown> };
          callbackRef.current(parsed);
        } catch {
          // ignore malformed messages
        }
      };

      ws.onerror = () => {
        if (!closed) {
          notifyStatus(typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'reconnecting');
        }
      };

      ws.onclose = () => {
        if (!closed) {
          notifyStatus(typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'reconnecting');
          reconnectTimer = window.setTimeout(connect, 3500);
        }
      };
    };

    const handleOnline = () => {
      if (!closed) {
        if (reconnectTimer) window.clearTimeout(reconnectTimer);
        connect();
      }
    };
    const handleOffline = () => {
      if (!closed) notifyStatus('offline');
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    connect();

    return () => {
      closed = true;
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (ws) ws.close();
    };
  }, [user?.id]);
}
