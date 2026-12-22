import type {
  Measurement,
  MeasurementStatus,
  Observation,
} from '../measurement-model/types';

export interface EngineErrorPayload {
  message: string;
  timestamp: number;
  metadata?: Record<string, unknown>;
}

export interface MeasurementEngine {
  readonly id: string;
  readonly name: string;
  start(): Promise<void>;
  pause(): void;
  resume(): void;
  stop(): void;
  onMeasurement(callback: (record: Measurement) => void): () => void;
  onStatusChange(callback: (status: MeasurementStatus) => void): () => void;
  onError(callback: (error: EngineErrorPayload) => void): () => void;
}

export interface PassiveObserver {
  readonly id: string;
  readonly name: string;
  start(): void;
  stop(): void;
  subscribe(callback: (record: Observation) => void): () => void;
  onStatusChange(callback: (status: MeasurementStatus) => void): () => void;
  onError(callback: (error: EngineErrorPayload) => void): () => void;
}
