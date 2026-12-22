import { createListenerHub } from '../measurement-core/listeners';
import type { EngineErrorPayload, PassiveObserver } from '../measurement-core/types';
import type { MeasurementStatus, Observation } from '../measurement-model/types';
import { createId } from '../shared/id';

export interface OnlineStatusObserverOptions {
  experimentId: string;
  pollIntervalMs?: number;
}

/**
 * N02 Navigator Online / Offline
 * 观察 navigator.onLine 与 online / offline 事件，记录状态与变化时间。
 * navigator.onLine 仅代表浏览器对连接状态的判断，不代表一定可以访问业务服务器。
 */
export const createOnlineStatusObserver = (options: OnlineStatusObserverOptions): PassiveObserver => {
  const { experimentId } = options;
  const pollIntervalMs = Math.max(1000, Math.floor(options.pollIntervalMs ?? 5000));
  const observationHub = createListenerHub<Observation>();
  const statusHub = createListenerHub<MeasurementStatus>();
  const errorHub = createListenerHub<EngineErrorPayload>();

  let status: MeasurementStatus = 'idle';
  let pollTimer: number | null = null;
  let lastKnownOnline = true;
  let onlineHandler: (() => void) | null = null;
  let offlineHandler: (() => void) | null = null;

  const setStatus = (next: MeasurementStatus): void => {
    if (status === next) return;
    status = next;
    statusHub.emit(next);
  };

  const emitError = (message: string, metadata?: Record<string, unknown>): void => {
    errorHub.emit({ message, timestamp: Date.now(), metadata });
  };

  const emitOnlineStatus = (event: 'initial' | 'online' | 'offline' | 'poll'): void => {
    const online = navigator.onLine;
    const timestamp = Date.now();
    lastKnownOnline = online;
    observationHub.emit({
      id: createId('o'),
      experimentId,
      methodId: 'N02',
      timestamp,
      type: 'online-status',
      data: {
        online,
        event,
        timestamp,
        note: 'navigator.onLine 仅表示浏览器连接状态，不代表业务服务器可达',
      },
    });
  };

  const start = (): void => {
    if (status === 'running' || status === 'initializing') return;
    setStatus('initializing');
    try {
      emitOnlineStatus('initial');
      onlineHandler = () => {
        emitOnlineStatus('online');
      };
      offlineHandler = () => {
        emitOnlineStatus('offline');
      };
      window.addEventListener('online', onlineHandler);
      window.addEventListener('offline', offlineHandler);
      pollTimer = window.setInterval(() => {
        if (navigator.onLine !== lastKnownOnline) {
          emitOnlineStatus('poll');
        }
      }, pollIntervalMs);
      setStatus('running');
    } catch (error) {
      setStatus('error');
      emitError(
        `Online / Offline 状态监听失败：${error instanceof Error ? error.message : String(error)}`,
      );
    }
  };

  const stop = (): void => {
    if (pollTimer !== null) {
      window.clearInterval(pollTimer);
      pollTimer = null;
    }
    if (onlineHandler) window.removeEventListener('online', onlineHandler);
    if (offlineHandler) window.removeEventListener('offline', offlineHandler);
    onlineHandler = null;
    offlineHandler = null;
    if (status === 'running' || status === 'initializing' || status === 'paused') {
      setStatus('stopped');
    }
  };

  return {
    id: 'N02',
    name: 'Navigator Online / Offline',
    start,
    stop,
    subscribe: observationHub.subscribe,
    onStatusChange: statusHub.subscribe,
    onError: errorHub.subscribe,
  };
};
