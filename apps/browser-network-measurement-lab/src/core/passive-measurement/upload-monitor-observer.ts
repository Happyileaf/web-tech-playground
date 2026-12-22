import { createListenerHub } from '../measurement-core/listeners';
import type { EngineErrorPayload, PassiveObserver } from '../measurement-core/types';
import type { ExperimentConfig, MeasurementStatus, Observation } from '../measurement-model/types';
import { createId } from '../shared/id';
import { bytesToMbps, roundMetric } from '../shared/metrics';
import { buildApiUrl, normalizeBaseUrl } from '../shared/url';
import { createBusinessUploadBlob, type BusinessUploadBlob } from './webm-blob';

export interface UploadMonitorObserverOptions {
  experimentId: string;
  config: ExperimentConfig;
}

/**
 * P03 上传过程监控
 * 模拟真实业务文件上传（优先 WebM 视频 Blob），持续输出上传进度、实时速度、停滞与失败观测记录。
 */
export const createUploadMonitorObserver = (
  options: UploadMonitorObserverOptions,
): PassiveObserver => {
  const { experimentId, config } = options;
  const observationHub = createListenerHub<Observation>();
  const statusHub = createListenerHub<MeasurementStatus>();
  const errorHub = createListenerHub<EngineErrorPayload>();

  const resolvedServerBase = normalizeBaseUrl(config.serverBaseUrl) || window.location.origin;
  const sampleWindowMs = Math.max(100, Math.floor(config.samplingIntervalMs));
  const stallThresholdMs = Math.max(500, Math.floor(config.stallThresholdMs));

  let status: MeasurementStatus = 'idle';
  let stopped = false;
  let loopToken = 0;
  let currentXhr: XMLHttpRequest | null = null;
  let gapTimer: number | null = null;
  let gapResolver: (() => void) | null = null;
  let uploadBlob: BusinessUploadBlob | null = null;
  let uploadSequence = 0;

  const setStatus = (next: MeasurementStatus): void => {
    if (status === next) return;
    status = next;
    statusHub.emit(next);
  };

  const emitError = (message: string, metadata?: Record<string, unknown>): void => {
    errorHub.emit({ message, timestamp: Date.now(), metadata });
  };

  const emitObservation = (data: Record<string, unknown>): void => {
    if (status !== 'running') return;
    observationHub.emit({
      id: createId('o'),
      experimentId,
      methodId: 'P03',
      timestamp: Date.now(),
      type: 'upload',
      data,
    });
  };

  const wakeGap = (): void => {
    if (gapTimer !== null) {
      window.clearTimeout(gapTimer);
      gapTimer = null;
    }
    const resolver = gapResolver;
    gapResolver = null;
    resolver?.();
  };

  const sleepGap = (ms: number): Promise<void> =>
    new Promise<void>((resolve) => {
      if (stopped || ms <= 0) {
        resolve();
        return;
      }
      gapResolver = resolve;
      gapTimer = window.setTimeout(() => {
        gapTimer = null;
        gapResolver = null;
        resolve();
      }, ms);
    });

  const uploadOnce = (token: number): Promise<void> =>
    new Promise<void>((resolve) => {
      if (!uploadBlob || stopped || token !== loopToken) {
        resolve();
        return;
      }

      const activeBlob = uploadBlob;
      const uploadId = `P03-${++uploadSequence}`;
      const fileSize = activeBlob.size;
      const mimeType = activeBlob.mimeType;
      const blobSource = activeBlob.source;
      const url = buildApiUrl(
        config.serverBaseUrl,
        `/api/speed/upload?t=${Date.now()}-${uploadSequence}`,
      );

      const xhr = new XMLHttpRequest();
      currentXhr = xhr;
      const startedAt = performance.now();
      const startedWall = Date.now();

      let settled = false;
      let lastSampleAt = startedAt;
      let lastSampleBytes = 0;
      let lastLoaded = 0;
      let totalBytes = fileSize;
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
      };

      const finish = (): void => {
        if (settled) return;
        settled = true;
        cleanup();
        if (currentXhr === xhr) currentXhr = null;
        resolve();
      };

      const baseData = (): Record<string, unknown> => ({
        uploadId,
        fileSize,
        loaded: lastLoaded,
        total: totalBytes,
        progress: totalBytes > 0 ? roundMetric(lastLoaded / totalBytes, 4) : null,
        blobSource,
        mimeType,
        isBusinessSimulation: true,
        endpointType: 'speed-server',
        serverBaseUrl: resolvedServerBase,
        requestUrl: url,
      });

      const closeActiveStall = (now: number): number | null => {
        if (!stallActive) return null;
        let duration: number | null = null;
        if (stallStartedAt !== null) {
          duration = now - stallStartedAt;
          totalStallMs += duration;
          maxStallMs = Math.max(maxStallMs, duration);
        }
        stallActive = false;
        stallStartedAt = null;
        return duration;
      };

      xhr.open('POST', url, true);
      xhr.setRequestHeader('Content-Type', mimeType || 'application/octet-stream');
      xhr.timeout = Math.max(60000, stallThresholdMs * 4);

      xhr.upload.onprogress = (event) => {
        if (settled || stopped) return;
        const now = performance.now();
        lastLoaded = event.loaded;
        totalBytes = event.total || fileSize;
        const endedStallMs = closeActiveStall(now);
        lastProgressAt = now;

        const windowMs = now - lastSampleAt;
        const isFinalProgress = event.lengthComputable && event.loaded >= event.total;
        if (windowMs >= sampleWindowMs || isFinalProgress) {
          const deltaBytes = event.loaded - lastSampleBytes;
          emitObservation({
            phase: 'progress',
            ...baseData(),
            speedMbps: roundMetric(bytesToMbps(deltaBytes, Math.max(1, windowMs)), 3),
            windowMs: roundMetric(windowMs, 2),
            elapsedMs: roundMetric(now - startedAt, 2),
            stalled: false,
            stallDurationMs: endedStallMs !== null ? roundMetric(endedStallMs, 2) : null,
          });
          lastSampleAt = now;
          lastSampleBytes = event.loaded;
        }
      };

      xhr.upload.onload = () => {
        uploadCompletedAt = performance.now();
      };

      xhr.onload = () => {
        if (settled) return;
        const finishedAt = uploadCompletedAt ?? performance.now();
        closeActiveStall(finishedAt);
        const durationMs = finishedAt - startedAt;
        const uploadedBytes = lastLoaded || totalBytes;
        const averageSpeedMbps = roundMetric(bytesToMbps(uploadedBytes, durationMs), 3);
        const success = xhr.status >= 200 && xhr.status < 300;
        let serverResponse: unknown = null;
        try {
          serverResponse = xhr.responseText ? JSON.parse(xhr.responseText) : null;
        } catch {
          serverResponse = xhr.responseText || null;
        }

        emitObservation({
          phase: success ? 'completed' : 'failed',
          ...baseData(),
          loaded: uploadedBytes,
          progress: 1,
          speedMbps: averageSpeedMbps,
          averageSpeedMbps,
          durationMs: roundMetric(durationMs, 2),
          elapsedMs: roundMetric(durationMs, 2),
          totalStallMs: roundMetric(totalStallMs, 2),
          maxStallMs: roundMetric(maxStallMs, 2),
          stalled: false,
          status: xhr.status,
          success,
          error: success ? null : `HTTP ${xhr.status}`,
          serverResponse,
          requestStartedAt: startedWall,
          requestEndedAt: Date.now(),
        });
        if (!success) {
          emitError(`业务上传失败：HTTP ${xhr.status}`, { uploadId, fileSize });
        }
        finish();
      };

      xhr.onerror = () => {
        if (settled) return;
        const elapsedMs = performance.now() - startedAt;
        emitObservation({
          phase: 'failed',
          ...baseData(),
          speedMbps: 0,
          durationMs: roundMetric(elapsedMs, 2),
          elapsedMs: roundMetric(elapsedMs, 2),
          totalStallMs: roundMetric(totalStallMs, 2),
          maxStallMs: roundMetric(maxStallMs, 2),
          stalled: false,
          status: xhr.status,
          success: false,
          error: '网络错误或连接中断',
          aborted: false,
          timeout: false,
        });
        emitError('业务上传失败：网络错误或连接中断', { uploadId, fileSize });
        finish();
      };

      xhr.ontimeout = () => {
        if (settled) return;
        const elapsedMs = performance.now() - startedAt;
        emitObservation({
          phase: 'failed',
          ...baseData(),
          speedMbps: 0,
          durationMs: roundMetric(elapsedMs, 2),
          elapsedMs: roundMetric(elapsedMs, 2),
          totalStallMs: roundMetric(totalStallMs, 2),
          maxStallMs: roundMetric(maxStallMs, 2),
          stalled: false,
          status: xhr.status,
          success: false,
          error: `上传超时（>${xhr.timeout}ms）`,
          aborted: false,
          timeout: true,
        });
        emitError(`业务上传失败：上传超时（>${xhr.timeout}ms）`, { uploadId, fileSize });
        finish();
      };

      xhr.onabort = () => {
        if (settled) return;
        if (stopped || token !== loopToken) {
          finish();
          return;
        }
        const elapsedMs = performance.now() - startedAt;
        emitObservation({
          phase: 'failed',
          ...baseData(),
          speedMbps: 0,
          durationMs: roundMetric(elapsedMs, 2),
          elapsedMs: roundMetric(elapsedMs, 2),
          totalStallMs: roundMetric(totalStallMs, 2),
          maxStallMs: roundMetric(maxStallMs, 2),
          stalled: false,
          status: xhr.status,
          success: false,
          error: '上传被中止',
          aborted: true,
          timeout: false,
        });
        emitError('业务上传失败：上传被中止', { uploadId, fileSize });
        finish();
      };

      const stallPollMs = Math.max(100, Math.min(500, Math.floor(stallThresholdMs / 4)));
      stallTimer = window.setInterval(() => {
        if (settled || stallActive || stopped) return;
        const now = performance.now();
        const silentMs = now - lastProgressAt;
        if (silentMs >= stallThresholdMs) {
          stallActive = true;
          stallStartedAt = lastProgressAt;
          lastSampleAt = now;
          lastSampleBytes = lastLoaded;
          emitObservation({
            phase: 'progress',
            ...baseData(),
            speedMbps: 0,
            windowMs: roundMetric(silentMs, 2),
            elapsedMs: roundMetric(now - startedAt, 2),
            stalled: true,
            stallDurationMs: roundMetric(silentMs, 2),
          });
        }
      }, stallPollMs);

      xhr.send(activeBlob.blob);
    });

  const runLoop = async (token: number): Promise<void> => {
    while (!stopped && token === loopToken) {
      await uploadOnce(token);
      if (stopped || token !== loopToken) break;
      await sleepGap(config.businessUploadIntervalMs);
    }
  };

  const start = (): void => {
    if (status === 'running' || status === 'initializing') return;
    stopped = false;
    loopToken += 1;
    const token = loopToken;
    setStatus('initializing');
    void (async () => {
      try {
        uploadBlob = await createBusinessUploadBlob(config.uploadSizeBytes, config.useWebmBlob);
      } catch (error) {
        uploadBlob = null;
        emitError(
          `业务上传模拟数据生成失败：${error instanceof Error ? error.message : String(error)}`,
        );
      }
      if (stopped || token !== loopToken) return;
      if (!uploadBlob) {
        setStatus('error');
        emitError('无法生成业务上传模拟数据');
        return;
      }
      setStatus('running');
      void runLoop(token);
    })();
  };

  const stop = (): void => {
    if (status === 'idle' || status === 'completed' || status === 'stopped' || status === 'error') {
      return;
    }
    stopped = true;
    loopToken += 1;
    setStatus('stopped');
    if (currentXhr) {
      const xhr = currentXhr;
      currentXhr = null;
      xhr.abort();
    }
    wakeGap();
  };

  return {
    id: 'P03',
    name: '上传过程监控',
    start,
    stop,
    subscribe: observationHub.subscribe,
    onStatusChange: statusHub.subscribe,
    onError: errorHub.subscribe,
  };
};
