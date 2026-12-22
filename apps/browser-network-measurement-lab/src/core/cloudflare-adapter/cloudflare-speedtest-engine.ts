import SpeedTest, {
  type ConfigOptions,
  type MeasurementSummary,
  type Results,
} from '@cloudflare/speedtest';
import { createListenerHub } from '../measurement-core/listeners';
import type { EngineErrorPayload, MeasurementEngine } from '../measurement-core/types';
import type {
  ExperimentConfig,
  Measurement,
  MeasurementMetric,
  MeasurementStatus,
  MeasurementUnit,
} from '../measurement-model/types';
import { createId } from '../shared/id';
import { bpsToMbps, roundMetric } from '../shared/metrics';

export interface CloudflareSpeedTestEngineOptions {
  experimentId: string;
  config: ExperimentConfig;
}

const CLOUDFLARE_SDK_VERSION = '1.17.0';

/**
 * 相比 SDK 默认方案（最大 250MB 下载）缩减后的测量计划，
 * 在保持延迟/下载/上传/阶梯探测结构的同时控制实验流量开销。
 */
const CLOUDFLARE_MEASUREMENT_PLAN: ConfigOptions['measurements'] = [
  { type: 'latency', numPackets: 1 },
  { type: 'download', bytes: 1e5, count: 1, bypassMinDuration: true },
  { type: 'latency', numPackets: 10 },
  { type: 'download', bytes: 1e5, count: 4 },
  { type: 'download', bytes: 1e6, count: 3 },
  { type: 'upload', bytes: 1e5, count: 3 },
  { type: 'upload', bytes: 1e6, count: 2 },
  { type: 'download', bytes: 5e6, count: 2 },
  { type: 'upload', bytes: 5e6, count: 2 },
];

type SpeedTestInstance = InstanceType<typeof SpeedTest>;
type RawResultsLike = Results['raw'];
type SummaryNumericKey = 'download' | 'upload' | 'latency' | 'jitter' | 'packetLoss';

const SUMMARY_METRIC_MAP: Array<{
  summaryKey: SummaryNumericKey;
  metric: MeasurementMetric;
  unit: MeasurementUnit;
  convert: (value: number) => number;
  digits: number;
}> = [
  { summaryKey: 'download', metric: 'download', unit: 'Mbps', convert: bpsToMbps, digits: 3 },
  { summaryKey: 'upload', metric: 'upload', unit: 'Mbps', convert: bpsToMbps, digits: 3 },
  { summaryKey: 'latency', metric: 'rtt', unit: 'ms', convert: (value) => value, digits: 2 },
  { summaryKey: 'jitter', metric: 'jitter', unit: 'ms', convert: (value) => value, digits: 2 },
  {
    summaryKey: 'packetLoss',
    metric: 'packetLoss',
    unit: '%',
    convert: (value) => value * 100,
    digits: 3,
  },
];

const clonePlain = (value: unknown): unknown => {
  try {
    return JSON.parse(JSON.stringify(value)) as unknown;
  } catch {
    return null;
  }
};

/**
 * C01 Cloudflare Speed Test 适配器
 * 将 @cloudflare/speedtest 封装为统一 MeasurementEngine，保留 SDK 原始汇总与原始结果。
 */
export const createCloudflareSpeedTestEngine = (
  options: CloudflareSpeedTestEngineOptions,
): MeasurementEngine => {
  const { experimentId, config } = options;
  const measurementHub = createListenerHub<Measurement>();
  const statusHub = createListenerHub<MeasurementStatus>();
  const errorHub = createListenerHub<EngineErrorPayload>();

  let status: MeasurementStatus = 'idle';
  let speedTest: SpeedTestInstance | null = null;
  let stopped = false;
  let loopToken = 0;
  let emittedLatencyPoints = 0;
  let emittedDownloadPoints = 0;
  let emittedUploadPoints = 0;
  const lastSummaryValues = new Map<string, number>();

  const setStatus = (next: MeasurementStatus): void => {
    if (status === next) return;
    status = next;
    statusHub.emit(next);
  };

  const emitError = (message: string, metadata?: Record<string, unknown>): void => {
    errorHub.emit({ message, timestamp: Date.now(), metadata });
  };

  const emitMeasurement = (
    draft: Omit<Measurement, 'id' | 'experimentId' | 'methodId' | 'timestamp'> & {
      timestamp?: number;
    },
  ): void => {
    measurementHub.emit({
      id: createId('m'),
      experimentId,
      methodId: 'C01',
      timestamp: draft.timestamp ?? Date.now(),
      metric: draft.metric,
      value: draft.value,
      unit: draft.unit,
      duration: draft.duration,
      bytesTransferred: draft.bytesTransferred,
      metadata: draft.metadata,
    });
  };

  const emitSummary = (
    summary: MeasurementSummary,
    kind: 'cloudflare-summary' | 'cloudflare-final',
    forceAll: boolean,
    rawResults?: RawResultsLike,
  ): void => {
    for (const mapping of SUMMARY_METRIC_MAP) {
      const rawValue = summary[mapping.summaryKey];
      if (typeof rawValue !== 'number' || !Number.isFinite(rawValue)) continue;
      const previous = lastSummaryValues.get(mapping.summaryKey);
      if (!forceAll && previous === rawValue) continue;
      lastSummaryValues.set(mapping.summaryKey, rawValue);
      emitMeasurement({
        metric: mapping.metric,
        value: roundMetric(mapping.convert(rawValue), mapping.digits),
        unit: mapping.unit,
        metadata: {
          kind,
          source: 'third-party',
          summaryKey: mapping.summaryKey,
          rawValue,
          rawSummary: clonePlain(summary),
          rawResults: rawResults ? clonePlain(rawResults) : undefined,
          sdkVersion: CLOUDFLARE_SDK_VERSION,
          sdkConfig: {
            measurements: CLOUDFLARE_MEASUREMENT_PLAN,
            abortTestDuration: config.cloudflareTestDurationMs,
            logAimApiUrl: null,
          },
          testDurationMs: config.cloudflareTestDurationMs,
          edge: 'https://speed.cloudflare.com',
          note: '结果受 Cloudflare Edge 节点与网络路径影响，不等同于访问业务服务器的速度',
        },
      });
    }
  };

  const handleResultsChange = (instance: SpeedTestInstance, changedType: string): void => {
    if (stopped || status !== 'running') return;
    const results = instance.results;

    const latencyPoints = results.getUnloadedLatencyPoints();
    for (let index = emittedLatencyPoints; index < latencyPoints.length; index += 1) {
      const value = latencyPoints[index];
      if (!Number.isFinite(value)) continue;
      emitMeasurement({
        metric: 'rtt',
        value: roundMetric(value, 2),
        unit: 'ms',
        duration: roundMetric(value, 2),
        metadata: {
          kind: 'cloudflare-latency-point',
          source: 'third-party',
          pointIndex: index,
          sdkVersion: CLOUDFLARE_SDK_VERSION,
          edge: 'https://speed.cloudflare.com',
        },
      });
    }
    emittedLatencyPoints = latencyPoints.length;

    const downloadPoints = results.getDownloadBandwidthPoints();
    for (let index = emittedDownloadPoints; index < downloadPoints.length; index += 1) {
      const point = downloadPoints[index];
      emitMeasurement({
        metric: 'download',
        value: roundMetric(bpsToMbps(point.bps), 3),
        unit: 'Mbps',
        duration: roundMetric(point.duration, 2),
        bytesTransferred: point.transferSize,
        timestamp: point.measTime instanceof Date ? point.measTime.getTime() : Date.now(),
        metadata: {
          kind: 'cloudflare-point',
          source: 'third-party',
          pointIndex: index,
          payloadBytes: point.bytes,
          rawBps: point.bps,
          ping: point.ping,
          serverTime: point.serverTime,
          transferSize: point.transferSize,
          sdkVersion: CLOUDFLARE_SDK_VERSION,
          edge: 'https://speed.cloudflare.com',
        },
      });
    }
    emittedDownloadPoints = downloadPoints.length;

    const uploadPoints = results.getUploadBandwidthPoints();
    for (let index = emittedUploadPoints; index < uploadPoints.length; index += 1) {
      const point = uploadPoints[index];
      emitMeasurement({
        metric: 'upload',
        value: roundMetric(bpsToMbps(point.bps), 3),
        unit: 'Mbps',
        duration: roundMetric(point.duration, 2),
        bytesTransferred: point.transferSize,
        timestamp: point.measTime instanceof Date ? point.measTime.getTime() : Date.now(),
        metadata: {
          kind: 'cloudflare-point',
          source: 'third-party',
          pointIndex: index,
          payloadBytes: point.bytes,
          rawBps: point.bps,
          ping: point.ping,
          serverTime: point.serverTime,
          transferSize: point.transferSize,
          sdkVersion: CLOUDFLARE_SDK_VERSION,
          edge: 'https://speed.cloudflare.com',
        },
      });
    }
    emittedUploadPoints = uploadPoints.length;

    if (
      changedType === 'download' ||
      changedType === 'upload' ||
      changedType === 'latency' ||
      changedType === 'latencyUnderLoad'
    ) {
      emitSummary(results.getSummary(), 'cloudflare-summary', false);
    }
  };

  const start = async (): Promise<void> => {
    if (status === 'running' || status === 'initializing') return;
    if (status === 'paused') {
      resume();
      return;
    }

    stopped = false;
    loopToken += 1;
    const token = loopToken;
    emittedLatencyPoints = 0;
    emittedDownloadPoints = 0;
    emittedUploadPoints = 0;
    lastSummaryValues.clear();
    setStatus('initializing');

    try {
      await Promise.resolve();
      if (stopped || token !== loopToken) return;

      const instance = new SpeedTest({
        autoStart: false,
        logAimApiUrl: null,
        logMeasurementApiUrl: null,
        abortTestDuration: Math.max(5000, config.cloudflareTestDurationMs),
        measurements: CLOUDFLARE_MEASUREMENT_PLAN,
        measureDownloadLoadedLatency: true,
        measureUploadLoadedLatency: true,
      });
      speedTest = instance;

      instance.onResultsChange = (payload) => {
        if (stopped || token !== loopToken) return;
        handleResultsChange(instance, payload.type);
      };
      instance.onFinish = (results) => {
        if (stopped || token !== loopToken) return;
        emitSummary(results.getSummary(), 'cloudflare-final', true, results.raw);
        setStatus('completed');
      };
      instance.onError = (message, httpStatus) => {
        if (stopped || token !== loopToken) return;
        emitError(`Cloudflare Speed Test 错误：${message}`, {
          httpStatus: httpStatus ?? null,
          sdkVersion: CLOUDFLARE_SDK_VERSION,
          edge: 'https://speed.cloudflare.com',
        });
      };

      setStatus('running');
      instance.play();
    } catch (error) {
      speedTest = null;
      setStatus('error');
      emitError(
        `Cloudflare Speed Test 启动失败：${error instanceof Error ? error.message : String(error)}`,
        { sdkVersion: CLOUDFLARE_SDK_VERSION },
      );
    }
  };

  const pause = (): void => {
    if (status !== 'running' && status !== 'initializing') return;
    speedTest?.pause();
    setStatus('paused');
  };

  const resume = (): void => {
    if (status !== 'paused') return;
    setStatus('running');
    speedTest?.play();
  };

  const stop = (): void => {
    if (status === 'idle' || status === 'completed' || status === 'stopped' || status === 'error') {
      return;
    }
    stopped = true;
    loopToken += 1;
    speedTest?.pause();
    speedTest = null;
    setStatus('stopped');
  };

  return {
    id: 'C01',
    name: 'Cloudflare Speed Test',
    start,
    pause,
    resume,
    stop,
    onMeasurement: measurementHub.subscribe,
    onStatusChange: statusHub.subscribe,
    onError: errorHub.subscribe,
  };
};
