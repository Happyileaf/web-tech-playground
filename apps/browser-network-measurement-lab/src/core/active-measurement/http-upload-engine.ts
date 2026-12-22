import type { ExperimentConfig } from '../measurement-model/types';
import type { MeasurementEngine } from '../measurement-core/types';
import { bytesToMbps, roundMetric } from '../shared/metrics';
import { createRandomPayload } from '../shared/payload';
import { buildApiUrl, normalizeBaseUrl } from '../shared/url';
import { createTimedMeasurementEngine } from './timed-engine';

export interface HttpUploadEngineOptions {
  experimentId: string;
  config: ExperimentConfig;
}

/**
 * A02 HTTP 上传测速
 * 使用 XMLHttpRequest 的 upload.onprogress 监听上传进度，计算窗口上传速度、平均上传速度与停滞时间。
 */
export const createHttpUploadEngine = (options: HttpUploadEngineOptions): MeasurementEngine => {
  const { experimentId, config } = options;
  const uploadSizeBytes = Math.max(1024, Math.floor(config.uploadSizeBytes));
  const sampleWindowMs = Math.max(100, Math.floor(config.samplingIntervalMs));
  const stallThresholdMs = Math.max(500, Math.floor(config.stallThresholdMs));
  const resolvedServerBase = normalizeBaseUrl(config.serverBaseUrl) || window.location.origin;
  const timeoutMs = Math.max(60000, stallThresholdMs * 4);

  let payloadBlob: Blob | null = null;
  let runSequence = 0;

  const getPayloadBlob = (): Blob => {
    if (!payloadBlob) {
      payloadBlob = new Blob([createRandomPayload(uploadSizeBytes)], {
        type: 'application/octet-stream',
      });
    }
    return payloadBlob;
  };

  return createTimedMeasurementEngine({
    id: 'A02',
    name: 'HTTP 上传测速',
    experimentId,
    gapMs: sampleWindowMs,
    fatalFailureThreshold: 3,
    runOnce: (context) =>
      new Promise<void>((resolve, reject) => {
        const url = buildApiUrl(
          config.serverBaseUrl,
          `/api/speed/upload?t=${Date.now()}-${++runSequence}`,
        );
        const xhr = new XMLHttpRequest();
        const unregister = context.registerAbortHandler(() => xhr.abort());
        const startedAt = performance.now();
        const startedWall = Date.now();

        let settled = false;
        let lastSampleAt = startedAt;
        let lastSampleBytes = 0;
        let lastLoaded = 0;
        let totalBytes = uploadSizeBytes;
        let lastProgressAt = startedAt;
        let uploadCompletedAt: number | null = null;
        let stallTimer: number | null = null;
        let stallActive = false;
        let stallStartedAt: number | null = null;
        let totalStallMs = 0;
        let maxStallMs = 0;

        const cleanup = (): void => {
          if (stallTimer !== null) {
            window.clearInterval(stallTimer);
            stallTimer = null;
          }
          xhr.upload.onprogress = null;
          xhr.upload.onload = null;
          xhr.onload = null;
          xhr.onerror = null;
          xhr.ontimeout = null;
          xhr.onabort = null;
          unregister();
        };

        const fail = (message: string): void => {
          if (settled) return;
          settled = true;
          cleanup();
          reject(new Error(message));
        };

        const emitSample = (deltaBytes: number, windowMs: number, stalled: boolean): void => {
          context.emitMeasurement({
            metric: 'upload',
            value: roundMetric(bytesToMbps(deltaBytes, windowMs), 3),
            unit: 'Mbps',
            duration: roundMetric(windowMs, 2),
            bytesTransferred: deltaBytes,
            metadata: {
              kind: stalled ? 'stall' : 'sample',
              source: 'active',
              stalled,
              loaded: lastLoaded,
              total: totalBytes,
              progress: totalBytes > 0 ? roundMetric(lastLoaded / totalBytes, 4) : null,
              uploadSizeBytes,
              serverBaseUrl: resolvedServerBase,
              requestUrl: url,
              windowStartedAt: Math.round(startedWall + (lastSampleAt - startedAt)),
              windowEndedAt: Math.round(startedWall + (performance.now() - startedAt)),
            },
          });
        };

        xhr.open('POST', url, true);
        xhr.setRequestHeader('Content-Type', 'application/octet-stream');
        xhr.timeout = timeoutMs;

        xhr.upload.onprogress = (event) => {
          if (settled) return;
          const now = performance.now();
          lastLoaded = event.loaded;
          totalBytes = event.total || uploadSizeBytes;
          if (stallActive) {
            if (stallStartedAt !== null) {
              const stallDuration = now - stallStartedAt;
              totalStallMs += stallDuration;
              maxStallMs = Math.max(maxStallMs, stallDuration);
            }
            stallActive = false;
            stallStartedAt = null;
          }
          lastProgressAt = now;

          const windowMs = now - lastSampleAt;
          const isFinalProgress = event.lengthComputable && event.loaded >= event.total;
          if (windowMs >= sampleWindowMs || isFinalProgress) {
            const deltaBytes = event.loaded - lastSampleBytes;
            emitSample(deltaBytes, Math.max(1, windowMs), false);
            lastSampleAt = now;
            lastSampleBytes = event.loaded;
          }
        };

        xhr.upload.onload = () => {
          uploadCompletedAt = performance.now();
        };

        xhr.onload = () => {
          if (settled) return;
          if (xhr.status < 200 || xhr.status >= 300) {
            fail(`上传测速请求失败：HTTP ${xhr.status}`);
            return;
          }
          let serverResponse: unknown = null;
          try {
            serverResponse = xhr.responseText ? JSON.parse(xhr.responseText) : null;
          } catch {
            serverResponse = xhr.responseText || null;
          }
          const finishedAt = uploadCompletedAt ?? performance.now();
          const totalDurationMs = finishedAt - startedAt;
          if (totalBytes > lastSampleBytes) {
            emitSample(totalBytes - lastSampleBytes, Math.max(1, finishedAt - lastSampleAt), false);
          }
          context.emitMeasurement({
            metric: 'upload',
            value: roundMetric(bytesToMbps(totalBytes, totalDurationMs), 3),
            unit: 'Mbps',
            duration: roundMetric(totalDurationMs, 2),
            bytesTransferred: totalBytes,
            metadata: {
              kind: 'summary',
              source: 'active',
              stalled: false,
              loaded: lastLoaded || totalBytes,
              total: totalBytes,
              uploadSizeBytes,
              serverBaseUrl: resolvedServerBase,
              requestUrl: url,
              httpStatus: xhr.status,
              serverResponse,
              totalStallMs: roundMetric(totalStallMs, 2),
              maxStallMs: roundMetric(maxStallMs, 2),
              requestStartedAt: startedWall,
              requestEndedAt: Date.now(),
            },
          });
          settled = true;
          cleanup();
          resolve();
        };

        xhr.onerror = () => {
          fail('上传测速请求失败（网络错误或连接中断）');
        };
        xhr.ontimeout = () => {
          fail(`上传测速请求超时（>${timeoutMs}ms）`);
        };
        xhr.onabort = () => {
          fail('上传测速请求被中止');
        };

        const stallPollMs = Math.max(100, Math.min(500, Math.floor(stallThresholdMs / 4)));
        stallTimer = window.setInterval(() => {
          if (settled || stallActive) return;
          const now = performance.now();
          const silentMs = now - lastProgressAt;
          if (silentMs >= stallThresholdMs) {
            stallActive = true;
            stallStartedAt = lastProgressAt;
            lastSampleAt = now;
            lastSampleBytes = lastLoaded;
            emitSample(0, silentMs, true);
          }
        }, stallPollMs);

        xhr.send(getPayloadBlob());
      }),
  });
};
