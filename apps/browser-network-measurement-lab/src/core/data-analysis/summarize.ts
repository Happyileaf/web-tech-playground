import {
  METHOD_DEFINITIONS,
  getMethodDefinition,
} from '../measurement-model/methods';
import type {
  DataSemantic,
  Experiment,
  ExperimentError,
  Measurement,
  MeasurementMetric,
  MeasurementStatus,
  MeasurementUnit,
  MethodCategory,
  Observation,
} from '../measurement-model/types';
import { computeFailureRatePercent, computeNumericStats, type NumericStats } from './statistics';

export interface MethodSnapshotStats {
  download?: NumericStats | null;
  upload?: NumericStats | null;
  rtt?: NumericStats | null;
  jitter?: NumericStats | null;
  packetLoss?: NumericStats | null;
  failureRatePercent?: number | null;
  requestDuration?: NumericStats | null;
  resourceThroughput?: NumericStats | null;
  uploadSpeed?: NumericStats | null;
  totalResourceCount?: number;
  businessResourceCount?: number;
  completedUploads?: number;
  failedUploads?: number;
  stallDetected?: boolean;
  currentlyStalled?: boolean;
  totalStallMs?: number | null;
  supported?: boolean;
  effectiveType?: string | null;
  downlink?: number | null;
  networkRtt?: number | null;
  saveData?: boolean | null;
  online?: boolean | null;
}

export interface MethodSnapshot {
  methodId: string;
  name: string;
  category: MethodCategory;
  categoryLabel: string;
  semantic: DataSemantic;
  semanticLabel: string;
  status: MeasurementStatus;
  sampleCount: number;
  errorCount: number;
  lastUpdatedAt: number | null;
  downloadMbps: number | null;
  uploadMbps: number | null;
  rttMs: number | null;
  jitterMs: number | null;
  packetLossPercent: number | null;
  annotations: {
    download?: string;
    upload?: string;
    rtt?: string;
    jitter?: string;
    packetLoss?: string;
    status?: string;
  };
  stats: MethodSnapshotStats;
}

export interface BuildSnapshotsParams {
  methodIds?: string[];
  measurements: Measurement[];
  observations: Observation[];
  errors: ExperimentError[];
  statuses?: Record<string, MeasurementStatus>;
}

const asNumber = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

const asBoolean = (value: unknown): boolean | null =>
  typeof value === 'boolean' ? value : null;

const asString = (value: unknown): string | null =>
  typeof value === 'string' ? value : null;

const valuesOf = (records: Measurement[]): number[] => records.map((record) => record.value);

const latestOf = <T>(records: T[]): T | null =>
  records.length > 0 ? records[records.length - 1] : null;

export const buildMethodSnapshots = (params: BuildSnapshotsParams): MethodSnapshot[] => {
  const { measurements, observations, errors, statuses } = params;
  const methodIds = params.methodIds ?? METHOD_DEFINITIONS.map((definition) => definition.id);

  return methodIds.map((methodId) => {
    const definition = getMethodDefinition(methodId);
    if (!definition) {
      return {
        methodId,
        name: methodId,
        category: 'active',
        categoryLabel: '未知',
        semantic: 'active-throughput',
        semanticLabel: '未知来源',
        status: statuses?.[methodId] ?? 'idle',
        sampleCount: 0,
        errorCount: 0,
        lastUpdatedAt: null,
        downloadMbps: null,
        uploadMbps: null,
        rttMs: null,
        jitterMs: null,
        packetLossPercent: null,
        annotations: {},
        stats: {},
      };
    }

    const snapshot: MethodSnapshot = {
      methodId,
      name: definition.name,
      category: definition.category,
      categoryLabel: definition.categoryLabel,
      semantic: definition.semantic,
      semanticLabel: definition.semanticLabel,
      status: statuses?.[methodId] ?? 'idle',
      sampleCount: 0,
      errorCount: errors.filter((error) => error.methodId === methodId).length,
      lastUpdatedAt: null,
      downloadMbps: null,
      uploadMbps: null,
      rttMs: null,
      jitterMs: null,
      packetLossPercent: null,
      annotations: {},
      stats: {},
    };

    if (definition.kind === 'engine') {
      const methodMeasurements = measurements.filter((record) => record.methodId === methodId);
      snapshot.sampleCount = methodMeasurements.length;
      snapshot.lastUpdatedAt = latestOf(methodMeasurements)?.timestamp ?? null;

      const byMetric = (metric: MeasurementMetric): Measurement[] =>
        methodMeasurements.filter((record) => record.metric === metric);

      const downloadRecords = byMetric('download');
      const uploadRecords = byMetric('upload');
      const rttRecords = byMetric('rtt');
      const jitterRecords = byMetric('jitter');
      const packetLossRecords = byMetric('packetLoss');

      snapshot.downloadMbps = latestOf(downloadRecords)?.value ?? null;
      snapshot.uploadMbps = latestOf(uploadRecords)?.value ?? null;
      snapshot.rttMs = latestOf(rttRecords)?.value ?? null;
      snapshot.jitterMs = latestOf(jitterRecords)?.value ?? null;
      snapshot.packetLossPercent = latestOf(packetLossRecords)?.value ?? null;

      snapshot.stats.download = computeNumericStats(valuesOf(downloadRecords));
      snapshot.stats.upload = computeNumericStats(valuesOf(uploadRecords));
      snapshot.stats.rtt = computeNumericStats(valuesOf(rttRecords));
      snapshot.stats.jitter = computeNumericStats(valuesOf(jitterRecords));
      snapshot.stats.packetLoss = computeNumericStats(valuesOf(packetLossRecords));

      if (methodId === 'A03') {
        snapshot.stats.failureRatePercent = computeFailureRatePercent(
          snapshot.errorCount,
          rttRecords.length,
        );
        if (jitterRecords.length === 0 && rttRecords.length >= 2) {
          const diffs: number[] = [];
          for (let index = 1; index < rttRecords.length; index += 1) {
            diffs.push(Math.abs(rttRecords[index].value - rttRecords[index - 1].value));
          }
          snapshot.stats.jitter = computeNumericStats(diffs);
          snapshot.jitterMs = diffs.length > 0 ? diffs[diffs.length - 1] : null;
        }
        snapshot.annotations.rtt = 'HTTP RTT（非 ICMP Ping）';
      }

      if (methodId === 'C01') {
        snapshot.annotations.download = 'Cloudflare Edge';
        snapshot.annotations.upload = 'Cloudflare Edge';
        snapshot.annotations.rtt = 'Cloudflare Edge';
      }

      return snapshot;
    }

    // 被动观测与浏览器原生 API
    const methodObservations = observations.filter((record) => record.methodId === methodId);
    snapshot.sampleCount = methodObservations.length;
    snapshot.lastUpdatedAt = latestOf(methodObservations)?.timestamp ?? null;

    if (methodId === 'P01') {
      const businessResources = methodObservations.filter(
        (record) => record.type === 'resource' && record.data.isInternalEndpoint !== true,
      );
      const throughputValues = businessResources
        .map((record) => asNumber(record.data.throughputMbps))
        .filter((value): value is number => value !== null && value > 0);
      snapshot.stats.resourceThroughput = computeNumericStats(throughputValues);
      snapshot.stats.totalResourceCount = methodObservations.length;
      snapshot.stats.businessResourceCount = businessResources.length;
      snapshot.downloadMbps =
        throughputValues.length > 0 ? throughputValues[throughputValues.length - 1] : null;
      snapshot.annotations.download =
        businessResources.length > 0 ? '业务资源吞吐' : '暂无业务资源请求';
      snapshot.annotations.status = `资源 ${businessResources.length} 条`;
      return snapshot;
    }

    if (methodId === 'P02') {
      const businessRequests = methodObservations.filter(
        (record) => record.type === 'request' && record.data.isInternalEndpoint !== true,
      );
      const durations = businessRequests
        .map((record) => asNumber(record.data.durationMs))
        .filter((value): value is number => value !== null);
      const durationStats = computeNumericStats(durations);
      snapshot.stats.requestDuration = durationStats;
      snapshot.rttMs = durationStats?.mean ?? null;
      const failures = businessRequests.filter((record) => record.data.success === false).length;
      snapshot.stats.failureRatePercent = computeFailureRatePercent(
        failures,
        businessRequests.length - failures,
      );
      snapshot.annotations.rtt = '请求平均耗时（非 RTT）';
      snapshot.annotations.status =
        businessRequests.length > 0
          ? `业务请求 ${businessRequests.length} 条`
          : '暂无业务请求';
      return snapshot;
    }

    if (methodId === 'P03') {
      const uploadObservations = methodObservations.filter((record) => record.type === 'upload');
      const progressSpeeds = uploadObservations
        .filter((record) => record.data.phase === 'progress' && record.data.stalled !== true)
        .map((record) => asNumber(record.data.speedMbps))
        .filter((value): value is number => value !== null && value > 0);
      snapshot.stats.uploadSpeed = computeNumericStats(progressSpeeds);
      const latest = latestOf(uploadObservations);
      snapshot.uploadMbps = latest ? asNumber(latest.data.speedMbps) : null;
      const completed = uploadObservations.filter((record) => record.data.phase === 'completed');
      const failed = uploadObservations.filter((record) => record.data.phase === 'failed');
      snapshot.stats.completedUploads = completed.length;
      snapshot.stats.failedUploads = failed.length;
      snapshot.stats.stallDetected = uploadObservations.some(
        (record) => record.data.stalled === true,
      );
      snapshot.stats.currentlyStalled = latest ? latest.data.stalled === true : false;
      const latestCompleted = latestOf(completed);
      snapshot.stats.totalStallMs = latestCompleted
        ? asNumber(latestCompleted.data.totalStallMs)
        : null;
      snapshot.annotations.upload = '业务上传速度';
      snapshot.annotations.status = latest
        ? snapshot.stats.currentlyStalled
          ? '上传停滞中'
          : `已完成 ${completed.length} 次`
        : undefined;
      return snapshot;
    }

    if (methodId === 'N01') {
      const latest = latestOf(methodObservations);
      if (latest) {
        const supported = latest.data.supported !== false;
        snapshot.stats.supported = supported;
        snapshot.stats.effectiveType = asString(latest.data.effectiveType);
        snapshot.stats.downlink = supported ? asNumber(latest.data.downlink) : null;
        snapshot.stats.networkRtt = supported ? asNumber(latest.data.rtt) : null;
        snapshot.stats.saveData = supported ? asBoolean(latest.data.saveData) : null;
        snapshot.downloadMbps = snapshot.stats.downlink ?? null;
        snapshot.rttMs = snapshot.stats.networkRtt ?? null;
        snapshot.annotations.download = supported ? '估算下行带宽' : '浏览器不支持';
        snapshot.annotations.rtt = supported ? '估算 RTT' : '浏览器不支持';
        snapshot.annotations.status = supported ? undefined : 'unsupported';
      }
      return snapshot;
    }

    if (methodId === 'N02') {
      const latest = latestOf(methodObservations);
      if (latest) {
        const online = asBoolean(latest.data.online);
        snapshot.stats.online = online;
        snapshot.annotations.status = online === null ? undefined : online ? '在线' : '离线';
      }
      return snapshot;
    }

    return snapshot;
  });
};

export const deriveStatusesFromRecords = (
  methodIds: string[],
  measurements: Measurement[],
  observations: Observation[],
  errors: ExperimentError[],
): Record<string, MeasurementStatus> => {
  const statuses: Record<string, MeasurementStatus> = {};
  for (const methodId of methodIds) {
    const hasMeasurements = measurements.some((record) => record.methodId === methodId);
    const hasObservations = observations.some((record) => record.methodId === methodId);
    const hasErrors = errors.some((record) => record.methodId === methodId);
    statuses[methodId] =
      hasMeasurements || hasObservations ? 'completed' : hasErrors ? 'error' : 'idle';
  }
  return statuses;
};

export interface TimeSeriesPoint {
  timestamp: number;
  value: number;
}

export interface TimeSeriesSeries {
  id: string;
  name: string;
  semantic: string;
  sourceType: 'measurement' | 'derived-observation';
  unit: MeasurementUnit;
  data: TimeSeriesPoint[];
}

const SUMMARY_KINDS = new Set(['summary', 'cloudflare-summary', 'cloudflare-final']);

const isSummaryMeasurement = (record: Measurement): boolean =>
  SUMMARY_KINDS.has(String(record.metadata?.kind ?? ''));

const sortPoints = (points: TimeSeriesPoint[]): TimeSeriesPoint[] =>
  [...points].sort((a, b) => a.timestamp - b.timestamp);

/**
 * 构建统一时间序列。
 * 除统一 Measurement 记录外，还会把 N01 估算值、P01 业务资源吞吐、P03 业务上传速度派生为独立序列，
 * 并通过名称与 semantic 明确标注数据来源语义。
 */
export const buildTimeSeries = (
  metric: MeasurementMetric,
  measurements: Measurement[],
  observations: Observation[],
): TimeSeriesSeries[] => {
  const seriesList: TimeSeriesSeries[] = [];
  const matchingMeasurements = measurements.filter((record) => record.metric === metric);
  const methodIds = Array.from(new Set(matchingMeasurements.map((record) => record.methodId)));

  for (const methodId of methodIds) {
    const methodRecords = matchingMeasurements.filter((record) => record.methodId === methodId);
    const nonSummary = methodRecords.filter((record) => !isSummaryMeasurement(record));
    const selectedRecords = nonSummary.length > 0 ? nonSummary : methodRecords;
    if (selectedRecords.length === 0) continue;
    const definition = getMethodDefinition(methodId);
    const unit = selectedRecords[0].unit;
    const semantic = definition?.semanticLabel ?? '未知来源';
    seriesList.push({
      id: `${methodId}-${metric}`,
      name: `${methodId} ${definition?.name ?? methodId}（${semantic}）`,
      semantic,
      sourceType: 'measurement',
      unit,
      data: sortPoints(
        selectedRecords.map((record) => ({ timestamp: record.timestamp, value: record.value })),
      ),
    });
  }

  if (metric === 'download') {
    const n01Points = observations
      .filter(
        (record) =>
          record.methodId === 'N01' &&
          record.type === 'network-info' &&
          record.data.supported !== false,
      )
      .map((record) => ({
        timestamp: asNumber(record.data.timestamp) ?? record.timestamp,
        value: asNumber(record.data.downlink),
      }))
      .filter((point): point is TimeSeriesPoint => point.value !== null);
    if (n01Points.length > 0) {
      seriesList.push({
        id: 'N01-estimated-downlink',
        name: 'N01 Network Information API（浏览器估算下行带宽）',
        semantic: '浏览器估算',
        sourceType: 'derived-observation',
        unit: 'Mbps',
        data: sortPoints(n01Points),
      });
    }

    const p01Points = observations
      .filter(
        (record) =>
          record.methodId === 'P01' &&
          record.type === 'resource' &&
          record.data.isInternalEndpoint !== true,
      )
      .map((record) => ({
        timestamp: record.timestamp,
        value: asNumber(record.data.throughputMbps),
      }))
      .filter((point): point is TimeSeriesPoint => point.value !== null && point.value > 0);
    if (p01Points.length > 0) {
      seriesList.push({
        id: 'P01-resource-throughput',
        name: 'P01 Resource Timing（业务资源观测吞吐）',
        semantic: '业务观测（资源加载）',
        sourceType: 'derived-observation',
        unit: 'Mbps',
        data: sortPoints(p01Points),
      });
    }
  }

  if (metric === 'rtt') {
    const n01Points = observations
      .filter(
        (record) =>
          record.methodId === 'N01' &&
          record.type === 'network-info' &&
          record.data.supported !== false,
      )
      .map((record) => ({
        timestamp: asNumber(record.data.timestamp) ?? record.timestamp,
        value: asNumber(record.data.rtt),
      }))
      .filter((point): point is TimeSeriesPoint => point.value !== null);
    if (n01Points.length > 0) {
      seriesList.push({
        id: 'N01-estimated-rtt',
        name: 'N01 Network Information API（浏览器估算 RTT）',
        semantic: '浏览器估算',
        sourceType: 'derived-observation',
        unit: 'ms',
        data: sortPoints(n01Points),
      });
    }
  }

  if (metric === 'upload') {
    const p03Points = observations
      .filter(
        (record) =>
          record.methodId === 'P03' &&
          record.type === 'upload' &&
          (record.data.phase === 'progress' || record.data.phase === 'completed'),
      )
      .map((record) => ({
        timestamp: record.timestamp,
        value: asNumber(record.data.speedMbps),
      }))
      .filter((point): point is TimeSeriesPoint => point.value !== null);
    if (p03Points.length > 0) {
      seriesList.push({
        id: 'P03-upload-speed',
        name: 'P03 上传过程监控（业务上传观测速度）',
        semantic: '业务观测（上传过程）',
        sourceType: 'derived-observation',
        unit: 'Mbps',
        data: sortPoints(p03Points),
      });
    }
  }

  return seriesList;
};

export interface ReportInsight {
  label: string;
  detail: string;
}

const formatValue = (value: number | null | undefined, digits = 2): string => {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return value.toFixed(digits);
};

const percentDiffText = (base: number, target: number): string => {
  if (base <= 0) return '—';
  const diff = ((target - base) / base) * 100;
  const sign = diff >= 0 ? '+' : '';
  return `${sign}${diff.toFixed(1)}%`;
};

const EXECUTION_MODE_LABELS: Record<Experiment['executionMode'], string> = {
  independent: '独立执行',
  sequential: '顺序执行',
  parallel: '并行执行',
};

export const buildReportInsights = (params: {
  experiment: Experiment;
  snapshots: MethodSnapshot[];
  errors: ExperimentError[];
}): { differences: ReportInsight[]; conclusions: string[] } => {
  const { experiment, snapshots, errors } = params;
  const snapshotMap = new Map(snapshots.map((snapshot) => [snapshot.methodId, snapshot]));
  const differences: ReportInsight[] = [];

  const a01 = snapshotMap.get('A01');
  const a02 = snapshotMap.get('A02');
  const a03 = snapshotMap.get('A03');
  const c01 = snapshotMap.get('C01');
  const p01 = snapshotMap.get('P01');
  const p02 = snapshotMap.get('P02');
  const p03 = snapshotMap.get('P03');
  const n01 = snapshotMap.get('N01');

  const a01DownloadMean = a01?.stats.download?.mean ?? null;
  const c01Download = c01?.downloadMbps ?? null;
  if (a01DownloadMean !== null && c01Download !== null) {
    differences.push({
      label: 'HTTP 主动下载 vs Cloudflare 下载',
      detail: `HTTP 主动测速平均下载 ${formatValue(a01DownloadMean)} Mbps，Cloudflare 汇总值 ${formatValue(c01Download)} Mbps（相对差异 ${percentDiffText(a01DownloadMean, c01Download)}）。两者测速服务器与网络路径不同，差异不能直接视为测量误差。`,
    });
  }

  const n01Downlink = n01?.stats.downlink ?? null;
  if (a01DownloadMean !== null && n01Downlink !== null) {
    differences.push({
      label: 'Network Information API 估算下行 vs 主动下载实测',
      detail: `浏览器估算 downlink ${formatValue(n01Downlink)} Mbps，HTTP 主动下载平均 ${formatValue(a01DownloadMean)} Mbps（相对差异 ${percentDiffText(a01DownloadMean, n01Downlink)}）。估算值反映浏览器对连接类型的推断，不应与实测吞吐直接等同。`,
    });
  }

  const a03RttMean = a03?.stats.rtt?.mean ?? null;
  const n01Rtt = n01?.stats.networkRtt ?? null;
  if (a03RttMean !== null && n01Rtt !== null) {
    differences.push({
      label: 'Network Information API 估算 RTT vs HTTP RTT',
      detail: `浏览器估算 RTT ${formatValue(n01Rtt)} ms，HTTP 主动 RTT 平均 ${formatValue(a03RttMean)} ms（相对差异 ${percentDiffText(a03RttMean, n01Rtt)}）。HTTP RTT 还包含连接复用、服务端处理与浏览器调度影响。`,
    });
  }

  const a02UploadMean = a02?.stats.upload?.mean ?? null;
  const p03Upload = p03?.uploadMbps ?? null;
  if (a02UploadMean !== null && p03Upload !== null) {
    differences.push({
      label: 'HTTP 主动上传 vs 业务上传观测',
      detail: `HTTP 主动上传平均 ${formatValue(a02UploadMean)} Mbps，上传过程监控最近速度 ${formatValue(p03Upload)} Mbps（相对差异 ${percentDiffText(a02UploadMean, p03Upload)}）。业务上传包含文件类型、大小与业务接口处理差异。`,
    });
  }

  const p01Throughput = p01?.stats.resourceThroughput?.mean ?? null;
  if (a01DownloadMean !== null && p01Throughput !== null) {
    differences.push({
      label: 'Resource Timing 业务资源吞吐 vs 主动下载实测',
      detail: `Resource Timing 业务资源平均吞吐 ${formatValue(p01Throughput)} Mbps，HTTP 主动下载平均 ${formatValue(a01DownloadMean)} Mbps。资源加载还包含 DNS、TCP、TLS 建连与响应头开销，且受资源大小与缓存影响。`,
    });
  }

  const p02Duration = p02?.stats.requestDuration?.mean ?? null;
  if (a03RttMean !== null && p02Duration !== null) {
    differences.push({
      label: 'Fetch / XHR 请求耗时 vs HTTP RTT',
      detail: `业务请求平均耗时 ${formatValue(p02Duration)} ms，HTTP 主动 RTT 平均 ${formatValue(a03RttMean)} ms。请求耗时包含服务端处理与浏览器调度，不能直接当作网络 RTT。`,
    });
  }

  const conclusions: string[] = [];
  const durationSec = experiment.endTime
    ? Math.max(0, (experiment.endTime - experiment.startTime) / 1000).toFixed(1)
    : '—';
  conclusions.push(
    `实验「${experiment.name}」采用${EXECUTION_MODE_LABELS[experiment.executionMode]}模式，持续 ${durationSec} 秒，参与方法：${experiment.config.selectedMethodIds.join('、') || '无'}。`,
  );

  for (const methodId of experiment.config.selectedMethodIds) {
    const snapshot = snapshotMap.get(methodId);
    if (!snapshot) continue;
    const parts: string[] = [];
    if (snapshot.downloadMbps !== null) {
      parts.push(`下载 ${formatValue(snapshot.downloadMbps)} Mbps`);
    }
    if (snapshot.uploadMbps !== null) {
      parts.push(`上传 ${formatValue(snapshot.uploadMbps)} Mbps`);
    }
    if (snapshot.rttMs !== null) {
      parts.push(`RTT/延迟 ${formatValue(snapshot.rttMs)} ms`);
    }
    if (snapshot.jitterMs !== null) {
      parts.push(`抖动 ${formatValue(snapshot.jitterMs)} ms`);
    }
    if (snapshot.packetLossPercent !== null) {
      parts.push(`丢包 ${formatValue(snapshot.packetLossPercent)} %`);
    }
    if (snapshot.stats.failureRatePercent !== null && snapshot.stats.failureRatePercent !== undefined) {
      parts.push(`失败率 ${formatValue(snapshot.stats.failureRatePercent)}%`);
    }
    if (snapshot.stats.online !== null && snapshot.stats.online !== undefined) {
      parts.push(snapshot.stats.online ? '浏览器在线' : '浏览器离线');
    }
    if (snapshot.stats.supported === false) {
      parts.push('浏览器不支持 Network Information API');
    }
    if (snapshot.stats.effectiveType) {
      parts.push(`effectiveType=${snapshot.stats.effectiveType}`);
    }
    if (snapshot.sampleCount === 0 && snapshot.errorCount === 0) {
      parts.push('未采集到有效数据');
    }
    conclusions.push(
      `${snapshot.methodId} ${snapshot.name}：${parts.join('，') || '无量化指标'}（${snapshot.semanticLabel}）。`,
    );
  }

  if (errors.length > 0) {
    const countByMethod = new Map<string, number>();
    for (const error of errors) {
      countByMethod.set(error.methodId, (countByMethod.get(error.methodId) ?? 0) + 1);
    }
    const detail = [...countByMethod.entries()]
      .map(([methodId, count]) => `${methodId}×${count}`)
      .join('、');
    conclusions.push(`共记录 ${errors.length} 条测量失败或异常：${detail}。`);
  } else {
    conclusions.push('实验过程中未记录到测量失败或异常。');
  }

  conclusions.push(
    '解读提示：浏览器估算值、主动实测吞吐、业务观测吞吐与请求耗时语义不同，结果对比应结合数据来源、测速服务器与网络路径进行判断。',
  );

  return { differences, conclusions };
};
