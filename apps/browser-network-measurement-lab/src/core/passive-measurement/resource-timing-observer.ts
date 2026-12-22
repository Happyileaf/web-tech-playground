import { createListenerHub } from '../measurement-core/listeners';
import type { EngineErrorPayload, PassiveObserver } from '../measurement-core/types';
import type { MeasurementStatus, Observation } from '../measurement-model/types';
import { createId } from '../shared/id';
import { bytesToMbps, roundMetric } from '../shared/metrics';
import { isInternalMeasurementUrl } from '../shared/url';

export interface ResourceTimingObserverOptions {
  experimentId: string;
}

const positiveDiff = (end: number, start: number): number => {
  if (!Number.isFinite(end) || !Number.isFinite(start) || end <= 0 || start <= 0) return 0;
  return Math.max(0, end - start);
};

/**
 * P01 Resource Timing
 * 通过 PerformanceObserver 观察实验期间新产生的资源加载条目，保留完整 Timing 原始字段。
 */
export const createResourceTimingObserver = (
  options: ResourceTimingObserverOptions,
): PassiveObserver => {
  const { experimentId } = options;
  const observationHub = createListenerHub<Observation>();
  const statusHub = createListenerHub<MeasurementStatus>();
  const errorHub = createListenerHub<EngineErrorPayload>();

  let status: MeasurementStatus = 'idle';
  let observer: PerformanceObserver | null = null;

  const setStatus = (next: MeasurementStatus): void => {
    if (status === next) return;
    status = next;
    statusHub.emit(next);
  };

  const emitError = (message: string, metadata?: Record<string, unknown>): void => {
    errorHub.emit({ message, timestamp: Date.now(), metadata });
  };

  const handleEntries = (entries: PerformanceEntryList): void => {
    for (const entry of entries) {
      if (entry.entryType !== 'resource') continue;
      const resource = entry as PerformanceResourceTiming & Record<string, unknown>;
      const url = resource.name;
      const dnsMs = positiveDiff(resource.domainLookupEnd, resource.domainLookupStart);
      const tcpMs = positiveDiff(resource.connectEnd, resource.connectStart);
      const tlsMs =
        resource.secureConnectionStart > 0
          ? positiveDiff(resource.connectEnd, resource.secureConnectionStart)
          : 0;
      const ttfbMs = positiveDiff(resource.responseStart, resource.requestStart);
      const transferDurationMs = positiveDiff(resource.responseEnd, resource.responseStart);
      const transferSize = Number(resource.transferSize ?? 0);
      const throughputMbps =
        transferSize > 0 && transferDurationMs > 0
          ? roundMetric(bytesToMbps(transferSize, transferDurationMs), 3)
          : null;

      observationHub.emit({
        id: createId('o'),
        experimentId,
        methodId: 'P01',
        timestamp: Date.now(),
        type: 'resource',
        data: {
          url,
          initiatorType: resource.initiatorType ?? null,
          startTime: roundMetric(resource.startTime, 2),
          durationMs: roundMetric(resource.duration, 2),
          fetchStart: resource.fetchStart ?? null,
          domainLookupStart: resource.domainLookupStart ?? null,
          domainLookupEnd: resource.domainLookupEnd ?? null,
          connectStart: resource.connectStart ?? null,
          connectEnd: resource.connectEnd ?? null,
          secureConnectionStart: resource.secureConnectionStart ?? null,
          requestStart: resource.requestStart ?? null,
          responseStart: resource.responseStart ?? null,
          responseEnd: resource.responseEnd ?? null,
          dnsMs: roundMetric(dnsMs, 2),
          tcpMs: roundMetric(tcpMs, 2),
          tlsMs: roundMetric(tlsMs, 2),
          ttfbMs: roundMetric(ttfbMs, 2),
          transferDurationMs: roundMetric(transferDurationMs, 2),
          transferSize,
          encodedBodySize: resource.encodedBodySize ?? null,
          decodedBodySize: resource.decodedBodySize ?? null,
          nextHopProtocol: resource.nextHopProtocol ?? null,
          responseStatus:
            typeof resource.responseStatus === 'number' ? resource.responseStatus : null,
          throughputMbps,
          isInternalEndpoint: isInternalMeasurementUrl(url),
          pageTimeOrigin: performance.timeOrigin,
          absoluteStartTime: Math.round(performance.timeOrigin + resource.startTime),
          note:
            transferSize === 0
              ? '跨域资源可能缺少 Timing-Allow-Origin，或命中了缓存，Timing 字段可能不可见'
              : null,
        },
      });
    }
  };

  const start = (): void => {
    if (status === 'running' || status === 'initializing') return;
    if (typeof PerformanceObserver === 'undefined') {
      setStatus('error');
      emitError('当前浏览器不支持 PerformanceObserver，无法采集 Resource Timing');
      return;
    }
    setStatus('initializing');
    try {
      observer = new PerformanceObserver((list) => {
        handleEntries(list.getEntries());
      });
      observer.observe({ type: 'resource', buffered: false });
      setStatus('running');
    } catch (error) {
      observer = null;
      setStatus('error');
      emitError(
        `Resource Timing 监听启动失败：${error instanceof Error ? error.message : String(error)}`,
      );
    }
  };

  const stop = (): void => {
    if (observer) {
      observer.disconnect();
      observer = null;
    }
    if (status === 'running' || status === 'initializing' || status === 'paused') {
      setStatus('stopped');
    }
  };

  return {
    id: 'P01',
    name: 'Resource Timing',
    start,
    stop,
    subscribe: observationHub.subscribe,
    onStatusChange: statusHub.subscribe,
    onError: errorHub.subscribe,
  };
};
