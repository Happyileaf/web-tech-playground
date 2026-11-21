import { Observable } from 'rxjs';

export interface SearchItem {
  id: string;
  title: string;
  category: string;
  summary: string;
}

const SEARCH_CATALOG: SearchItem[] = [
  { id: 'obs', title: 'Observable', category: '核心类型', summary: '随时间产生数据序列的可观察对象，支持惰性执行与清理逻辑' },
  { id: 'sub', title: 'Subscription', category: '生命周期', summary: '管理订阅句柄，通过 unsubscribe() 释放定时器、事件监听或底层请求' },
  { id: 'subj', title: 'Subject', category: '多播广播', summary: '同时作为 Observable 与 Observer，向多个订阅者广播同一份事件' },
  { id: 'rxjs-intro', title: 'RxJS 响应式数据流', category: '核心思想', summary: '将事件、请求、定时器统一抽象为可组合的数据流' },
  { id: 'rxjs-switch', title: 'switchMap 最新任务优先', category: '高阶映射', summary: '新值到达时自动取消前一个未完成的内部 Observable，天然防竞态' },
  { id: 'rxjs-merge', title: 'mergeMap 并行执行', category: '高阶映射', summary: '保留所有内部 Observable 并行执行，支持并发数限制' },
  { id: 'rxjs-concat', title: 'concatMap 顺序排队', category: '高阶映射', summary: '严格按顺序执行异步任务，确保前一个完成后再启动下一个' },
  { id: 'debounce', title: 'debounceTime(500)', category: '时间控制', summary: '停止发射数据达到指定时间后，才向下游发出最新值' },
  { id: 'audit', title: 'auditTime(10000)', category: '时间控制', summary: '在持续触发期间按固定时间窗口采样最新事件' },
  { id: 'distinct', title: 'distinctUntilChanged()', category: '过滤去重', summary: '过滤连续重复的相同值，避免对同一关键词重复发起请求' },
  { id: 'combine', title: 'combineLatest', category: '多流组合', summary: '聚合多个独立数据流的最新状态，任一源更新即输出最新快照' },
  { id: 'buffer', title: 'bufferTime(5000)', category: '高频批处理', summary: '按时间窗口收集高频数据，批量计算均值后降低视图渲染压力' },
  { id: 'scan', title: 'scan', category: '状态累积', summary: '类似数组的 reduce，在数据流上持续累积中间状态并逐步发射' },
  { id: 'catch-err', title: 'catchError', category: '错误恢复', summary: '捕获内部流错误并回退为安全值或 EMPTY，避免主数据流终止' },
];

export type SearchDelayMode = 'normal' | 'race' | 'error' | 'custom';

export interface SearchRequestConfig {
  delayMode: SearchDelayMode;
  customDelayMs: number;
  forceError: boolean;
}

export interface SearchResponse {
  requestId: number;
  keyword: string;
  delayMs: number;
  items: SearchItem[];
}

let searchSeq = 0;

export function computeSearchDelay(keyword: string, config: SearchRequestConfig): number {
  if (config.delayMode === 'normal') {
    return 320;
  }
  if (config.delayMode === 'race') {
    const trimmed = keyword.trim().toLowerCase();
    // Deliberately make shorter/earlier queries much slower than longer/later queries
    if (trimmed.length <= 1) return 2400;
    if (trimmed.length === 2) return 1500;
    if (trimmed === 'rxj') return 1100;
    return 280;
  }
  if (config.delayMode === 'error') {
    return 350;
  }
  return config.customDelayMs;
}

export interface MockRequestCallbacks {
  onStart?: (reqId: number, keyword: string, plannedDelayMs: number) => void;
  onAbort?: (reqId: number, keyword: string, elapsedMs: number) => void;
  onComplete?: (reqId: number, keyword: string, elapsedMs: number) => void;
  onError?: (reqId: number, keyword: string, message: string, elapsedMs: number) => void;
}

export function mockSearchFetch(
  keyword: string,
  config: SearchRequestConfig,
  signal?: AbortSignal,
  callbacks?: MockRequestCallbacks,
): Promise<SearchResponse> {
  searchSeq += 1;
  const reqId = searchSeq;
  const startAt = performance.now();
  const plannedDelayMs = computeSearchDelay(keyword, config);

  callbacks?.onStart?.(reqId, keyword, plannedDelayMs);

  return new Promise<SearchResponse>((resolve, reject) => {
    if (signal?.aborted) {
      const elapsed = Math.round(performance.now() - startAt);
      callbacks?.onAbort?.(reqId, keyword, elapsed);
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }

    const timer = window.setTimeout(() => {
      cleanup();
      const elapsed = Math.round(performance.now() - startAt);
      if (config.delayMode === 'error' || config.forceError || keyword.trim().toLowerCase() === 'error') {
        const errMsg = `HTTP 500: 搜索服务暂时不可用 (q="${keyword}")`;
        callbacks?.onError?.(reqId, keyword, errMsg, elapsed);
        reject(new Error(errMsg));
        return;
      }

      const q = keyword.trim().toLowerCase();
      const items = SEARCH_CATALOG.filter(
        (item) =>
          item.title.toLowerCase().includes(q) ||
          item.summary.toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q),
      );

      callbacks?.onComplete?.(reqId, keyword, elapsed);
      resolve({
        requestId: reqId,
        keyword,
        delayMs: elapsed,
        items,
      });
    }, plannedDelayMs);

    const onAbortSignal = () => {
      window.clearTimeout(timer);
      cleanup();
      const elapsed = Math.round(performance.now() - startAt);
      callbacks?.onAbort?.(reqId, keyword, elapsed);
      reject(new DOMException('Aborted', 'AbortError'));
    };

    const cleanup = () => {
      signal?.removeEventListener('abort', onAbortSignal);
    };

    signal?.addEventListener('abort', onAbortSignal, { once: true });
  });
}

export function mockSearch$(
  keyword: string,
  config: SearchRequestConfig,
  callbacks?: MockRequestCallbacks,
): Observable<SearchResponse> {
  return new Observable<SearchResponse>((subscriber) => {
    const controller = new AbortController();

    mockSearchFetch(keyword, config, controller.signal, callbacks)
      .then((res) => {
        if (!subscriber.closed) {
          subscriber.next(res);
          subscriber.complete();
        }
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        if (!subscriber.closed) {
          subscriber.error(err);
        }
      });

    return () => {
      controller.abort();
    };
  });
}

// ---------------- Dashboard Mock Sources ----------------

export interface DashboardAlert {
  id: number;
  level: 'INFO' | 'WARN' | 'CRITICAL';
  message: string;
  time: string;
}

let alertSeq = 0;

export function nextCpuSample(prev: number): number {
  const delta = Math.round((Math.random() - 0.48) * 18);
  return Math.max(12, Math.min(96, prev + delta));
}

export function nextMemorySample(prev: number): number {
  const delta = Math.round((Math.random() - 0.46) * 8);
  return Math.max(32, Math.min(92, prev + delta));
}

export function nextOnlineUsersSample(prev: number): number {
  const delta = Math.round((Math.random() - 0.45) * 45);
  return Math.max(180, Math.min(2400, prev + delta));
}

const ALERT_TEMPLATES: Array<{ level: DashboardAlert['level']; message: string }> = [
  { level: 'INFO', message: '边缘节点 cn-east-2 完成健康检查' },
  { level: 'WARN', message: '网关上游 P99 响应时间超过 240ms' },
  { level: 'CRITICAL', message: '订单消费队列积压达到阈值 (1,280 条)' },
  { level: 'INFO', message: 'WebSocket 网关连接池自动扩容 +2 实例' },
  { level: 'WARN', message: '缓存节点 Redis-03 命中率降至 86.4%' },
];

export function createAlertEvent(customMessage?: string, customLevel?: DashboardAlert['level']): DashboardAlert {
  alertSeq += 1;
  const tpl = ALERT_TEMPLATES[Math.floor(Math.random() * ALERT_TEMPLATES.length)];
  const now = new Date();
  const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
  return {
    id: alertSeq,
    level: customLevel ?? tpl.level,
    message: customMessage ?? tpl.message,
    time,
  };
}

// ---------------- Document Auto-Save Mock API ----------------

export interface SavePayload {
  taskId: number;
  triggerSource: 'debounce' | 'periodic' | 'manual';
  content: string;
  charCount: number;
  version: number;
}

export interface SaveApiConfig {
  delayMs: number;
  failNext: boolean;
}

export interface SaveCallbacks {
  onStart?: (payload: SavePayload, plannedDelayMs: number) => void;
  onAbort?: (payload: SavePayload, elapsedMs: number) => void;
  onSuccess?: (payload: SavePayload, elapsedMs: number) => void;
  onError?: (payload: SavePayload, errorMsg: string, elapsedMs: number) => void;
}

export interface SaveResult {
  taskId: number;
  version: number;
  savedAt: string;
  durationMs: number;
  charCount: number;
}

export function mockSaveDocumentFetch(
  payload: SavePayload,
  getConfig: () => SaveApiConfig,
  consumeFailFlag: () => boolean,
  signal?: AbortSignal,
  callbacks?: SaveCallbacks,
): Promise<SaveResult> {
  const startAt = performance.now();
  const { delayMs } = getConfig();

  callbacks?.onStart?.(payload, delayMs);

  return new Promise<SaveResult>((resolve, reject) => {
    if (signal?.aborted) {
      const elapsed = Math.round(performance.now() - startAt);
      callbacks?.onAbort?.(payload, elapsed);
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }

    const timer = window.setTimeout(() => {
      cleanup();
      const elapsed = Math.round(performance.now() - startAt);
      const shouldFail = consumeFailFlag();
      if (shouldFail) {
        const msg = `保存失败 (v${payload.version} · 模拟 503 网络超时)`;
        callbacks?.onError?.(payload, msg, elapsed);
        reject(new Error(msg));
        return;
      }

      const now = new Date();
      const savedAt = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
      callbacks?.onSuccess?.(payload, elapsed);
      resolve({
        taskId: payload.taskId,
        version: payload.version,
        savedAt,
        durationMs: elapsed,
        charCount: payload.charCount,
      });
    }, delayMs);

    const onAbortSignal = () => {
      window.clearTimeout(timer);
      cleanup();
      const elapsed = Math.round(performance.now() - startAt);
      callbacks?.onAbort?.(payload, elapsed);
      reject(new DOMException('Aborted', 'AbortError'));
    };

    const cleanup = () => {
      signal?.removeEventListener('abort', onAbortSignal);
    };

    signal?.addEventListener('abort', onAbortSignal, { once: true });
  });
}

export function mockSaveDocument$(
  payload: SavePayload,
  getConfig: () => SaveApiConfig,
  consumeFailFlag: () => boolean,
  callbacks?: SaveCallbacks,
): Observable<SaveResult> {
  return new Observable<SaveResult>((subscriber) => {
    const controller = new AbortController();

    mockSaveDocumentFetch(payload, getConfig, consumeFailFlag, controller.signal, callbacks)
      .then((res) => {
        if (!subscriber.closed) {
          subscriber.next(res);
          subscriber.complete();
        }
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        if (!subscriber.closed) {
          subscriber.error(err);
        }
      });

    return () => {
      controller.abort();
    };
  });
}
