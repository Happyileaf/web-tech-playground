import type {
  ExecutionMode,
  MeasurementStatus,
} from '../core/measurement-model/types';

export const formatNumber = (value: number | null | undefined, digits = 2): string => {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return value.toFixed(digits);
};

export const formatMetricValue = (
  value: number | null | undefined,
  unit?: string,
  digits = 2,
): string => {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const formatted = value.toFixed(digits);
  return unit ? `${formatted} ${unit}` : formatted;
};

export const formatBytes = (bytes: number | null | undefined): string => {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes)) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
};

export const formatDateTime = (timestamp: number | null | undefined): string => {
  if (!timestamp) return '—';
  return new Date(timestamp).toLocaleString('zh-CN', { hour12: false });
};

export const formatClockTime = (timestamp: number | null | undefined): string => {
  if (!timestamp) return '—';
  return new Date(timestamp).toLocaleTimeString('zh-CN', { hour12: false });
};

export const formatDuration = (durationMs: number | null | undefined): string => {
  if (durationMs === null || durationMs === undefined || !Number.isFinite(durationMs)) {
    return '—';
  }
  if (durationMs < 1000) return `${Math.round(durationMs)} ms`;
  if (durationMs < 60_000) return `${(durationMs / 1000).toFixed(1)} s`;
  const minutes = Math.floor(durationMs / 60_000);
  const seconds = Math.round((durationMs % 60_000) / 1000);
  return `${minutes} 分 ${seconds} 秒`;
};

export const STATUS_LABELS: Record<string, string> = {
  idle: '未启动',
  pending: '等待中',
  initializing: '初始化中',
  running: '运行中',
  paused: '已暂停',
  completed: '已完成',
  stopped: '已停止',
  error: '执行失败',
  failed: '实验失败',
};

export const getStatusLabel = (status: string): string => STATUS_LABELS[status] ?? status;

export const EXECUTION_MODE_LABELS: Record<ExecutionMode, string> = {
  independent: '独立执行',
  sequential: '顺序执行',
  parallel: '并行执行',
};

export const EXECUTION_MODE_DESCRIPTIONS: Record<ExecutionMode, string> = {
  independent: '只运行指定的单一测量方法，适合研究单个方法的测量特性。',
  sequential: '按顺序依次运行主动测量方法，减少主动测速之间的带宽竞争。',
  parallel: '多个测量方法同时运行，观察同一时间段内的结果差异（会产生带宽竞争）。',
};

export const METHOD_STATUS_ORDER: MeasurementStatus[] = [
  'idle',
  'initializing',
  'running',
  'paused',
  'completed',
  'stopped',
  'error',
];

export const formatJsonPreview = (value: unknown, maxLength = 160): string => {
  if (value === undefined) return '';
  try {
    const text = JSON.stringify(value);
    if (!text) return '';
    return text.length > maxLength ? `${text.slice(0, maxLength)}…` : text;
  } catch {
    return String(value);
  }
};
