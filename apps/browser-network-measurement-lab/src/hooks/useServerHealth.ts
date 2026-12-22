import { useEffect, useState } from 'react';
import { buildApiUrl } from '../core/shared/url';

export interface ServerHealthState {
  status: 'checking' | 'online' | 'offline';
  region?: string;
  version?: string;
  timestamp?: number;
  error?: string;
}

export const useServerHealth = (
  serverBaseUrl: string,
  intervalMs = 5000,
): ServerHealthState => {
  const [state, setState] = useState<ServerHealthState>({ status: 'checking' });

  useEffect(() => {
    let cancelled = false;

    const check = async (): Promise<void> => {
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 3000);
      try {
        const response = await fetch(buildApiUrl(serverBaseUrl, '/api/health'), {
          cache: 'no-store',
          signal: controller.signal,
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = (await response.json()) as {
          region?: string;
          version?: string;
          timestamp?: number;
        };
        if (!cancelled) {
          setState({
            status: 'online',
            region: data.region,
            version: data.version,
            timestamp: data.timestamp,
          });
        }
      } catch (error) {
        if (!cancelled) {
          setState({
            status: 'offline',
            error: error instanceof Error ? error.message : String(error),
          });
        }
      } finally {
        window.clearTimeout(timeoutId);
      }
    };

    void check();
    const timer = window.setInterval(() => {
      void check();
    }, intervalMs);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [serverBaseUrl, intervalMs]);

  return state;
};
