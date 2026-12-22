import type {
  DataSemantic,
  MeasurementMetric,
  MethodCategory,
} from './types';

export interface MethodDefinition {
  id: string;
  name: string;
  category: MethodCategory;
  categoryLabel: string;
  kind: 'engine' | 'observer';
  description: string;
  semantic: DataSemantic;
  semanticLabel: string;
  metrics: MeasurementMetric[];
  supportsPause: boolean;
  /** 是否会产生实际网络流量（用于实验执行顺序与报告说明） */
  generatesTraffic: boolean;
}

const CATEGORY_LABELS: Record<MethodCategory, string> = {
  active: '主动测量',
  passive: '被动观测',
  native: '浏览器原生 API',
  'third-party': '第三方引擎',
};

export const METHOD_DEFINITIONS: MethodDefinition[] = [
  {
    id: 'A01',
    name: 'HTTP 下载测速',
    category: 'active',
    categoryLabel: CATEGORY_LABELS.active,
    kind: 'engine',
    description: '通过 HTTP 流式下载高熵测试数据，计算窗口吞吐量与平均下载速度。',
    semantic: 'active-throughput',
    semanticLabel: '主动实测吞吐',
    metrics: ['download'],
    supportsPause: true,
    generatesTraffic: true,
  },
  {
    id: 'A02',
    name: 'HTTP 上传测速',
    category: 'active',
    categoryLabel: CATEGORY_LABELS.active,
    kind: 'engine',
    description: '通过 XMLHttpRequest 上传随机数据并监听 upload.onprogress，计算上传吞吐量与停滞。',
    semantic: 'active-throughput',
    semanticLabel: '主动实测吞吐',
    metrics: ['upload'],
    supportsPause: true,
    generatesTraffic: true,
  },
  {
    id: 'A03',
    name: 'HTTP RTT 测量',
    category: 'active',
    categoryLabel: CATEGORY_LABELS.active,
    kind: 'engine',
    description: '周期性发送轻量 HTTP 请求，记录 RTT、抖动、超时与失败情况。',
    semantic: 'active-latency',
    semanticLabel: '主动实测延迟',
    metrics: ['rtt', 'jitter'],
    supportsPause: true,
    generatesTraffic: true,
  },
  {
    id: 'P01',
    name: 'Resource Timing',
    category: 'passive',
    categoryLabel: CATEGORY_LABELS.passive,
    kind: 'observer',
    description: '通过 PerformanceObserver 观察真实资源加载的 DNS、TCP、TLS、TTFB 与传输耗时。',
    semantic: 'business-resource',
    semanticLabel: '业务观测（资源加载）',
    metrics: ['download'],
    supportsPause: false,
    generatesTraffic: false,
  },
  {
    id: 'P02',
    name: 'Fetch / XHR 监控',
    category: 'passive',
    categoryLabel: CATEGORY_LABELS.passive,
    kind: 'observer',
    description: '封装 Fetch 与 XMLHttpRequest，采集真实请求的耗时、状态码、成功与失败。',
    semantic: 'business-request',
    semanticLabel: '业务观测（请求耗时）',
    metrics: ['rtt'],
    supportsPause: false,
    generatesTraffic: false,
  },
  {
    id: 'P03',
    name: '上传过程监控',
    category: 'passive',
    categoryLabel: CATEGORY_LABELS.passive,
    kind: 'observer',
    description: '模拟真实业务上传（优先 WebM Blob），持续观察上传速度、停滞与中断。',
    semantic: 'business-upload',
    semanticLabel: '业务观测（上传过程）',
    metrics: ['upload'],
    supportsPause: false,
    generatesTraffic: true,
  },
  {
    id: 'N01',
    name: 'Network Information API',
    category: 'native',
    categoryLabel: CATEGORY_LABELS.native,
    kind: 'observer',
    description: '读取 navigator.connection 的 effectiveType、downlink、rtt、saveData，并监听 change 事件。',
    semantic: 'browser-estimate',
    semanticLabel: '浏览器估算',
    metrics: ['download', 'rtt'],
    supportsPause: false,
    generatesTraffic: false,
  },
  {
    id: 'N02',
    name: 'Navigator Online / Offline',
    category: 'native',
    categoryLabel: CATEGORY_LABELS.native,
    kind: 'observer',
    description: '观察 navigator.onLine 状态以及 online / offline 事件触发时间。',
    semantic: 'browser-connectivity',
    semanticLabel: '浏览器连通性状态',
    metrics: [],
    supportsPause: false,
    generatesTraffic: false,
  },
  {
    id: 'C01',
    name: 'Cloudflare Speed Test',
    category: 'third-party',
    categoryLabel: CATEGORY_LABELS['third-party'],
    kind: 'engine',
    description: '通过适配器封装 @cloudflare/speedtest，测量 Cloudflare Edge 的下载、上传、延迟与抖动。',
    semantic: 'third-party-throughput',
    semanticLabel: '第三方实测（Cloudflare Edge）',
    metrics: ['download', 'upload', 'rtt', 'jitter'],
    supportsPause: true,
    generatesTraffic: true,
  },
];

export const METHOD_MAP: Record<string, MethodDefinition> = METHOD_DEFINITIONS.reduce<
  Record<string, MethodDefinition>
>((map, method) => {
  map[method.id] = method;
  return map;
}, {});

export const ACTIVE_METHOD_IDS = METHOD_DEFINITIONS.filter(
  (method) => method.kind === 'engine',
).map((method) => method.id);

export const OBSERVER_METHOD_IDS = METHOD_DEFINITIONS.filter(
  (method) => method.kind === 'observer',
).map((method) => method.id);

export const getMethodDefinition = (methodId: string): MethodDefinition | undefined =>
  METHOD_MAP[methodId];

export const getMethodName = (methodId: string): string =>
  METHOD_MAP[methodId]?.name ?? methodId;

export const getMethodSemanticLabel = (methodId: string): string =>
  METHOD_MAP[methodId]?.semanticLabel ?? '未知来源';
