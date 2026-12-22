import { createId } from '../shared/id';
import type { MeasurementEngine, EngineErrorPayload } from '../measurement-core/types';
import { createListenerHub } from '../measurement-core/listeners';
import type {
  Measurement,
  MeasurementStatus,
} from '../measurement-model/types';

export type MeasurementDraft = Omit<
  Measurement,
  'id' | 'experimentId' | 'methodId' | 'timestamp'
> & { timestamp?: number };

export interface EngineErrorDraft {
  message: string;
  timestamp?: number;
  metadata?: Record<string, unknown>;
}

export interface TimedRunContext {
  isStopped: () => boolean;
  isPaused: () => boolean;
  registerAbortHandler: (handler: () => void) => () => void;
  emitMeasurement: (draft: MeasurementDraft) => void;
  emitError: (draft: EngineErrorDraft) => void;
}

export interface TimedEngineHooks {
  id: string;
  name: string;
  experimentId: string;
  gapMs: number | ((runDurationMs: number) => number);
  /** 连续失败达到该次数后引擎进入 error 状态；Infinity 表示永不因失败退出 */
  fatalFailureThreshold: number;
  runOnce: (context: TimedRunContext) => Promise<void>;
}

/**
 * 为主动测量引擎提供统一的启动、暂停、恢复、停止与错误处理生命周期。
 * 各引擎只需实现单次测量逻辑 runOnce。
 */
export const createTimedMeasurementEngine = (hooks: TimedEngineHooks): MeasurementEngine => {
  const measurementHub = createListenerHub<Measurement>();
  const statusHub = createListenerHub<MeasurementStatus>();
  const errorHub = createListenerHub<EngineErrorPayload>();

  let status: MeasurementStatus = 'idle';
  let paused = false;
  let stopped = false;
  let loopToken = 0;
  let gapTimer: ReturnType<typeof setTimeout> | null = null;
  let gapResolver: (() => void) | null = null;
  let resumeResolvers: Array<() => void> = [];
  const abortHandlers = new Set<() => void>();

  const setStatus = (next: MeasurementStatus): void => {
    if (status === next) return;
    status = next;
    statusHub.emit(next);
  };

  const emitMeasurement = (draft: MeasurementDraft): void => {
    measurementHub.emit({
      id: createId('m'),
      experimentId: hooks.experimentId,
      methodId: hooks.id,
      timestamp: draft.timestamp ?? Date.now(),
      metric: draft.metric,
      value: draft.value,
      unit: draft.unit,
      duration: draft.duration,
      bytesTransferred: draft.bytesTransferred,
      metadata: draft.metadata,
    });
  };

  const emitError = (draft: EngineErrorDraft): void => {
    errorHub.emit({
      message: draft.message,
      timestamp: draft.timestamp ?? Date.now(),
      metadata: draft.metadata,
    });
  };

  const runAbortHandlers = (): void => {
    for (const handler of [...abortHandlers]) {
      try {
        handler();
      } catch {
        // 忽略单个中止回调中的异常
      }
    }
  };

  const wakeGap = (): void => {
    if (gapTimer !== null) {
      clearTimeout(gapTimer);
      gapTimer = null;
    }
    const resolver = gapResolver;
    gapResolver = null;
    resolver?.();
  };

  const wakeResumeWaiters = (): void => {
    const waiters = resumeResolvers;
    resumeResolvers = [];
    for (const resolve of waiters) resolve();
  };

  const sleepGap = (ms: number): Promise<void> =>
    new Promise<void>((resolve) => {
      if (stopped || paused || ms <= 0) {
        resolve();
        return;
      }
      gapResolver = resolve;
      gapTimer = setTimeout(() => {
        gapTimer = null;
        gapResolver = null;
        resolve();
      }, ms);
    });

  const waitWhilePaused = (): Promise<void> =>
    new Promise<void>((resolve) => {
      if (!paused || stopped) {
        resolve();
        return;
      }
      resumeResolvers.push(resolve);
    });

  const context: TimedRunContext = {
    isStopped: () => stopped,
    isPaused: () => paused,
    registerAbortHandler: (handler) => {
      abortHandlers.add(handler);
      return () => {
        abortHandlers.delete(handler);
      };
    },
    emitMeasurement,
    emitError,
  };

  const runLoop = async (token: number): Promise<void> => {
    let consecutiveFailures = 0;
    while (!stopped && token === loopToken) {
      if (paused) {
        await waitWhilePaused();
        continue;
      }

      const runStartedAt = performance.now();
      try {
        await hooks.runOnce(context);
        consecutiveFailures = 0;
      } catch (error) {
        if (stopped || paused || token !== loopToken) continue;
        consecutiveFailures += 1;
        const message = error instanceof Error ? error.message : String(error);
        emitError({
          message,
          metadata: { consecutiveFailures, methodId: hooks.id },
        });
        if (consecutiveFailures >= hooks.fatalFailureThreshold) {
          setStatus('error');
          return;
        }
      }

      if (stopped || token !== loopToken) break;
      if (paused) continue;

      const gap =
        typeof hooks.gapMs === 'function'
          ? hooks.gapMs(performance.now() - runStartedAt)
          : hooks.gapMs;
      await sleepGap(Math.max(0, gap));
    }
  };

  const start = async (): Promise<void> => {
    if (status === 'running' || status === 'initializing') return;
    if (status === 'paused') {
      resume();
      return;
    }
    stopped = false;
    paused = false;
    loopToken += 1;
    const token = loopToken;
    setStatus('initializing');
    await Promise.resolve();
    if (stopped || token !== loopToken) return;
    setStatus('running');
    void runLoop(token);
  };

  const pause = (): void => {
    if (status !== 'running' && status !== 'initializing') return;
    paused = true;
    runAbortHandlers();
    wakeGap();
    setStatus('paused');
  };

  const resume = (): void => {
    if (status !== 'paused') return;
    paused = false;
    setStatus('running');
    wakeResumeWaiters();
  };

  const stop = (): void => {
    if (status === 'idle' || status === 'completed' || status === 'stopped' || status === 'error') {
      return;
    }
    stopped = true;
    paused = false;
    loopToken += 1;
    runAbortHandlers();
    wakeGap();
    wakeResumeWaiters();
    setStatus('stopped');
  };

  return {
    id: hooks.id,
    name: hooks.name,
    start,
    pause,
    resume,
    stop,
    onMeasurement: measurementHub.subscribe,
    onStatusChange: statusHub.subscribe,
    onError: errorHub.subscribe,
  };
};
