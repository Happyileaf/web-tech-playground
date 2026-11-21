import {
  fromEvent,
  Observable,
  Subject,
  Subscription,
  filter,
  map,
  of,
  tap,
  type Subscriber,
} from 'rxjs';
import { byId, escapeHtml, icons } from '../../utils/dom';
import { StreamLogger, renderLogList } from '../../utils/logger';

export interface DemoModule {
  mount(container: HTMLElement): () => void;
}

type ConceptStep = 'compare' | 'lifecycle' | 'operators' | 'subject';
type LayoutMode = 'step' | 'all';

const STEP_META: Array<{ id: ConceptStep; label: string; badge: string }> = [
  { id: 'compare', label: '01. 简单对比', badge: 'Part 1' },
  { id: 'lifecycle', label: '02. 核心角色生命周期', badge: 'Part 2A' },
  { id: 'operators', label: '03. Operator 管道', badge: 'Part 2B' },
  { id: 'subject', label: '04. Subject 多播', badge: 'Part 2C' },
];

const CONCEPT_CHEATSHEET = [
  { term: 'Observable', role: '数据生产者', desc: '惰性定义并随时间产生数据流' },
  { term: 'Observer', role: '数据消费者', desc: '接收 next / error / complete 通知' },
  { term: 'subscribe()', role: '建立连接', desc: '触发 Observable 执行并返回句柄' },
  { term: 'Subscription', role: '管理句柄', desc: '通过 unsubscribe() 释放资源' },
  { term: 'Operator', role: '数据处理器', desc: '在 pipe() 中转换、过滤、编排流' },
  { term: 'Subject', role: '消息广播器', desc: '同时具备生产者与消费者能力' },
];

export const conceptsDemo: DemoModule = {
  mount(container: HTMLElement): () => void {
    const logger = new StreamLogger(60);
    const cleanups: Array<() => void> = [];
    let currentStep: ConceptStep = 'lifecycle';
    let layoutMode: LayoutMode = 'step';

    container.innerHTML = `
      <div class="space-y-6">
        <!-- Compact Header Bar -->
        <section class="bg-white border border-slate-200 rounded-xl px-6 py-5">
          <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div class="space-y-1 max-w-3xl">
              <p class="text-xs font-medium text-slate-500">第一部分 &amp; 第二部分 · 建议讲解时长 15 分钟</p>
              <h1 class="text-xl sm:text-2xl font-semibold tracking-tight text-slate-900">
                为什么需要 RxJS，以及核心概念是如何协作的
              </h1>
              <p class="text-sm text-slate-600">
                核心观点：RxJS 的价值不是替代简单事件监听，而是提供一种统一的方式组织、组合与控制异步数据流。
              </p>
            </div>

            <div class="flex flex-wrap items-center gap-3 shrink-0">
              <div class="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg" role="tablist" aria-label="布局模式切换">
                <button id="layout-mode-step" class="px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer bg-white text-slate-900 shadow-sm">
                  分步聚焦
                </button>
                <button id="layout-mode-all" class="px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer text-slate-600 hover:text-slate-900">
                  全部平铺
                </button>
              </div>

              <button id="concepts-reset-btn" class="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer">
                ${icons.reset}
                <span>重置演示</span>
              </button>
            </div>
          </div>
        </section>

        <!-- Balanced Two-Zone Sandbox Layout -->
        <div class="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <!-- Left Interactive Stage (8 cols) -->
          <div class="xl:col-span-8 space-y-5">
            <!-- Step Navigation Bar (visible in step mode) -->
            <div id="concepts-step-bar" class="bg-white border border-slate-200 rounded-xl p-2 flex flex-wrap sm:flex-nowrap items-center gap-1.5">
              ${STEP_META.map(
                (s) => `
                <button
                  data-step-tab="${s.id}"
                  class="flex-1 min-w-[140px] px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap text-center cursor-pointer ${
                    s.id === currentStep
                      ? 'bg-rose-600 text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                  }"
                >
                  ${escapeHtml(s.label)}
                </button>
              `,
              ).join('')}
            </div>

            <!-- Panel 01: Simple Click vs Complex Async -->
            <section data-step-panel="compare" class="hidden bg-white border border-slate-200 rounded-xl p-6 space-y-5">
              <div class="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2 pb-4 border-b border-slate-100">
                <div>
                  <h2 class="text-base font-semibold text-slate-900">01. 简单点击对比：何时不需要 RxJS？</h2>
                  <p class="text-xs text-slate-500 mt-0.5">两者完成完全相同的任务，简单事件监听原生 JS 更轻量</p>
                </div>
                <span class="text-xs text-slate-500 font-mono">Part 1 · 5 分钟</span>
              </div>

              <div class="grid grid-cols-1 md:grid-cols-2 gap-5 items-stretch">
                <!-- Native Click -->
                <div class="bg-slate-50 border border-slate-200 rounded-lg p-5 flex flex-col justify-between gap-4">
                  <div class="space-y-3">
                    <div class="flex items-center justify-between gap-2">
                      <span class="text-xs font-semibold text-sky-700">原生 · addEventListener</span>
                      <span class="text-xs font-mono text-slate-600 tabular-nums">点击 <strong id="native-click-count" class="text-slate-900">0</strong> 次</span>
                    </div>
                    <pre class="bg-slate-900 text-slate-100 rounded-lg p-3.5 text-xs font-mono leading-relaxed overflow-x-auto"><code>button.addEventListener('click', () =&gt; {
  count += 1;
});</code></pre>
                  </div>
                  <div class="flex items-center justify-between gap-3 pt-2 border-t border-slate-200/70">
                    <span class="text-xs text-slate-500">零依赖，直接明了</span>
                    <button id="native-click-btn" class="px-3.5 py-1.5 text-xs font-medium text-white bg-sky-600 hover:bg-sky-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer">
                      原生点击测试
                    </button>
                  </div>
                </div>

                <!-- RxJS Click -->
                <div class="bg-slate-50 border border-slate-200 rounded-lg p-5 flex flex-col justify-between gap-4">
                  <div class="space-y-3">
                    <div class="flex items-center justify-between gap-2">
                      <span class="text-xs font-semibold text-rose-700">RxJS · fromEvent</span>
                      <span class="text-xs font-mono text-slate-600 tabular-nums">点击 <strong id="rxjs-click-count" class="text-slate-900">0</strong> 次</span>
                    </div>
                    <pre class="bg-slate-900 text-slate-100 rounded-lg p-3.5 text-xs font-mono leading-relaxed overflow-x-auto"><code>fromEvent(button, 'click').subscribe(() =&gt; {
  count += 1;
});</code></pre>
                  </div>
                  <div class="flex items-center justify-between gap-3 pt-2 border-t border-slate-200/70">
                    <span class="text-xs text-slate-500">简单场景并无优势</span>
                    <button id="rxjs-click-btn" class="px-3.5 py-1.5 text-xs font-medium text-white bg-rose-600 hover:bg-rose-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer">
                      RxJS 点击测试
                    </button>
                  </div>
                </div>
              </div>

              <div class="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-2">
                <p class="text-xs font-semibold text-slate-900">何时需要引入 RxJS？当需求开始变得复杂：</p>
                <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs text-slate-600">
                  <span>· 输入防抖（500ms）</span>
                  <span>· 连续重复过滤</span>
                  <span>· 旧请求取消与防竞态</span>
                  <span>· 多源数据组合与销毁清理</span>
                </div>
              </div>
            </section>

            <!-- Panel 02: Observable / Observer / subscribe / Subscription -->
            <section data-step-panel="lifecycle" class="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
              <div class="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2 pb-4 border-b border-slate-100">
                <div>
                  <h2 class="text-base font-semibold text-slate-900">02. 核心角色实验室：Observable · Observer · subscribe · Subscription</h2>
                  <p class="text-xs text-slate-500 mt-0.5">手动触发订阅、数据发射与终止通知，区分生产者、接收者与管理句柄</p>
                </div>
                <span class="text-xs text-slate-500 font-mono">Part 2A</span>
              </div>

              <!-- Live 3-Node Flow Diagram -->
              <div class="grid grid-cols-1 md:grid-cols-3 gap-4 items-stretch">
                <div class="bg-slate-50 border border-slate-200 rounded-lg p-4 flex flex-col justify-between gap-3">
                  <div class="space-y-1.5">
                    <div class="flex items-center justify-between">
                      <span class="text-sm font-semibold text-slate-900">Observable</span>
                      <span class="text-xs text-slate-500">生产者</span>
                    </div>
                    <p class="text-xs text-slate-600 leading-relaxed">
                      惰性数据流；仅在调用 <code class="font-mono text-rose-700">subscribe()</code> 时开始执行内部逻辑。
                    </p>
                  </div>
                  <div class="pt-2 border-t border-slate-200/70 text-xs font-mono text-slate-600 tabular-nums flex justify-between">
                    <span>已发射次数</span>
                    <strong id="obs-emit-count" class="text-slate-900">0</strong>
                  </div>
                </div>

                <div class="bg-slate-50 border border-slate-200 rounded-lg p-4 flex flex-col justify-between gap-3">
                  <div class="space-y-2">
                    <div class="flex items-center justify-between">
                      <span class="text-sm font-semibold text-slate-900">Observer</span>
                      <span class="text-xs text-slate-500">接收者</span>
                    </div>
                    <div class="space-y-1 text-xs font-mono">
                      <div class="flex justify-between">
                        <span class="text-slate-500">next():</span>
                        <span id="obs-last-next" class="text-emerald-700 font-semibold">—</span>
                      </div>
                      <div class="flex justify-between">
                        <span class="text-slate-500">error():</span>
                        <span id="obs-last-error" class="text-red-700 font-semibold">—</span>
                      </div>
                      <div class="flex justify-between">
                        <span class="text-slate-500">complete():</span>
                        <span id="obs-last-complete" class="text-sky-700 font-semibold">未触发</span>
                      </div>
                    </div>
                  </div>
                  <div class="pt-2 border-t border-slate-200/70 text-[11px] text-slate-500">
                    传给 subscribe() 的回调对象
                  </div>
                </div>

                <div class="bg-slate-50 border border-slate-200 rounded-lg p-4 flex flex-col justify-between gap-3">
                  <div class="space-y-2">
                    <div class="flex items-center justify-between">
                      <span class="text-sm font-semibold text-slate-900">Subscription</span>
                      <span class="text-xs text-slate-500">管理句柄</span>
                    </div>
                    <p id="sub-status-text" class="text-xs font-medium text-slate-600">
                      ○ 尚未建立订阅
                    </p>
                  </div>
                  <div class="pt-2 border-t border-slate-200/70 text-xs font-mono text-slate-600 flex justify-between">
                    <span>closed 状态</span>
                    <strong id="sub-closed-flag" class="text-slate-900">true</strong>
                  </div>
                </div>
              </div>

              <!-- Step Action Bar -->
              <div class="space-y-2.5 pt-1">
                <div class="flex items-center justify-between">
                  <span class="text-xs font-semibold text-slate-800">交互控制（按 1 → 2 → 3/4 顺序操作）</span>
                  <span class="text-xs text-slate-500">观察右侧实时通知与 teardown 清理日志</span>
                </div>
                <div class="flex flex-wrap items-center gap-2">
                  <button id="btn-obs-subscribe" class="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-rose-600 hover:bg-rose-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer">
                    ${icons.play}
                    <span>1. 建立订阅 subscribe()</span>
                  </button>
                  <button id="btn-obs-next" class="px-3.5 py-2 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer" disabled>
                    2. 发送 next(值)
                  </button>
                  <button id="btn-obs-error" class="px-3.5 py-2 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 disabled:opacity-40 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer" disabled>
                    3a. error()
                  </button>
                  <button id="btn-obs-complete" class="px-3.5 py-2 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 disabled:opacity-40 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer" disabled>
                    3b. complete()
                  </button>
                  <button id="btn-obs-unsubscribe" class="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 disabled:opacity-40 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer" disabled>
                    4. unsubscribe()
                  </button>
                </div>
              </div>

              <!-- Code Reference -->
              <pre class="bg-slate-900 text-slate-100 rounded-lg p-4 text-xs font-mono leading-relaxed overflow-x-auto"><code>const observable$ = new Observable(subscriber =&gt; {
  subscriber.next(1);
  return () =&gt; console.log('资源清理 teardown 执行');
});
const observer = {
  next: value =&gt; console.log('数据:', value),
  error: err =&gt; console.error('错误:', err),
  complete: () =&gt; console.log('完成')
};
const subscription = observable$.subscribe(observer);</code></pre>
            </section>

            <!-- Panel 03: Operator Pipe -->
            <section data-step-panel="operators" class="hidden bg-white border border-slate-200 rounded-xl p-6 space-y-5">
              <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
                <div>
                  <h2 class="text-base font-semibold text-slate-900">03. Operator 操作符管道：pipe(map, filter)</h2>
                  <p class="text-xs text-slate-500 mt-0.5">数据到达 Observer 之前依次经过操作符转换与过滤</p>
                </div>
                <button id="btn-run-pipe" class="px-4 py-2 text-xs font-medium text-white bg-rose-600 hover:bg-rose-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer">
                  运行 of(1, 2, 3, 4, 5)
                </button>
              </div>

              <div class="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                <div class="lg:col-span-5">
                  <pre class="bg-slate-900 text-slate-100 rounded-lg p-4 text-xs font-mono leading-relaxed overflow-x-auto"><code>of(1, 2, 3, 4, 5).pipe(
  map(value =&gt; value * 2),
  filter(value =&gt; value &gt; 5)
).subscribe(value =&gt; {
  console.log(value);
});</code></pre>
                </div>
                <div class="lg:col-span-7 border border-slate-200 rounded-lg overflow-hidden">
                  <div class="grid grid-cols-4 bg-slate-50 border-b border-slate-200 px-3 py-2 text-xs font-medium text-slate-600">
                    <span>原始输入</span>
                    <span>map (×2)</span>
                    <span>filter (&gt;5)</span>
                    <span>Observer 接收</span>
                  </div>
                  <div id="pipe-rows" class="divide-y divide-slate-100 text-xs font-mono">
                    <div class="px-3 py-6 text-center text-slate-400">点击右上角按钮执行真实 RxJS pipe()</div>
                  </div>
                </div>
              </div>
            </section>

            <!-- Panel 04: Subject Multicast -->
            <section data-step-panel="subject" class="hidden bg-white border border-slate-200 rounded-xl p-6 space-y-5">
              <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
                <div>
                  <h2 class="text-base font-semibold text-slate-900">04. Subject：既是生产者，也是消费者</h2>
                  <p class="text-xs text-slate-500 mt-0.5">支持手动调用 next() 向所有活跃订阅者广播同一份事件</p>
                </div>
                <button id="btn-subject-next" class="px-4 py-2 text-xs font-medium text-white bg-rose-600 hover:bg-rose-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer">
                  广播 subject.next()
                </button>
              </div>

              <div class="grid grid-cols-1 sm:grid-cols-3 gap-4" id="subject-subscribers">
                <!-- Populated dynamically -->
              </div>

              <pre class="bg-slate-900 text-slate-100 rounded-lg p-4 text-xs font-mono leading-relaxed overflow-x-auto"><code>const subject = new Subject&lt;number&gt;();
subject.subscribe(value =&gt; console.log('订阅者 A:', value));
subject.subscribe(value =&gt; console.log('订阅者 B:', value));
subject.next(100);</code></pre>
            </section>
          </div>

          <!-- Right Persistent Live Log & Concept Reference Deck (4 cols) -->
          <aside class="xl:col-span-4 xl:sticky xl:top-24 space-y-5">
            <!-- Live Log Panel -->
            <div class="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div class="px-4 py-3 border-b border-slate-200 flex items-center justify-between bg-slate-50/70">
                <span class="text-xs font-semibold text-slate-800">实时运行日志（跨实验共享）</span>
                <button id="concepts-clear-log" class="text-xs text-slate-500 hover:text-slate-900 cursor-pointer">清空</button>
              </div>
              <div id="concepts-log-list" class="h-[580px] overflow-y-auto custom-scroll"></div>
            </div>

            <!-- Section 4.8 Summary Cheat Sheet -->
            <div class="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div class="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between">
                <span class="text-xs font-semibold text-slate-800">核心概念职责速查</span>
                <span class="text-[11px] text-slate-500">点击条目跳转对应实验</span>
              </div>
              <div class="divide-y divide-slate-100 text-xs" id="concepts-cheatsheet">
                ${CONCEPT_CHEATSHEET.map((item) => {
                  const targetStep: ConceptStep =
                    item.term === 'Operator'
                      ? 'operators'
                      : item.term === 'Subject'
                        ? 'subject'
                        : 'lifecycle';
                  return `
                    <button data-jump-step="${targetStep}" class="w-full px-4 py-2.5 text-left hover:bg-slate-50 transition-colors flex items-baseline justify-between gap-3 cursor-pointer">
                      <div class="min-w-0">
                        <span class="font-mono font-semibold text-rose-700">${escapeHtml(item.term)}</span>
                        <span class="text-slate-500 ml-1.5">${escapeHtml(item.desc)}</span>
                      </div>
                      <span class="text-[11px] font-medium text-slate-500 shrink-0">${escapeHtml(item.role)}</span>
                    </button>
                  `;
                }).join('')}
              </div>
            </div>
          </aside>
        </div>
      </div>
    `;

    // ---- Step & Layout Mode Management ----
    const stepBarEl = byId(container, 'concepts-step-bar');
    const btnLayoutStep = byId<HTMLButtonElement>(container, 'layout-mode-step');
    const btnLayoutAll = byId<HTMLButtonElement>(container, 'layout-mode-all');
    const stepPanels = container.querySelectorAll<HTMLElement>('[data-step-panel]');
    const stepTabs = container.querySelectorAll<HTMLButtonElement>('[data-step-tab]');

    const syncLayout = () => {
      const isStepMode = layoutMode === 'step';
      stepBarEl.classList.toggle('hidden', !isStepMode);

      btnLayoutStep.className = isStepMode
        ? 'px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer bg-white text-slate-900 shadow-sm'
        : 'px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer text-slate-600 hover:text-slate-900';
      btnLayoutAll.className = !isStepMode
        ? 'px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer bg-white text-slate-900 shadow-sm'
        : 'px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer text-slate-600 hover:text-slate-900';

      stepTabs.forEach((tab) => {
        const active = tab.dataset.stepTab === currentStep;
        tab.className = `flex-1 min-w-[140px] px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap text-center cursor-pointer ${
          active
            ? 'bg-rose-600 text-white shadow-sm'
            : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
        }`;
      });

      stepPanels.forEach((panel) => {
        const panelId = panel.dataset.stepPanel as ConceptStep;
        const shouldShow = !isStepMode || panelId === currentStep;
        panel.classList.toggle('hidden', !shouldShow);
      });
    };

    stepBarEl.addEventListener('click', (event) => {
      const tab = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-step-tab]');
      if (!tab) return;
      currentStep = tab.dataset.stepTab as ConceptStep;
      syncLayout();
    });

    byId(container, 'concepts-cheatsheet').addEventListener('click', (event) => {
      const btn = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-jump-step]');
      if (!btn) return;
      const target = btn.dataset.jumpStep as ConceptStep;
      currentStep = target;
      if (layoutMode === 'all') {
        const panel = container.querySelector<HTMLElement>(`[data-step-panel="${target}"]`);
        panel?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else {
        syncLayout();
      }
    });

    btnLayoutStep.addEventListener('click', () => {
      layoutMode = 'step';
      syncLayout();
    });

    btnLayoutAll.addEventListener('click', () => {
      layoutMode = 'all';
      syncLayout();
    });

    // ---- Wire Part 1: Simple click comparison ----
    let nativeCount = 0;
    let rxjsCount = 0;
    const nativeCountEl = byId(container, 'native-click-count');
    const rxjsCountEl = byId(container, 'rxjs-click-count');
    const nativeBtn = byId<HTMLButtonElement>(container, 'native-click-btn');
    const rxjsBtn = byId<HTMLButtonElement>(container, 'rxjs-click-btn');

    const onNativeClick = () => {
      nativeCount += 1;
      nativeCountEl.textContent = String(nativeCount);
      logger.log('NATIVE', `button click -> count = ${nativeCount}`, 'info');
    };
    nativeBtn.addEventListener('click', onNativeClick);
    cleanups.push(() => nativeBtn.removeEventListener('click', onNativeClick));

    const clickSub = fromEvent(rxjsBtn, 'click').subscribe(() => {
      rxjsCount += 1;
      rxjsCountEl.textContent = String(rxjsCount);
      logger.log('RXJS', `fromEvent(click) -> count = ${rxjsCount}`, 'info');
    });
    cleanups.push(() => clickSub.unsubscribe());

    // ---- Wire Part 2A: Observable / Observer / Subscription sandbox ----
    let activeSubscriber: Subscriber<number> | null = null;
    let activeSubscription: Subscription | null = null;
    let emitSeq = 0;

    const emitCountEl = byId(container, 'obs-emit-count');
    const lastNextEl = byId(container, 'obs-last-next');
    const lastErrorEl = byId(container, 'obs-last-error');
    const lastCompleteEl = byId(container, 'obs-last-complete');
    const subStatusEl = byId(container, 'sub-status-text');
    const subClosedEl = byId(container, 'sub-closed-flag');

    const btnSub = byId<HTMLButtonElement>(container, 'btn-obs-subscribe');
    const btnNext = byId<HTMLButtonElement>(container, 'btn-obs-next');
    const btnErr = byId<HTMLButtonElement>(container, 'btn-obs-error');
    const btnComplete = byId<HTMLButtonElement>(container, 'btn-obs-complete');
    const btnUnsub = byId<HTMLButtonElement>(container, 'btn-obs-unsubscribe');

    const syncControls = () => {
      const isOpen = Boolean(activeSubscription && !activeSubscription.closed);
      btnSub.disabled = isOpen;
      btnNext.disabled = !isOpen;
      btnErr.disabled = !isOpen;
      btnComplete.disabled = !isOpen;
      btnUnsub.disabled = !isOpen;
      subClosedEl.textContent = String(!isOpen);
    };

    const startSubscription = () => {
      if (activeSubscription && !activeSubscription.closed) return;

      emitSeq = 0;
      emitCountEl.textContent = '0';
      lastNextEl.textContent = '—';
      lastErrorEl.textContent = '—';
      lastCompleteEl.textContent = '未触发';

      const observable$ = new Observable<number>((subscriber) => {
        activeSubscriber = subscriber;
        logger.log('RXJS', 'Observable 内部订阅函数开始执行 (已建立连接)', 'info');

        return () => {
          logger.log('SYSTEM', 'Observable teardown 清理函数执行 (释放资源)', 'muted');
        };
      });

      subStatusEl.textContent = '● 订阅中 (活跃)';
      subStatusEl.className = 'text-xs font-medium text-emerald-700';

      activeSubscription = observable$.subscribe({
        next: (value) => {
          lastNextEl.textContent = String(value);
          logger.log('OBSERVER', `next(${value}) 收到数据`, 'success');
        },
        error: (err: Error) => {
          lastErrorEl.textContent = err.message;
          subStatusEl.textContent = '✕ 已因 error() 终止';
          subStatusEl.className = 'text-xs font-medium text-red-700';
          activeSubscriber = null;
          logger.log('OBSERVER', `error("${err.message}") 收到错误通知，流终止`, 'error');
          syncControls();
        },
        complete: () => {
          lastCompleteEl.textContent = '已完成';
          subStatusEl.textContent = '✓ 已正常 complete()';
          subStatusEl.className = 'text-xs font-medium text-sky-700';
          activeSubscriber = null;
          logger.log('OBSERVER', 'complete() 收到完成通知，流结束', 'info');
          syncControls();
        },
      });

      syncControls();
    };

    btnSub.addEventListener('click', startSubscription);
    btnNext.addEventListener('click', () => {
      if (!activeSubscriber) return;
      emitSeq += 1;
      emitCountEl.textContent = String(emitSeq);
      logger.log('RXJS', `subscriber.next(${emitSeq}) 发射数据`, 'info');
      activeSubscriber.next(emitSeq);
    });
    btnErr.addEventListener('click', () => {
      if (!activeSubscriber) return;
      logger.log('RXJS', 'subscriber.error(new Error("连接中断"))', 'warn');
      activeSubscriber.error(new Error('连接中断'));
    });
    btnComplete.addEventListener('click', () => {
      if (!activeSubscriber) return;
      logger.log('RXJS', 'subscriber.complete()', 'info');
      activeSubscriber.complete();
    });
    btnUnsub.addEventListener('click', () => {
      if (!activeSubscription || activeSubscription.closed) return;
      activeSubscription.unsubscribe();
      activeSubscriber = null;
      subStatusEl.textContent = '○ 已主动 unsubscribe()';
      subStatusEl.className = 'text-xs font-medium text-slate-600';
      logger.log('SYSTEM', '调用 subscription.unsubscribe() 主动取消订阅', 'warn');
      syncControls();
    });

    cleanups.push(() => {
      activeSubscription?.unsubscribe();
    });

    // ---- Wire Part 2B: Operator Pipe Lab ----
    const pipeRowsEl = byId(container, 'pipe-rows');
    const btnRunPipe = byId<HTMLButtonElement>(container, 'btn-run-pipe');

    const runPipeDemo = () => {
      const trace: Array<{ raw: number; mapped: number; passed: boolean }> = [];
      let currentRaw = 0;

      of(1, 2, 3, 4, 5)
        .pipe(
          tap((v) => {
            currentRaw = v;
          }),
          map((v) => v * 2),
          tap((mapped) => {
            trace.push({ raw: currentRaw, mapped, passed: mapped > 5 });
          }),
          filter((v) => v > 5),
        )
        .subscribe({
          next: (val) => {
            logger.log('OBSERVER', `pipe 输出 -> ${val}`, 'success');
          },
          complete: () => {
            logger.log('OBSERVER', 'of(1..5).pipe(map, filter) 完成', 'info');
          },
        });

      pipeRowsEl.innerHTML = trace
        .map((row) => {
          const badge = row.passed
            ? `<span class="text-emerald-700 font-semibold">接收 ${row.mapped}</span>`
            : `<span class="text-slate-400">已过滤 (≤ 5)</span>`;
          const filterText = row.passed ? '通过' : '拦截';
          return `
            <div class="grid grid-cols-4 px-3 py-2 items-center ${row.passed ? 'bg-emerald-50/40' : 'text-slate-400'}">
              <span>${row.raw}</span>
              <span>${row.mapped}</span>
              <span>${filterText}</span>
              <span>${badge}</span>
            </div>
          `;
        })
        .join('');
    };

    btnRunPipe.addEventListener('click', runPipeDemo);

    // ---- Wire Part 2C: Subject Multicast Lab ----
    let subject$ = new Subject<number>();
    let broadcastVal = 100;
    const subContainer = byId(container, 'subject-subscribers');

    interface SubNode {
      id: 'A' | 'B' | 'C';
      subscription: Subscription | null;
      values: number[];
    }

    const subNodes: SubNode[] = [
      { id: 'A', subscription: null, values: [] },
      { id: 'B', subscription: null, values: [] },
      { id: 'C', subscription: null, values: [] },
    ];

    const renderSubscribers = () => {
      subContainer.innerHTML = subNodes
        .map((node) => {
          const isSubscribed = Boolean(node.subscription && !node.subscription.closed);
          const recent = node.values.length > 0 ? node.values.slice(-3).join(', ') : '暂无数据';
          return `
            <div class="border border-slate-200 rounded-lg p-4 bg-slate-50 space-y-3">
              <div class="flex items-center justify-between gap-2">
                <span class="text-xs font-semibold text-slate-900">订阅者 ${node.id}</span>
                <span class="text-xs ${isSubscribed ? 'text-emerald-700 font-medium' : 'text-slate-400'}">
                  ${isSubscribed ? '● 在线' : '○ 离线'}
                </span>
              </div>
              <div class="text-xs font-mono text-slate-600 truncate" title="${escapeHtml(recent)}">
                收到: ${escapeHtml(recent)}
              </div>
              <button data-sub-toggle="${node.id}" class="w-full py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                isSubscribed
                  ? 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                  : 'bg-slate-900 text-white border-slate-900 hover:bg-slate-800'
              }">
                ${isSubscribed ? '取消订阅' : '加入订阅'}
              </button>
            </div>
          `;
        })
        .join('');
    };

    const toggleSubscriber = (id: 'A' | 'B' | 'C') => {
      const node = subNodes.find((n) => n.id === id);
      if (!node) return;
      if (node.subscription && !node.subscription.closed) {
        node.subscription.unsubscribe();
        node.subscription = null;
        logger.log('SYSTEM', `订阅者 ${id} 已取消订阅 Subject`, 'muted');
      } else {
        node.subscription = subject$.subscribe((val) => {
          node.values.push(val);
          logger.log('OBSERVER', `订阅者 ${id} 收到广播值: ${val}`, 'success');
          renderSubscribers();
        });
        logger.log('RXJS', `订阅者 ${id} 已订阅 Subject`, 'info');
      }
      renderSubscribers();
    };

    toggleSubscriber('A');
    toggleSubscriber('B');

    const onSubContainerClick = (event: Event) => {
      const target = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-sub-toggle]');
      if (!target) return;
      const id = target.dataset.subToggle as 'A' | 'B' | 'C' | undefined;
      if (id) toggleSubscriber(id);
    };
    subContainer.addEventListener('click', onSubContainerClick);
    cleanups.push(() => subContainer.removeEventListener('click', onSubContainerClick));

    const btnSubjectNext = byId<HTMLButtonElement>(container, 'btn-subject-next');
    btnSubjectNext.addEventListener('click', () => {
      logger.log('RXJS', `subject.next(${broadcastVal}) 广播`, 'info');
      subject$.next(broadcastVal);
      broadcastVal += 100;
    });

    cleanups.push(() => {
      for (const node of subNodes) {
        node.subscription?.unsubscribe();
      }
      subject$.complete();
    });

    // ---- Log Binding & Reset ----
    const logListEl = byId(container, 'concepts-log-list');
    const unsubLogger = logger.subscribe((entries) => renderLogList(logListEl, entries));
    cleanups.push(unsubLogger);

    byId(container, 'concepts-clear-log').addEventListener('click', () => logger.clear());

    byId(container, 'concepts-reset-btn').addEventListener('click', () => {
      nativeCount = 0;
      rxjsCount = 0;
      nativeCountEl.textContent = '0';
      rxjsCountEl.textContent = '0';

      activeSubscription?.unsubscribe();
      activeSubscriber = null;
      activeSubscription = null;
      emitSeq = 0;
      emitCountEl.textContent = '0';
      lastNextEl.textContent = '—';
      lastErrorEl.textContent = '—';
      lastCompleteEl.textContent = '未触发';
      subStatusEl.textContent = '○ 尚未建立订阅';
      subStatusEl.className = 'text-xs font-medium text-slate-600';
      syncControls();

      runPipeDemo();

      for (const node of subNodes) {
        node.subscription?.unsubscribe();
        node.subscription = null;
        node.values = [];
      }
      subject$.complete();
      subject$ = new Subject<number>();
      broadcastVal = 100;
      toggleSubscriber('A');
      toggleSubscriber('B');

      logger.clear();
      logger.log('SYSTEM', '概念沙盒已重置', 'info');
    });

    // Initial state
    syncLayout();
    runPipeDemo();
    logger.log('SYSTEM', '核心概念实验室已就绪', 'info');

    return () => {
      for (const fn of cleanups) fn();
    };
  },
};
