import { METHOD_MAP } from '../measurement-model/methods';
import type { ExperimentConfig } from '../measurement-model/types';

export const DEFAULT_EXPERIMENT_CONFIG: ExperimentConfig = {
  name: '网络测量对比实验',
  executionMode: 'parallel',
  selectedMethodIds: ['A01', 'A02', 'A03', 'P01', 'P02', 'N01', 'N02'],
  independentMethodId: null,
  durationMs: 30000,
  serverBaseUrl: '',
  downloadSizeBytes: 2 * 1024 * 1024,
  uploadSizeBytes: 1024 * 1024,
  rttIntervalMs: 1000,
  samplingIntervalMs: 500,
  businessUploadIntervalMs: 3000,
  stallThresholdMs: 3000,
  useWebmBlob: true,
  enableCloudflare: false,
  cloudflareTestDurationMs: 30000,
  enableBusinessSimulation: false,
  networkInfoPollIntervalMs: 2000,
};

export const cloneDefaultExperimentConfig = (): ExperimentConfig => ({
  ...DEFAULT_EXPERIMENT_CONFIG,
  selectedMethodIds: [...DEFAULT_EXPERIMENT_CONFIG.selectedMethodIds],
});

const clampNumber = (value: number, min: number, max: number, fallback: number): number => {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
};

/**
 * 规范化实验配置，保证 UI 开关与 selectedMethodIds 保持一致，并约束参数范围。
 */
export const sanitizeExperimentConfig = (input: ExperimentConfig): ExperimentConfig => {
  const uniqueSelected = Array.from(
    new Set(input.selectedMethodIds.filter((methodId) => Boolean(METHOD_MAP[methodId]))),
  );

  let executionMode = input.executionMode;
  if (!['independent', 'sequential', 'parallel'].includes(executionMode)) {
    executionMode = 'parallel';
  }

  let selectedMethodIds = uniqueSelected;
  let independentMethodId: string | null = null;
  let enableCloudflare = Boolean(input.enableCloudflare);
  let enableBusinessSimulation = Boolean(input.enableBusinessSimulation);

  if (executionMode === 'independent') {
    const candidate =
      input.independentMethodId && METHOD_MAP[input.independentMethodId]
        ? input.independentMethodId
        : (uniqueSelected[0] ?? 'A01');
    independentMethodId = candidate;
    selectedMethodIds = [candidate];
    enableCloudflare = candidate === 'C01';
    enableBusinessSimulation = candidate === 'P03';
  } else {
    if (enableCloudflare) {
      if (!selectedMethodIds.includes('C01')) selectedMethodIds = [...selectedMethodIds, 'C01'];
    } else {
      selectedMethodIds = selectedMethodIds.filter((id) => id !== 'C01');
    }
    if (enableBusinessSimulation) {
      if (!selectedMethodIds.includes('P03')) selectedMethodIds = [...selectedMethodIds, 'P03'];
    } else {
      selectedMethodIds = selectedMethodIds.filter((id) => id !== 'P03');
    }
  }

  return {
    ...input,
    name: input.name.trim() || DEFAULT_EXPERIMENT_CONFIG.name,
    executionMode,
    selectedMethodIds,
    independentMethodId,
    durationMs: Math.round(clampNumber(input.durationMs, 5000, 3_600_000, DEFAULT_EXPERIMENT_CONFIG.durationMs)),
    serverBaseUrl: input.serverBaseUrl.trim().replace(/\/+$/, ''),
    downloadSizeBytes: Math.round(
      clampNumber(input.downloadSizeBytes, 1024, 200 * 1024 * 1024, DEFAULT_EXPERIMENT_CONFIG.downloadSizeBytes),
    ),
    uploadSizeBytes: Math.round(
      clampNumber(input.uploadSizeBytes, 1024, 300 * 1024 * 1024, DEFAULT_EXPERIMENT_CONFIG.uploadSizeBytes),
    ),
    rttIntervalMs: Math.round(clampNumber(input.rttIntervalMs, 200, 60_000, DEFAULT_EXPERIMENT_CONFIG.rttIntervalMs)),
    samplingIntervalMs: Math.round(
      clampNumber(input.samplingIntervalMs, 100, 10_000, DEFAULT_EXPERIMENT_CONFIG.samplingIntervalMs),
    ),
    businessUploadIntervalMs: Math.round(
      clampNumber(input.businessUploadIntervalMs, 500, 60_000, DEFAULT_EXPERIMENT_CONFIG.businessUploadIntervalMs),
    ),
    stallThresholdMs: Math.round(
      clampNumber(input.stallThresholdMs, 500, 30_000, DEFAULT_EXPERIMENT_CONFIG.stallThresholdMs),
    ),
    useWebmBlob: Boolean(input.useWebmBlob),
    enableCloudflare,
    cloudflareTestDurationMs: Math.round(
      clampNumber(
        input.cloudflareTestDurationMs,
        5000,
        300_000,
        DEFAULT_EXPERIMENT_CONFIG.cloudflareTestDurationMs,
      ),
    ),
    enableBusinessSimulation,
    networkInfoPollIntervalMs: Math.round(
      clampNumber(
        input.networkInfoPollIntervalMs,
        1000,
        60_000,
        DEFAULT_EXPERIMENT_CONFIG.networkInfoPollIntervalMs,
      ),
    ),
  };
};
