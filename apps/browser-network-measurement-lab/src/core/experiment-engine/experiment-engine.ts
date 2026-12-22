import { createHttpDownloadEngine } from '../active-measurement/http-download-engine';
import { createHttpRttEngine } from '../active-measurement/http-rtt-engine';
import { createHttpUploadEngine } from '../active-measurement/http-upload-engine';
import { createCloudflareSpeedTestEngine } from '../cloudflare-adapter/cloudflare-speedtest-engine';
import type { MeasurementEngine, PassiveObserver } from '../measurement-core/types';
import { METHOD_MAP } from '../measurement-model/methods';
import type {
  Experiment,
  ExperimentError,
  ExperimentStatus,
  Measurement,
  MeasurementStatus,
  Observation,
} from '../measurement-model/types';
import { createNetworkInformationObserver } from '../native-network-api/network-information-observer';
import { createOnlineStatusObserver } from '../native-network-api/online-status-observer';
import { createFetchXhrObserver } from '../passive-measurement/fetch-xhr-observer';
import { createResourceTimingObserver } from '../passive-measurement/resource-timing-observer';
import { createUploadMonitorObserver } from '../passive-measurement/upload-monitor-observer';
import { createId } from '../shared/id';

export interface ExperimentEngineCallbacks {
  onMeasurement: (record: Measurement) => void;
  onObservation: (record: Observation) => void;
  onError: (record: ExperimentError) => void;
  onMethodStatus: (methodId: string, status: MeasurementStatus) => void;
  onExperimentStatus: (status: ExperimentStatus, endTime?: number) => void;
}

export interface ExperimentEngine {
  start: (experiment: Experiment) => Promise<void>;
  pause: () => void;
  resume: () => void;
  stop: () => void;
  isActive: () => boolean;
}

interface PausableSleep {
  remainingMs: number;
  startedAt: number;
  timer: number | null;
  resolve: () => void;
}

const createEngineInstance = (experiment: Experiment, methodId: string): MeasurementEngine | null => {
  const options = { experimentId: experiment.id, config: experiment.config };
  switch (methodId) {
    case 'A01':
      return createHttpDownloadEngine(options);
    case 'A02':
      return createHttpUploadEngine(options);
    case 'A03':
      return createHttpRttEngine(options);
    case 'C01':
      return createCloudflareSpeedTestEngine(options);
    default:
      return null;
  }
};

const createObserverInstance = (experiment: Experiment, methodId: string): PassiveObserver | null => {
  switch (methodId) {
    case 'P01':
      return createResourceTimingObserver({ experimentId: experiment.id });
    case 'P02':
      return createFetchXhrObserver({ experimentId: experiment.id });
    case 'P03':
      return createUploadMonitorObserver({ experimentId: experiment.id, config: experiment.config });
    case 'N01':
      return createNetworkInformationObserver({
        experimentId: experiment.id,
        pollIntervalMs: experiment.config.networkInfoPollIntervalMs,
      });
    case 'N02':
      return createOnlineStatusObserver({
        experimentId: experiment.id,
        pollIntervalMs: experiment.config.networkInfoPollIntervalMs,
      });
    default:
      return null;
  }
};

/**
 * 实验调度引擎
 * 负责按执行模式（独立 / 顺序 / 并行）组织测量引擎与观察器，处理暂停、恢复、停止与超时收尾。
 */
export const createExperimentEngine = (
  callbacks: ExperimentEngineCallbacks,
): ExperimentEngine => {
  const activeEngines = new Map<string, MeasurementEngine>();
  const activeObservers = new Map<string, PassiveObserver>();
  const methodStatuses = new Map<string, MeasurementStatus>();
  const completionResolvers = new Map<string, Array<(outcome: 'completed' | 'error') => void>>();
  const sleeps = new Set<PausableSleep>();
  const pausedTrafficObservers = new Set<string>();

  let experimentStatus: ExperimentStatus = 'pending';
  let paused = false;
  let stopped = false;
  let finalized = false;

  const finishSleep = (item: PausableSleep): void => {
    sleeps.delete(item);
    item.resolve();
  };

  const scheduleSleep = (item: PausableSleep): void => {
    if (stopped) {
      finishSleep(item);
      return;
    }
    if (paused) return;
    item.startedAt = performance.now();
    item.timer = window.setTimeout(() => {
      item.timer = null;
      finishSleep(item);
    }, Math.max(0, item.remainingMs));
  };

  const sleep = (ms: number): Promise<void> =>
    new Promise<void>((resolve) => {
      if (stopped || ms <= 0) {
        resolve();
        return;
      }
      const item: PausableSleep = {
        remainingMs: ms,
        startedAt: performance.now(),
        timer: null,
        resolve,
      };
      sleeps.add(item);
      scheduleSleep(item);
    });

  const pauseSleeps = (): void => {
    for (const item of sleeps) {
      if (item.timer !== null) {
        window.clearTimeout(item.timer);
        item.timer = null;
        item.remainingMs = Math.max(0, item.remainingMs - (performance.now() - item.startedAt));
      }
    }
  };

  const resumeSleeps = (): void => {
    for (const item of sleeps) {
      if (item.timer === null) scheduleSleep(item);
    }
  };

  const cancelAllSleeps = (): void => {
    for (const item of [...sleeps]) {
      if (item.timer !== null) {
        window.clearTimeout(item.timer);
        item.timer = null;
      }
      finishSleep(item);
    }
  };

  const updateMethodStatus = (methodId: string, next: MeasurementStatus): void => {
    if (methodStatuses.get(methodId) === next) return;
    methodStatuses.set(methodId, next);
    callbacks.onMethodStatus(methodId, next);
    if (next === 'completed' || next === 'error') {
      const resolvers = completionResolvers.get(methodId);
      if (resolvers) {
        completionResolvers.delete(methodId);
        for (const resolve of resolvers) {
          resolve(next === 'error' ? 'error' : 'completed');
        }
      }
    }
  };

  const waitForMethodCompletion = (methodId: string): Promise<'completed' | 'error'> =>
    new Promise((resolve) => {
      const list = completionResolvers.get(methodId) ?? [];
      list.push(resolve);
      completionResolvers.set(methodId, list);
    });

  const attachEngine = (experiment: Experiment, methodId: string): MeasurementEngine | null => {
    const engine = createEngineInstance(experiment, methodId);
    if (!engine) return null;
    activeEngines.set(methodId, engine);
    engine.onMeasurement((record) => {
      callbacks.onMeasurement(record);
    });
    engine.onStatusChange((status) => {
      updateMethodStatus(methodId, status);
    });
    engine.onError((error) => {
      callbacks.onError({
        id: createId('e'),
        experimentId: experiment.id,
        methodId,
        timestamp: error.timestamp,
        message: error.message,
        metadata: error.metadata,
      });
    });
    return engine;
  };

  const attachObserver = (experiment: Experiment, methodId: string): PassiveObserver | null => {
    const observer = createObserverInstance(experiment, methodId);
    if (!observer) return null;
    activeObservers.set(methodId, observer);
    observer.subscribe((record) => {
      callbacks.onObservation(record);
    });
    observer.onStatusChange((status) => {
      updateMethodStatus(methodId, status);
    });
    observer.onError((error) => {
      callbacks.onError({
        id: createId('e'),
        experimentId: experiment.id,
        methodId,
        timestamp: error.timestamp,
        message: error.message,
        metadata: error.metadata,
      });
    });
    return observer;
  };

  const startMethod = async (experiment: Experiment, methodId: string): Promise<void> => {
    const definition = METHOD_MAP[methodId];
    if (!definition) return;
    if (definition.kind === 'engine') {
      const engine = activeEngines.get(methodId) ?? attachEngine(experiment, methodId);
      if (engine) await engine.start();
      return;
    }
    const observer = activeObservers.get(methodId) ?? attachObserver(experiment, methodId);
    if (observer) observer.start();
  };

  const stopMethod = (methodId: string, markCompleted: boolean): void => {
    const engine = activeEngines.get(methodId);
    if (engine) engine.stop();
    const observer = activeObservers.get(methodId);
    if (observer) observer.stop();
    if (markCompleted) {
      updateMethodStatus(methodId, 'completed');
    }
  };

  const finalize = (nextStatus: ExperimentStatus): void => {
    if (finalized) return;
    finalized = true;
    stopped = true;
    cancelAllSleeps();
    const statusesBeforeStop = new Map(methodStatuses);
    for (const engine of activeEngines.values()) engine.stop();
    for (const observer of activeObservers.values()) observer.stop();
    activeEngines.clear();
    activeObservers.clear();
    if (nextStatus === 'completed') {
      for (const [methodId, statusBefore] of statusesBeforeStop) {
        if (
          statusBefore === 'running' ||
          statusBefore === 'paused' ||
          statusBefore === 'initializing'
        ) {
          updateMethodStatus(methodId, 'completed');
        }
      }
    }
    experimentStatus = nextStatus;
    callbacks.onExperimentStatus(nextStatus, Date.now());
  };

  const start = async (experiment: Experiment): Promise<void> => {
    activeEngines.clear();
    activeObservers.clear();
    methodStatuses.clear();
    completionResolvers.clear();
    pausedTrafficObservers.clear();
    sleeps.clear();
    paused = false;
    stopped = false;
    finalized = false;
    experimentStatus = 'running';
    callbacks.onExperimentStatus('running');

    const config = experiment.config;
    const definitions = config.selectedMethodIds
      .map((methodId) => METHOD_MAP[methodId])
      .filter((definition): definition is NonNullable<typeof definition> => Boolean(definition));

    if (definitions.length === 0) {
      finalize('failed');
      return;
    }

    if (config.executionMode === 'independent') {
      const methodId = config.independentMethodId ?? definitions[0].id;
      const definition = METHOD_MAP[methodId];
      if (!definition) {
        finalize('failed');
        return;
      }
      updateMethodStatus(methodId, 'idle');
      await startMethod(experiment, methodId);

      if (definition.kind === 'engine') {
        const outcome = await Promise.race([
          sleep(config.durationMs).then(() => 'timeout' as const),
          waitForMethodCompletion(methodId),
        ]);
        if (finalized) return;
        finalize(outcome === 'error' ? 'failed' : 'completed');
      } else {
        await sleep(config.durationMs);
        if (finalized) return;
        finalize('completed');
      }
      return;
    }

    const observerIds = definitions
      .filter((definition) => definition.kind === 'observer' && definition.id !== 'P03')
      .map((definition) => definition.id);
    const activeIds = definitions
      .filter((definition) => definition.kind === 'engine')
      .map((definition) => definition.id);
    const businessSimulationEnabled = definitions.some((definition) => definition.id === 'P03');

    for (const methodId of observerIds) {
      updateMethodStatus(methodId, 'idle');
      void startMethod(experiment, methodId);
    }

    if (config.executionMode === 'parallel') {
      for (const methodId of activeIds) {
        if (stopped || finalized) return;
        updateMethodStatus(methodId, 'idle');
        await startMethod(experiment, methodId);
      }
      if (businessSimulationEnabled) {
        updateMethodStatus('P03', 'idle');
        await startMethod(experiment, 'P03');
      }
      await sleep(config.durationMs);
      if (finalized) return;
      finalize('completed');
      return;
    }

    // 顺序执行：主动测速与业务上传模拟按顺序占用时间片，其余被动/原生观察器全程运行
    const schedule = [
      ...activeIds,
      ...(businessSimulationEnabled ? ['P03'] : []),
    ];
    if (schedule.length === 0) {
      await sleep(config.durationMs);
      if (finalized) return;
      finalize('completed');
      return;
    }

    const slotMs = config.durationMs / schedule.length;
    for (const methodId of schedule) {
      if (stopped || finalized) return;
      updateMethodStatus(methodId, 'idle');
      await startMethod(experiment, methodId);
      await sleep(slotMs);
      if (stopped || finalized) return;
      const currentStatus = methodStatuses.get(methodId);
      if (currentStatus !== 'completed' && currentStatus !== 'error') {
        stopMethod(methodId, true);
      }
    }
    if (finalized) return;
    finalize('completed');
  };

  const pause = (): void => {
    if (experimentStatus !== 'running' || paused || finalized) return;
    paused = true;
    pauseSleeps();
    for (const engine of activeEngines.values()) engine.pause();
    for (const [methodId, observer] of activeObservers) {
      if (methodId === 'P03' && methodStatuses.get(methodId) === 'running') {
        observer.stop();
        pausedTrafficObservers.add(methodId);
        updateMethodStatus(methodId, 'paused');
      }
    }
    experimentStatus = 'paused';
    callbacks.onExperimentStatus('paused');
  };

  const resume = (): void => {
    if (experimentStatus !== 'paused' || finalized) return;
    paused = false;
    experimentStatus = 'running';
    callbacks.onExperimentStatus('running');
    resumeSleeps();
    for (const engine of activeEngines.values()) engine.resume();
    for (const methodId of pausedTrafficObservers) {
      const observer = activeObservers.get(methodId);
      if (observer) {
        updateMethodStatus(methodId, 'idle');
        observer.start();
      }
    }
    pausedTrafficObservers.clear();
  };

  const stop = (): void => {
    if (experimentStatus !== 'running' && experimentStatus !== 'paused') return;
    finalize('stopped');
  };

  const isActive = (): boolean => experimentStatus === 'running' || experimentStatus === 'paused';

  return { start, pause, resume, stop, isActive };
};
