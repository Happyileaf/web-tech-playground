import { createListenerHub } from '../measurement-core/listeners';
import type { EngineErrorPayload, PassiveObserver } from '../measurement-core/types';
import type { MeasurementStatus, Observation } from '../measurement-model/types';
import { createId } from '../shared/id';
import { getNavigatorConnection } from './connection';

export interface NetworkInformationObserverOptions {
  experimentId: string;
  pollIntervalMs: number;
}

/**
 * N01 Network Information API
 * 读取 navigator.connection 估算信息，支持初始采集、change 事件与定期采样。
 * 浏览器不支持时记录 supported=false / status=unsupported，不将缺失值解释为数值 0。
 */
export const createNetworkInformationObserver = (
  options: NetworkInformationObserverOptions,
): PassiveObserver => {
  const { experimentId } = options;
  const pollIntervalMs = Math.max(1000, Math.floor(options.pollIntervalMs));
  const observationHub = createListenerHub<Observation>();
  const statusHub = createListenerHub<MeasurementStatus>();
  const errorHub = createListenerHub<EngineErrorPayload>();

  let status: MeasurementStatus = 'idle';
  let pollTimer: number | null = null;
  let changeHandler: (() => void) | null = null;

  const setStatus = (next: MeasurementStatus): void => {
    if (status === next) return;
    status = next;
    statusHub.emit(next);
  };

  const emitError = (message: string, metadata?: Record<string, unknown>): void => {
    errorHub.emit({ message, timestamp: Date.now(), metadata });
  };

  const emitNetworkInfo = (reason: 'initial' | 'change' | 'poll'): void => {
    const connection = getNavigatorConnection();
    const timestamp = Date.now();
    if (!connection) {
      observationHub.emit({
        id: createId('o'),
        experimentId,
        methodId: 'N01',
        timestamp,
        type: 'network-info',
        data: {
          supported: false,
          status: 'unsupported',
          effectiveType: null,
          downlink: null,
          rtt: null,
          saveData: null,
          connectionType: null,
          reason,
          timestamp,
          note: '当前浏览器不支持 Network Information API',
        },
      });
      return;
    }
    observationHub.emit({
      id: createId('o'),
      experimentId,
      methodId: 'N01',
      timestamp,
      type: 'network-info',
      data: {
        supported: true,
        status: 'supported',
        effectiveType: connection.effectiveType ?? null,
        downlink: typeof connection.downlink === 'number' ? connection.downlink : null,
        rtt: typeof connection.rtt === 'number' ? connection.rtt : null,
        saveData: typeof connection.saveData === 'boolean' ? connection.saveData : null,
        connectionType: connection.type ?? null,
        reason,
        timestamp,
        note: 'downlink / rtt 为浏览器估算值，不代表精确测量结果',
      },
    });
  };

  const start = (): void => {
    if (status === 'running' || status === 'initializing') return;
    setStatus('initializing');
    try {
      const connection = getNavigatorConnection();
      emitNetworkInfo('initial');
      if (connection?.addEventListener) {
        changeHandler = () => {
          emitNetworkInfo('change');
        };
        connection.addEventListener('change', changeHandler);
      }
      pollTimer = window.setInterval(() => {
        emitNetworkInfo('poll');
      }, pollIntervalMs);
      setStatus('running');
    } catch (error) {
      setStatus('error');
      emitError(
        `Network Information API 采集失败：${error instanceof Error ? error.message : String(error)}`,
      );
    }
  };

  const stop = (): void => {
    if (pollTimer !== null) {
      window.clearInterval(pollTimer);
      pollTimer = null;
    }
    const connection = getNavigatorConnection();
    if (connection?.removeEventListener && changeHandler) {
      connection.removeEventListener('change', changeHandler);
    }
    changeHandler = null;
    if (status === 'running' || status === 'initializing' || status === 'paused') {
      setStatus('stopped');
    }
  };

  return {
    id: 'N01',
    name: 'Network Information API',
    start,
    stop,
    subscribe: observationHub.subscribe,
    onStatusChange: statusHub.subscribe,
    onError: errorHub.subscribe,
  };
};
