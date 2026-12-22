import { create } from 'zustand';
import {
  cloneDefaultExperimentConfig,
  sanitizeExperimentConfig,
} from '../core/experiment-engine/experiment-config';
import {
  createExperimentEngine,
  type ExperimentEngine,
} from '../core/experiment-engine/experiment-engine';
import type {
  Experiment,
  ExperimentConfig,
  ExperimentError,
  ExperimentStatus,
  Measurement,
  MeasurementStatus,
  Observation,
} from '../core/measurement-model/types';
import { collectExperimentEnvironment } from '../core/shared/environment';
import { createId } from '../core/shared/id';
import { bnmlLogError, bnmlLogWarn } from '../core/shared/logger';
import {
  addExperimentError,
  addMeasurement,
  addObservation,
  deleteExperimentById,
  listExperiments,
  saveExperiment,
} from '../core/storage/repository';

export interface ExperimentStoreState {
  initialized: boolean;
  experiment: Experiment | null;
  experimentStatus: ExperimentStatus | 'idle';
  methodStatuses: Record<string, MeasurementStatus>;
  measurements: Measurement[];
  observations: Observation[];
  errors: ExperimentError[];
  history: Experiment[];
  draftConfig: ExperimentConfig;
  initialize: () => Promise<void>;
  updateDraftConfig: (patch: Partial<ExperimentConfig>) => void;
  resetDraftConfig: () => void;
  startExperiment: (overrideConfig?: ExperimentConfig) => Promise<void>;
  pauseExperiment: () => void;
  resumeExperiment: () => void;
  stopExperiment: () => void;
  resetCurrentData: () => void;
  refreshHistory: () => Promise<void>;
  deleteHistoryExperiment: (experimentId: string) => Promise<void>;
}

let runner: ExperimentEngine | null = null;
let writeQueue: Promise<void> = Promise.resolve();

const enqueueWrite = (task: () => Promise<void>): void => {
  writeQueue = writeQueue
    .then(task)
    .catch((error) => {
      bnmlLogError('storage', error);
    });
};

export const useExperimentStore = create<ExperimentStoreState>((set, get) => ({
  initialized: false,
  experiment: null,
  experimentStatus: 'idle',
  methodStatuses: {},
  measurements: [],
  observations: [],
  errors: [],
  history: [],
  draftConfig: cloneDefaultExperimentConfig(),

  initialize: async () => {
    if (get().initialized) return;
    try {
      const history = await listExperiments();
      set({ history, initialized: true });
    } catch (error) {
      bnmlLogError('initialize', error);
      set({ initialized: true });
    }
  },

  updateDraftConfig: (patch) => {
    set((state) => ({
      draftConfig: { ...state.draftConfig, ...patch },
    }));
  },

  resetDraftConfig: () => {
    set({ draftConfig: cloneDefaultExperimentConfig() });
  },

  startExperiment: async (overrideConfig) => {
    if (runner?.isActive()) {
      bnmlLogWarn('experiment', '当前已有实验正在运行');
      return;
    }

    const baseConfig = overrideConfig ?? get().draftConfig;
    const config = sanitizeExperimentConfig(baseConfig);
    if (config.selectedMethodIds.length === 0) {
      bnmlLogWarn('experiment', '请至少选择一种测量方法');
      return;
    }

    const experiment: Experiment = {
      id: createId('exp'),
      name: config.name,
      startTime: Date.now(),
      status: 'running',
      executionMode: config.executionMode,
      config,
      environment: collectExperimentEnvironment(),
    };

    runner?.stop();
    runner = createExperimentEngine({
      onMeasurement: (record) => {
        set((state) => ({ measurements: [...state.measurements, record] }));
        enqueueWrite(() => addMeasurement(record));
      },
      onObservation: (record) => {
        set((state) => ({ observations: [...state.observations, record] }));
        enqueueWrite(() => addObservation(record));
      },
      onError: (record) => {
        set((state) => ({ errors: [...state.errors, record] }));
        enqueueWrite(() => addExperimentError(record));
      },
      onMethodStatus: (methodId, status) => {
        set((state) => ({
          methodStatuses: { ...state.methodStatuses, [methodId]: status },
        }));
      },
      onExperimentStatus: (status, endTime) => {
        const activeExperiment = get().experiment;
        if (!activeExperiment || activeExperiment.id !== experiment.id) return;
        const updatedExperiment: Experiment = {
          ...activeExperiment,
          status,
          endTime: endTime ?? activeExperiment.endTime,
        };
        set({ experiment: updatedExperiment, experimentStatus: status });
        enqueueWrite(() => saveExperiment(updatedExperiment));
        if (status !== 'running' && status !== 'paused') {
          enqueueWrite(async () => {
            const history = await listExperiments();
            set({ history });
          });
        }
      },
    });

    const initialStatuses: Record<string, MeasurementStatus> = {};
    for (const methodId of config.selectedMethodIds) {
      initialStatuses[methodId] = 'idle';
    }

    set({
      experiment,
      experimentStatus: 'running',
      draftConfig: config,
      methodStatuses: initialStatuses,
      measurements: [],
      observations: [],
      errors: [],
    });
    enqueueWrite(() => saveExperiment(experiment));

    try {
      await runner.start(experiment);
    } catch (error) {
      bnmlLogError('startExperiment', error);
    }
  },

  pauseExperiment: () => {
    runner?.pause();
  },

  resumeExperiment: () => {
    runner?.resume();
  },

  stopExperiment: () => {
    runner?.stop();
  },

  resetCurrentData: () => {
    const activeRunner = runner;
    runner = null;
    activeRunner?.stop();
    set({
      experiment: null,
      experimentStatus: 'idle',
      methodStatuses: {},
      measurements: [],
      observations: [],
      errors: [],
    });
  },

  refreshHistory: async () => {
    try {
      const history = await listExperiments();
      set({ history });
    } catch (error) {
      bnmlLogError('refreshHistory', error);
    }
  },

  deleteHistoryExperiment: async (experimentId) => {
    try {
      await deleteExperimentById(experimentId);
      await get().refreshHistory();
    } catch (error) {
      bnmlLogError('deleteHistoryExperiment', error);
    }
  },
}));
