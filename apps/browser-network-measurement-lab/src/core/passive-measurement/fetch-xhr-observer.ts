import { createListenerHub } from '../measurement-core/listeners';
import type { EngineErrorPayload, PassiveObserver } from '../measurement-core/types';
import type { MeasurementStatus, Observation } from '../measurement-model/types';
import { createId } from '../shared/id';
import { roundMetric } from '../shared/metrics';
import { isInternalMeasurementUrl, resolveAbsoluteUrl } from '../shared/url';

export interface FetchXhrObserverOptions {
  experimentId: string;
}

interface XhrRequestMeta {
  method: string;
  url: string;
  requestBodySize: number | null;
}

type XhrOpenFn = (
  this: XMLHttpRequest,
  method: string,
  url: string | URL,
  async?: boolean,
  username?: string | null,
  password?: string | null,
) => void;

const estimateRequestBodySize = (body: unknown): number | null => {
  if (body === null || body === undefined) return 0;
  if (typeof body === 'string') return new Blob([body]).size;
  if (body instanceof Blob) return body.size;
  if (body instanceof ArrayBuffer) return body.byteLength;
  if (ArrayBuffer.isView(body)) return body.byteLength;
  if (body instanceof URLSearchParams) return new Blob([body.toString()]).size;
  return null;
};

const estimateXhrResponseSize = (xhr: XMLHttpRequest): number | null => {
  try {
    if (xhr.responseType === 'blob' && xhr.response instanceof Blob) return xhr.response.size;
    if (xhr.responseType === 'arraybuffer' && xhr.response instanceof ArrayBuffer) {
      return xhr.response.byteLength;
    }
    if (xhr.responseType === '' || xhr.responseType === 'text') {
      return xhr.responseText ? new Blob([xhr.responseText]).size : 0;
    }
    if (xhr.responseType === 'json' && xhr.response !== null) {
      return new Blob([JSON.stringify(xhr.response)]).size;
    }
  } catch {
    return null;
  }
  return null;
};

/**
 * P02 Fetch / XHR 请求监控
 * 通过封装 window.fetch 与 XMLHttpRequest 采集真实请求的耗时、状态码、成功/失败与数据大小。
 * 内部测速请求也会被记录，但通过 isInternalEndpoint 标记，分析时与业务请求区分。
 */
export const createFetchXhrObserver = (options: FetchXhrObserverOptions): PassiveObserver => {
  const { experimentId } = options;
  const observationHub = createListenerHub<Observation>();
  const statusHub = createListenerHub<MeasurementStatus>();
  const errorHub = createListenerHub<EngineErrorPayload>();

  let status: MeasurementStatus = 'idle';
  let originalFetch: typeof window.fetch | null = null;
  let originalOpen: XhrOpenFn | null = null;
  let originalSend: ((this: XMLHttpRequest, body?: Document | XMLHttpRequestBodyInit | null) => void) | null = null;
  const xhrMetaMap = new WeakMap<XMLHttpRequest, XhrRequestMeta>();

  const setStatus = (next: MeasurementStatus): void => {
    if (status === next) return;
    status = next;
    statusHub.emit(next);
  };

  const emitError = (message: string, metadata?: Record<string, unknown>): void => {
    errorHub.emit({ message, timestamp: Date.now(), metadata });
  };

  const emitRequestObservation = (data: Record<string, unknown>): void => {
    if (status !== 'running') return;
    observationHub.emit({
      id: createId('o'),
      experimentId,
      methodId: 'P02',
      timestamp: Date.now(),
      type: 'request',
      data,
    });
  };

  const start = (): void => {
    if (status === 'running' || status === 'initializing') return;
    setStatus('initializing');
    try {
      originalFetch = window.fetch.bind(window);
      const patchedFetch = async (
        input: RequestInfo | URL,
        init?: RequestInit,
      ): Promise<Response> => {
        const startedAt = performance.now();
        const startedWall = Date.now();
        const url =
          typeof input === 'string'
            ? input
            : input instanceof URL
              ? input.toString()
              : input.url;
        const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
        const requestBodySize = estimateRequestBodySize(init?.body);

        try {
          const response = await originalFetch!(input, init);
          const durationMs = performance.now() - startedAt;
          const contentLengthHeader = response.headers.get('content-length');
          const responseSize = contentLengthHeader ? Number(contentLengthHeader) : null;
          emitRequestObservation({
            source: 'fetch',
            url: resolveAbsoluteUrl(url),
            method,
            requestStartedAt: startedWall,
            requestEndedAt: Date.now(),
            durationMs: roundMetric(durationMs, 2),
            status: response.status,
            ok: response.ok,
            success: response.ok,
            requestBodySize,
            responseSize: responseSize !== null && Number.isFinite(responseSize) ? responseSize : null,
            contentType: response.headers.get('content-type'),
            error: response.ok ? null : `HTTP ${response.status}`,
            aborted: false,
            isInternalEndpoint: isInternalMeasurementUrl(url),
          });
          return response;
        } catch (error) {
          const durationMs = performance.now() - startedAt;
          const errorName = error instanceof DOMException ? error.name : '';
          emitRequestObservation({
            source: 'fetch',
            url: resolveAbsoluteUrl(url),
            method,
            requestStartedAt: startedWall,
            requestEndedAt: Date.now(),
            durationMs: roundMetric(durationMs, 2),
            status: null,
            ok: false,
            success: false,
            requestBodySize,
            responseSize: null,
            contentType: null,
            error: error instanceof Error ? error.message : String(error),
            aborted: errorName === 'AbortError',
            isInternalEndpoint: isInternalMeasurementUrl(url),
          });
          throw error;
        }
      };
      window.fetch = patchedFetch as typeof window.fetch;

      originalOpen = XMLHttpRequest.prototype.open as XhrOpenFn;
      const patchedOpen: XhrOpenFn = function (method, url, async, username, password) {
        xhrMetaMap.set(this, {
          method: method.toUpperCase(),
          url: resolveAbsoluteUrl(String(url)),
          requestBodySize: null,
        });
        if (async === undefined) {
          originalOpen!.call(this, method, url);
        } else {
          originalOpen!.call(this, method, url, async, username ?? null, password ?? null);
        }
      };
      XMLHttpRequest.prototype.open = patchedOpen as typeof XMLHttpRequest.prototype.open;

      originalSend = XMLHttpRequest.prototype.send;
      XMLHttpRequest.prototype.send = function (body) {
        const meta = xhrMetaMap.get(this) ?? {
          method: 'GET',
          url: resolveAbsoluteUrl(''),
          requestBodySize: null,
        };
        const xhr = this;
        const startedAt = performance.now();
        const startedWall = Date.now();
        const requestBodySize = estimateRequestBodySize(body);
        let failureType: 'abort' | 'error' | 'timeout' | null = null;

        const onAbort = (): void => {
          failureType = 'abort';
        };
        const onError = (): void => {
          failureType = 'error';
        };
        const onTimeout = (): void => {
          failureType = 'timeout';
        };
        const onLoadEnd = (): void => {
          xhr.removeEventListener('abort', onAbort);
          xhr.removeEventListener('error', onError);
          xhr.removeEventListener('timeout', onTimeout);
          const durationMs = performance.now() - startedAt;
          let responseStatus: number | null = null;
          try {
            responseStatus = xhr.status;
          } catch {
            responseStatus = null;
          }
          let responseSize: number | null = null;
          try {
            const header = xhr.getResponseHeader('content-length');
            if (header !== null) {
              const parsed = Number(header);
              responseSize = Number.isFinite(parsed) ? parsed : null;
            }
          } catch {
            responseSize = null;
          }
          if (responseSize === null) {
            responseSize = estimateXhrResponseSize(xhr);
          }
          const success =
            failureType === null && responseStatus !== null && responseStatus >= 200 && responseStatus < 300;
          const errorMessage =
            failureType === 'timeout'
              ? '请求超时'
              : failureType === 'abort'
                ? '请求被中止'
                : failureType === 'error'
                  ? '网络错误'
                  : success
                    ? null
                    : `HTTP ${responseStatus}`;
          emitRequestObservation({
            source: 'xhr',
            url: meta.url,
            method: meta.method,
            requestStartedAt: startedWall,
            requestEndedAt: Date.now(),
            durationMs: roundMetric(durationMs, 2),
            status: responseStatus,
            ok: success,
            success,
            requestBodySize,
            responseSize,
            contentType: null,
            error: errorMessage,
            aborted: failureType === 'abort',
            timeout: failureType === 'timeout',
            isInternalEndpoint: isInternalMeasurementUrl(meta.url),
          });
        };

        xhr.addEventListener('abort', onAbort);
        xhr.addEventListener('error', onError);
        xhr.addEventListener('timeout', onTimeout);
        xhr.addEventListener('loadend', onLoadEnd, { once: true });
        return originalSend!.call(xhr, body);
      };

      setStatus('running');
    } catch (error) {
      setStatus('error');
      emitError(
        `Fetch / XHR 监控启动失败：${error instanceof Error ? error.message : String(error)}`,
      );
    }
  };

  const stop = (): void => {
    if (originalFetch) {
      window.fetch = originalFetch;
      originalFetch = null;
    }
    if (originalOpen) {
      XMLHttpRequest.prototype.open = originalOpen as typeof XMLHttpRequest.prototype.open;
      originalOpen = null;
    }
    if (originalSend) {
      XMLHttpRequest.prototype.send = originalSend;
      originalSend = null;
    }
    if (status === 'running' || status === 'initializing' || status === 'paused') {
      setStatus('stopped');
    }
  };

  return {
    id: 'P02',
    name: 'Fetch / XHR 监控',
    start,
    stop,
    subscribe: observationHub.subscribe,
    onStatusChange: statusHub.subscribe,
    onError: errorHub.subscribe,
  };
};
