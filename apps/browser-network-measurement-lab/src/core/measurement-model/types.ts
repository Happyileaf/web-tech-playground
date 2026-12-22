export type ExperimentStatus =
  | 'pending'
  | 'running'
  | 'paused'
  | 'completed'
  | 'stopped'
  | 'failed';

export type ExecutionMode = 'independent' | 'sequential' | 'parallel';

export type MeasurementMetric = 'download' | 'upload' | 'rtt' | 'jitter' | 'packetLoss';

export type MeasurementUnit = 'Mbps' | 'ms' | '%';

export type ObservationType =
  | 'resource'
  | 'request'
  | 'upload'
  | 'network-info'
  | 'online-status';

export type MeasurementStatus =
  | 'idle'
  | 'initializing'
  | 'running'
  | 'paused'
  | 'completed'
  | 'stopped'
  | 'error';

export type MethodCategory = 'active' | 'passive' | 'native' | 'third-party';

export type DataSemantic =
  | 'active-throughput'
  | 'active-latency'
  | 'business-resource'
  | 'business-request'
  | 'business-upload'
  | 'browser-estimate'
  | 'browser-connectivity'
  | 'third-party-throughput';

export interface NetworkConnectionSnapshot {
  effectiveType?: string | null;
  downlink?: number | null;
  rtt?: number | null;
  saveData?: boolean | null;
}

export interface ExperimentEnvironment {
  userAgent: string;
  browser?: string;
  operatingSystem?: string;
  connection?: NetworkConnectionSnapshot;
  online: boolean;
  timestamp: number;
}

export interface ExperimentConfig {
  name: string;
  executionMode: ExecutionMode;
  /** 参与本次实验的全部方法编号 */
  selectedMethodIds: string[];
  /** 独立执行模式下唯一运行的方法编号 */
  independentMethodId: string | null;
  /** 实验总持续时间（ms） */
  durationMs: number;
  /** 测速服务端地址，空字符串表示使用当前站点（开发环境经 Vite 代理） */
  serverBaseUrl: string;
  downloadSizeBytes: number;
  uploadSizeBytes: number;
  rttIntervalMs: number;
  samplingIntervalMs: number;
  businessUploadIntervalMs: number;
  stallThresholdMs: number;
  useWebmBlob: boolean;
  enableCloudflare: boolean;
  cloudflareTestDurationMs: number;
  enableBusinessSimulation: boolean;
  networkInfoPollIntervalMs: number;
  metadata?: Record<string, unknown>;
}

export interface Experiment {
  id: string;
  name: string;
  startTime: number;
  endTime?: number;
  status: ExperimentStatus;
  executionMode: ExecutionMode;
  config: ExperimentConfig;
  environment: ExperimentEnvironment;
}

export interface Measurement {
  id: string;
  experimentId: string;
  methodId: string;
  timestamp: number;
  metric: MeasurementMetric;
  value: number;
  unit: MeasurementUnit;
  duration?: number;
  bytesTransferred?: number;
  metadata?: Record<string, unknown>;
}

export interface Observation {
  id: string;
  experimentId: string;
  methodId: string;
  timestamp: number;
  type: ObservationType;
  data: Record<string, unknown>;
}

export interface ExperimentError {
  id: string;
  experimentId: string;
  methodId: string;
  timestamp: number;
  message: string;
  metadata?: Record<string, unknown>;
}
