import type { ExperimentConfig } from '../measurement-model/types';
import type { MeasurementEngine } from '../measurement-core/types';
import { bytesToMbps, roundMetric } from '../shared/metrics';
import { buildApiUrl, normalizeBaseUrl } from '../shared/url';
import { createTimedMeasurementEngine } from './timed-engine';

export interface HttpDownloadEngineOptions {
  experimentId: string;
  config: ExperimentConfig;
}

/**
 * A01 HTTP 下载测速
 * 使用 fetch 流式读取响应体，按采样窗口计算下载吞吐量，并保留每个采样点与整次请求汇总。
 */
export const createHttpDownloadEngine = (
  options: HttpDownloadEngineOptions,
): MeasurementEngine => {
  const { experimentId, config } = options;
  const sampleWindowMs = Math.max(100, Math.floor(config.samplingIntervalMs));
  const downloadSizeBytes = Math.max(1024, Math.floor(config.downloadSizeBytes));
  const resolvedServerBase = normalizeBaseUrl(config.serverBaseUrl) || window.location.origin;
  let runSequence = 0;

  return createTimedMeasurementEngine({
    id: 'A01',
    name: 'HTTP 下载测速',
    experimentId,
    gapMs: sampleWindowMs,
    fatalFailureThreshold: 3,
    runOnce: async (context) => {
      const controller = new AbortController();
      const unregister = context.registerAbortHandler(() => controller.abort());
      const url = buildApiUrl(
        config.serverBaseUrl,
        `/api/speed/download?size=${downloadSizeBytes}&t=${Date.now()}-${++runSequence}`,
      );
      const startedAt = performance.now();
      const startedWall = Date.now();

      let totalBytes = 0;
      let lastSampleAt = startedAt;
      let lastSampleBytes = 0;

      const emitSample = (
        windowBytes: number,
        windowMs: number,
        windowStartPerf: number,
        windowEndPerf: number,
        extraMetadata?: Record<string, unknown>,
      ): void => {
        context.emitMeasurement({
          metric: 'download',
          value: roundMetric(bytesToMbps(windowBytes, windowMs), 3),
          unit: 'Mbps',
          duration: roundMetric(windowMs, 2),
          bytesTransferred: windowBytes,
          metadata: {
            kind: 'sample',
            source: 'active',
            serverBaseUrl: resolvedServerBase,
            requestUrl: url,
            requestedBytes: downloadSizeBytes,
            windowStartedAt: Math.round(startedWall + (windowStartPerf - startedAt)),
            windowEndedAt: Math.round(startedWall + (windowEndPerf - startedAt)),
            ...extraMetadata,
          },
        });
      };

      try {
        const response = await fetch(url, {
          cache: 'no-store',
          credentials: 'omit',
          signal: controller.signal,
          headers: { 'Cache-Control': 'no-cache', Pragma: 'no-cache' },
        });
        if (!response.ok) {
          throw new Error(`下载测速请求失败：HTTP ${response.status}`);
        }
        if (!response.body) {
          throw new Error('当前浏览器不支持流式读取响应体');
        }

        const contentLengthHeader = response.headers.get('content-length');
        const contentLength = contentLengthHeader ? Number(contentLengthHeader) : null;
        const serverTiming = response.headers.get('server-timing');
        const reader = response.body.getReader();

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (!value) continue;

          totalBytes += value.byteLength;
          const now = performance.now();
          const windowMs = now - lastSampleAt;
          if (windowMs >= sampleWindowMs) {
            const windowBytes = totalBytes - lastSampleBytes;
            emitSample(windowBytes, windowMs, lastSampleAt, now, {
              contentLength,
              serverTiming,
              httpStatus: response.status,
              transferredBytesSoFar: totalBytes,
            });
            lastSampleAt = now;
            lastSampleBytes = totalBytes;
          }
        }

        const finishedAt = performance.now();
        if (totalBytes > lastSampleBytes) {
          emitSample(totalBytes - lastSampleBytes, finishedAt - lastSampleAt, lastSampleAt, finishedAt, {
            contentLength,
            serverTiming,
            httpStatus: response.status,
            transferredBytesSoFar: totalBytes,
            trailingWindow: true,
          });
        }

        const totalDurationMs = finishedAt - startedAt;
        context.emitMeasurement({
          metric: 'download',
          value: roundMetric(bytesToMbps(totalBytes, totalDurationMs), 3),
          unit: 'Mbps',
          duration: roundMetric(totalDurationMs, 2),
          bytesTransferred: totalBytes,
          metadata: {
            kind: 'summary',
            source: 'active',
            serverBaseUrl: resolvedServerBase,
            requestUrl: url,
            requestedBytes: downloadSizeBytes,
            contentLength,
            serverTiming,
            httpStatus: response.status,
            requestStartedAt: startedWall,
            requestEndedAt: Date.now(),
          },
        });
      } finally {
        unregister();
      }
    },
  });
};
