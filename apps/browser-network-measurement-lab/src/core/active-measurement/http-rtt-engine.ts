import type { ExperimentConfig } from '../measurement-model/types';
import type { MeasurementEngine } from '../measurement-core/types';
import { roundMetric } from '../shared/metrics';
import { buildApiUrl, normalizeBaseUrl } from '../shared/url';
import { createTimedMeasurementEngine } from './timed-engine';

export interface HttpRttEngineOptions {
  experimentId: string;
  config: ExperimentConfig;
}

/**
 * A03 HTTP RTT 测量
 * 周期性发送轻量 HTTP 请求，记录单次 RTT、相邻 RTT 抖动以及超时/失败情况。
 * 注意：HTTP RTT 不等同于 ICMP Ping，会受到连接复用、服务端处理与浏览器调度影响。
 */
export const createHttpRttEngine = (options: HttpRttEngineOptions): MeasurementEngine => {
  const { experimentId, config } = options;
  const intervalMs = Math.max(200, Math.floor(config.rttIntervalMs));
  const timeoutMs = Math.max(2000, Math.min(15000, intervalMs * 2));
  const resolvedServerBase = normalizeBaseUrl(config.serverBaseUrl) || window.location.origin;
  let sequence = 0;
  let previousRtt: number | null = null;

  return createTimedMeasurementEngine({
    id: 'A03',
    name: 'HTTP RTT 测量',
    experimentId,
    gapMs: (runDurationMs) => Math.max(0, intervalMs - runDurationMs),
    fatalFailureThreshold: Number.POSITIVE_INFINITY,
    runOnce: async (context) => {
      const currentSequence = ++sequence;
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);
      const unregister = context.registerAbortHandler(() => controller.abort());
      const startedWall = Date.now();
      const startedAt = performance.now();
      const url = buildApiUrl(
        config.serverBaseUrl,
        `/api/speed/ping?t=${startedWall}-${currentSequence}`,
      );

      try {
        const response = await fetch(url, {
          cache: 'no-store',
          credentials: 'omit',
          signal: controller.signal,
          headers: { 'Cache-Control': 'no-cache', Pragma: 'no-cache' },
        });
        await response.arrayBuffer();
        const rttMs = performance.now() - startedAt;
        if (!response.ok) {
          throw new Error(`RTT 请求失败：HTTP ${response.status}`);
        }

        const roundedRtt = roundMetric(rttMs, 2);
        context.emitMeasurement({
          metric: 'rtt',
          value: roundedRtt,
          unit: 'ms',
          duration: roundedRtt,
          timestamp: Date.now(),
          metadata: {
            kind: 'rtt',
            sequence: currentSequence,
            httpStatus: response.status,
            serverBaseUrl: resolvedServerBase,
            requestUrl: url,
            serverTiming: response.headers.get('server-timing'),
            timeoutMs,
            requestStartedAt: startedWall,
          },
        });

        if (previousRtt !== null) {
          const jitterMs = Math.abs(rttMs - previousRtt);
          context.emitMeasurement({
            metric: 'jitter',
            value: roundMetric(jitterMs, 2),
            unit: 'ms',
            duration: roundedRtt,
            timestamp: Date.now(),
            metadata: {
              kind: 'jitter',
              sequence: currentSequence,
              rtt: roundedRtt,
              previousRtt: roundMetric(previousRtt, 2),
              definition: '相邻两次 RTT 差值的绝对值',
            },
          });
        }
        previousRtt = rttMs;
      } catch (error) {
        if (context.isPaused() || context.isStopped()) return;
        const elapsedMs = performance.now() - startedAt;
        const isTimeout = controller.signal.aborted;
        const errorMessage = error instanceof Error ? error.message : String(error);
        context.emitError({
          message: isTimeout
            ? `RTT 请求超时（>${timeoutMs}ms）`
            : `RTT 请求失败：${errorMessage}`,
          metadata: {
            sequence: currentSequence,
            failureType: isTimeout ? 'timeout' : 'network',
            timeoutMs,
            elapsedMs: roundMetric(elapsedMs, 2),
            serverBaseUrl: resolvedServerBase,
            requestUrl: url,
            requestStartedAt: startedWall,
          },
        });
        previousRtt = null;
      } finally {
        window.clearTimeout(timeoutId);
        unregister();
      }
    },
  });
};
