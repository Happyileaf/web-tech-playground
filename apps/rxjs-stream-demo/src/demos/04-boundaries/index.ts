import {
  Observable,
  Subject,
  Subscription,
  concatMap,
  mergeMap,
  switchMap,
} from 'rxjs';
import type { DemoModule } from '../00-concepts';
import { byId, escapeHtml, icons } from '../../utils/dom';

type TaskStatus = 'queued' | 'running' | 'completed' | 'cancelled';

interface MapTask {
  label: string;
  status: TaskStatus;
  elapsedMs?: number;
}

const OPERATOR_ROWS = [
  { name: 'map', group: '数据转换', desc: '将流中的每个值映射转换为新值', scene: '提取 input.value、格式化响应数据' },
  { name: 'filter', group: '数据过滤', desc: '仅允许满足条件的值继续向下游流动', scene: '过滤空关键词、筛选特定 WebSocket 消息类型' },
  { name: 'debounceTime', group: '时间控制', desc: '停止产生新事件超过指定时间后发出最新值', scene: '搜索输入防抖、编辑器停止输入自动保存' },
  { name: 'auditTime', group: '时间控制', desc: '在持续产生事件时按固定时间窗口采样最新值', scene: '持续打字期间每 10 秒保存一次草稿' },
  { name: 'distinctUntilChanged', group: '过滤去重', desc: '过滤与上一次完全相同的连续重复值', scene: '避免相同搜索关键词重复请求后端' },
  { name: 'switchMap', group: '高阶并发', desc: '新任务到达时取消前一个未完成的内部流', scene: '搜索联想、详情页切换、最新状态查询' },
  { name: 'mergeMap', group: '高阶并发', desc: '允许多个内部异步任务同时并行执行', scene: '批量文件上传、互不依赖的并行接口调用' },
  { name: 'concatMap', group: '高阶并发', desc: '将内部任务排队，严格等待前一个完成再执行下一个', scene: '文档自动保存、有序写入队列' },
  { name: 'combineLatest', group: '多流组合', desc: '聚合多个流的最新值，任一源更新即输出最新组合', scene: '监控大屏、多筛选条件联动表格' },
  { name: 'merge', group: '多流组合', desc: '将多个相同目标的数据流汇聚为单一入口流', scene: '防抖 + 定时 + 手动按钮统一触发保存' },
  { name: 'bufferTime', group: '高频批处理', desc: '按时间窗口收集批量数据后打包发出', scene: '高频监控指标每 5 秒计算平均值降噪' },
  { name: 'scan', group: '状态累积', desc: '对流中的数据持续累加计算中间状态', scene: '实时累计统计、事件计数器' },
  { name: 'takeUntil', group: '生命周期', desc: '当通知流发出值时自动终止当前订阅', scene: '组件销毁时统一自动取消多个流订阅' },
  { name: 'catchError', group: '错误处理', desc: '捕获流中异常并返回兜底流或 EMPTY，防止主流死亡', scene: '单次搜索或保存失败时提示错误并保持后续可用' },
];

const BOUNDARY_ROWS = [
  { scene: '简单按钮点击 / 表单提交', choice: '原生 JavaScript', reason: '单次事件监听足够清晰，无需引入订阅与学习成本' },
  { scene: '一次性 HTTP 接口请求', choice: 'fetch / Promise / async-await', reason: 'Promise 天生代表单值异步，await 语义最直观' },
  { scene: '普通 CRUD 后台列表页面', choice: '通常不需要 RxJS', reason: '状态流转简单，原生或框架自身状态即可胜任' },
  { scene: '复杂搜索框（防抖+去重+防竞态）', choice: '推荐使用 RxJS', reason: 'switchMap + debounceTime 可统一消除定时器和竞态状态机' },
  { scene: '多数据源实时监控大屏', choice: '推荐使用 RxJS', reason: 'combineLatest 与 bufferTime 适合跨频率聚合与降频渲染' },
  { scene: 'WebSocket 消息分发与重连编排', choice: '推荐使用 RxJS', reason: 'filter/map/retry/Subject 易于构建结构化消息总线' },
  { scene: '多来源汇聚与有序异步任务队列', choice: '推荐使用 RxJS', reason: 'merge + concatMap 能清晰表达业务并发策略' },
];

const CHECK_QUESTIONS = [
  {
    q: '1. Observable 和 Promise 有什么核心区别？',
    a: 'Promise 代表未来的单一异步结果，创建即开始执行且不可取消；Observable 代表随时间产生零个、多个甚至无限个值的惰性数据流，支持管道组合与通过 unsubscribe() 取消。',
  },
  {
    q: '2. Observer 在 RxJS 中扮演什么角色？',
    a: 'Observer 是数据接收者（包含 next、error、complete 三个回调的对象），定义收到不同通知时的处理逻辑；它本身不生产数据，也不是 subscribe() 方法本身。',
  },
  {
    q: '3. subscribe() 的作用是什么？',
    a: '建立 Observable 与 Observer 之间的订阅连接，触发惰性 Observable 开始执行，并返回一个用于管理该订阅生命周期的 Subscription 对象。',
  },
  {
    q: '4. Subscription 和 Observer 有什么区别？',
    a: 'Observer 是传给 subscribe() 的回调集合，负责消费数据；Subscription 是 subscribe() 返回的句柄对象，负责管理连接生命周期（调用 unsubscribe() 解除订阅）。',
  },
  {
    q: '5. 为什么 RxJS 适合处理复杂异步事件流？',
    a: '它把 DOM 事件、定时器、HTTP 请求和 WebSocket 统一抽象为 Observable，通过声明式操作符组合数据过滤、时间窗口、并发控制和错误恢复，避免分散的全局变量与竞态 Bug。',
  },
  {
    q: '6. switchMap、mergeMap、concatMap 有什么区别？',
    a: '三者解决的不是语法问题而是并发策略：switchMap 新任务取消旧任务（最新优先）；mergeMap 多任务并行；concatMap 严格按顺序排队执行。',
  },
  {
    q: '7. 什么情况下原生 JavaScript 就足够了？',
    a: '简单按钮点击、一次性 fetch 请求、普通表单提交与常规 CRUD 页面，原生事件监听与 Promise 更轻量直观；不要为了使用 RxJS 而使用 RxJS。',
  },
];

export const boundariesDemo: DemoModule = {
  mount(container: HTMLElement): () => void {
    const trigger$ = new Subject<string>();
    const subs: Subscription[] = [];
    let taskCounter = 0;
    let taskDurationMs = 1200;
    let burstTimers: number[] = [];

    const laneState: Record<'switch' | 'merge' | 'concat', { tasks: MapTask[]; output: string[] }> = {
      switch: { tasks: [], output: [] },
      merge: { tasks: [], output: [] },
      concat: { tasks: [], output: [] },
    };

    container.innerHTML = `
      <div class="space-y-8">
        <!-- Header -->
        <section class="bg-white border border-slate-200 rounded-xl p-6">
          <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div class="space-y-1.5 max-w-3xl">
              <p class="text-xs font-medium text-slate-500">第六部分 · 核心操作符与适用边界 · 建议讲解时长 9 分钟</p>
              <h1 class="text-2xl font-semibold tracking-tight text-slate-900">三大并发操作符对比与 RxJS 适用边界</h1>
              <p class="text-sm text-slate-600">
                不要为了使用 RxJS 而使用 RxJS。操作符的选择本质上是业务并发策略的选择。
              </p>
            </div>
            <div class="flex items-center shrink-0">
              <button id="boundaries-reset-btn" class="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer">
                ${icons.reset}
                <span>重置演示</span>
              </button>
            </div>
          </div>
        </section>

        <!-- Interactive 3-Map Sandbox -->
        <section class="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <h2 class="text-lg font-semibold text-slate-900">01. 同源实时对比：switchMap vs mergeMap vs concatMap</h2>
              <p class="text-xs text-slate-500 mt-0.5">
                向同一个源 <code class="font-mono text-rose-700">Subject</code> 快速连续发射任务，实时观察三条真实 RxJS 管道的处理差异（每个异步任务耗时 <span id="map-dur-label" class="font-mono font-semibold text-slate-800">1200ms</span>）。
              </p>
            </div>
            <div class="flex flex-wrap items-center gap-2.5 shrink-0">
              <button id="map-emit-one" class="px-3.5 py-2 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer">
                发射单个任务
              </button>
              <button id="map-emit-burst" class="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-rose-600 hover:bg-rose-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer">
                ${icons.play}
                <span>连续发射 3 个任务 (A → B → C)</span>
              </button>
              <button id="map-reset-btn" class="px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer">
                清空轨道
              </button>
            </div>
          </div>

          <div class="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <!-- switchMap lane -->
            <div class="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
              <div class="flex items-center justify-between">
                <span class="text-sm font-semibold text-slate-900 font-mono">switchMap</span>
                <span class="text-xs text-rose-700 font-medium">最新任务优先</span>
              </div>
              <p class="text-xs text-slate-600">新任务到来时取消旧订阅 · 适合搜索请求、页面切换</p>
              <div id="lane-switch-tasks" class="space-y-1.5 min-h-[112px]"></div>
              <div class="pt-2 border-t border-slate-200 text-xs font-mono text-slate-700">
                最终输出：<span id="lane-switch-out" class="font-semibold text-emerald-700">—</span>
              </div>
            </div>

            <!-- mergeMap lane -->
            <div class="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
              <div class="flex items-center justify-between">
                <span class="text-sm font-semibold text-slate-900 font-mono">mergeMap</span>
                <span class="text-xs text-sky-700 font-medium">多任务并行</span>
              </div>
              <p class="text-xs text-slate-600">所有任务同时运行 · 适合批量上传、互不依赖查询</p>
              <div id="lane-merge-tasks" class="space-y-1.5 min-h-[112px]"></div>
              <div class="pt-2 border-t border-slate-200 text-xs font-mono text-slate-700">
                最终输出：<span id="lane-merge-out" class="font-semibold text-emerald-700">—</span>
              </div>
            </div>

            <!-- concatMap lane -->
            <div class="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
              <div class="flex items-center justify-between">
                <span class="text-sm font-semibold text-slate-900 font-mono">concatMap</span>
                <span class="text-xs text-amber-700 font-medium">顺序排队</span>
              </div>
              <p class="text-xs text-slate-600">等待前一个完成后启动下一个 · 适合自动保存、写入队列</p>
              <div id="lane-concat-tasks" class="space-y-1.5 min-h-[112px]"></div>
              <div class="pt-2 border-t border-slate-200 text-xs font-mono text-slate-700">
                最终输出：<span id="lane-concat-out" class="font-semibold text-emerald-700">—</span>
              </div>
            </div>
          </div>
        </section>

        <!-- Decision Matrix + Operator Reference -->
        <section class="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <!-- Decision Boundary Table -->
          <div class="xl:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div class="px-5 py-3.5 border-b border-slate-200 bg-slate-50/70">
              <h2 class="text-sm font-semibold text-slate-900">02. RxJS 与原生 JavaScript 选型边界</h2>
            </div>
            <div class="divide-y divide-slate-100">
              ${BOUNDARY_ROWS.map(
                (r) => `
                <div class="px-5 py-3.5 space-y-1">
                  <div class="flex items-center justify-between gap-3">
                    <span class="text-xs font-semibold text-slate-900">${escapeHtml(r.scene)}</span>
                    <span class="text-xs font-medium shrink-0 ${
                      r.choice.includes('RxJS') ? 'text-rose-700' : 'text-sky-700'
                    }">${escapeHtml(r.choice)}</span>
                  </div>
                  <p class="text-xs text-slate-500">${escapeHtml(r.reason)}</p>
                </div>
              `,
              ).join('')}
            </div>
          </div>

          <!-- Operator Reference Table -->
          <div class="xl:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div class="px-5 py-3.5 border-b border-slate-200 bg-slate-50/70">
              <h2 class="text-sm font-semibold text-slate-900">03. 本次分享涉及的核心操作符速查</h2>
            </div>
            <div class="overflow-x-auto">
              <table class="w-full text-left text-xs">
                <thead class="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <tr>
                    <th class="px-4 py-2.5 font-medium">操作符</th>
                    <th class="px-4 py-2.5 font-medium">分类</th>
                    <th class="px-4 py-2.5 font-medium">核心作用与业务场景</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100">
                  ${OPERATOR_ROWS.map(
                    (op) => `
                    <tr class="hover:bg-slate-50/60">
                      <td class="px-4 py-2.5 font-mono font-semibold text-rose-700 whitespace-nowrap">${escapeHtml(op.name)}</td>
                      <td class="px-4 py-2.5 text-slate-500 whitespace-nowrap">${escapeHtml(op.group)}</td>
                      <td class="px-4 py-2.5 text-slate-700">
                        <span>${escapeHtml(op.desc)}</span>
                        <span class="text-slate-400 ml-1">· ${escapeHtml(op.scene)}</span>
                      </td>
                    </tr>
                  `,
                  ).join('')}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        <!-- Post-talk Q&A Checklist -->
        <section class="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div class="flex items-center justify-between gap-4">
            <div>
              <h2 class="text-base font-semibold text-slate-900">04. 分享结束检验：听众核心问题自测</h2>
              <p class="text-xs text-slate-500 mt-0.5">点击任意问题展开参考要点，用于现场互动问答</p>
            </div>
            <button id="qa-toggle-all" class="text-xs font-medium text-rose-700 hover:text-rose-800 cursor-pointer whitespace-nowrap">
              展开 / 收起全部参考答案
            </button>
          </div>

          <div id="qa-list" class="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
            ${CHECK_QUESTIONS.map(
              (item, idx) => `
              <div class="bg-white">
                <button data-qa-btn="${idx}" class="w-full px-4 py-3 text-left flex items-center justify-between gap-4 hover:bg-slate-50 transition-colors cursor-pointer">
                  <span class="text-xs font-semibold text-slate-900">${escapeHtml(item.q)}</span>
                  <span class="text-slate-400 shrink-0">${icons.chevronDown}</span>
                </button>
                <div data-qa-ans="${idx}" class="hidden px-4 pb-3.5 text-xs text-slate-600 leading-relaxed bg-slate-50/60 border-t border-slate-100 pt-2.5">
                  ${escapeHtml(item.a)}
                </div>
              </div>
            `,
            ).join('')}
          </div>
        </section>
      </div>
    `;

    const renderLane = (key: 'switch' | 'merge' | 'concat') => {
      const tasksEl = byId(container, `lane-${key}-tasks`);
      const outEl = byId(container, `lane-${key}-out`);
      const state = laneState[key];

      if (state.tasks.length === 0) {
        tasksEl.innerHTML = `<div class="py-8 text-center text-xs text-slate-400">点击上方按钮发射异步任务</div>`;
      } else {
        tasksEl.innerHTML = state.tasks
          .slice(-6)
          .map((t) => {
            let statusBadge = `<span class="text-slate-500">◌ 排队中</span>`;
            if (t.status === 'running') {
              statusBadge = `<span class="text-amber-700 font-medium">● 执行中</span>`;
            } else if (t.status === 'completed') {
              statusBadge = `<span class="text-emerald-700 font-medium">✓ 完成 (${t.elapsedMs}ms)</span>`;
            } else if (t.status === 'cancelled') {
              statusBadge = `<span class="text-slate-400">✕ 已取消</span>`;
            }
            return `
              <div class="flex items-center justify-between px-3 py-1.5 bg-white border border-slate-200 rounded-md text-xs font-mono tabular-nums">
                <span class="font-semibold text-slate-900">任务 ${escapeHtml(t.label)}</span>
                <span class="font-sans">${statusBadge}</span>
              </div>
            `;
          })
          .join('');
      }

      outEl.textContent = state.output.length > 0 ? state.output.join(' → ') : '—';
    };

    const createInnerTask$ = (lane: 'switch' | 'merge' | 'concat', label: string, duration: number) =>
      new Observable<string>((subscriber) => {
        const start = performance.now();
        const existing = laneState[lane].tasks.find((t) => t.label === label);
        if (existing) {
          existing.status = 'running';
        }
        renderLane(lane);

        const timer = window.setTimeout(() => {
          const elapsed = Math.round(performance.now() - start);
          const task = laneState[lane].tasks.find((t) => t.label === label);
          if (task) {
            task.status = 'completed';
            task.elapsedMs = elapsed;
          }
          laneState[lane].output.push(label);
          renderLane(lane);
          subscriber.next(label);
          subscriber.complete();
        }, duration);

        return () => {
          window.clearTimeout(timer);
          const task = laneState[lane].tasks.find((t) => t.label === label);
          if (task && task.status === 'running') {
            task.status = 'cancelled';
            renderLane(lane);
          }
        };
      });

    // Wire 3 real RxJS pipelines on the same trigger$
    const subscribePipelines = () => {
      for (const s of subs) s.unsubscribe();
      subs.length = 0;
      subs.push(
        trigger$
          .pipe(switchMap((label) => createInnerTask$('switch', label, taskDurationMs)))
          .subscribe(),
        trigger$
          .pipe(mergeMap((label) => createInnerTask$('merge', label, taskDurationMs)))
          .subscribe(),
        trigger$
          .pipe(concatMap((label) => createInnerTask$('concat', label, taskDurationMs)))
          .subscribe(),
      );
    };
    subscribePipelines();

    const emitTask = (customLabel?: string) => {
      taskCounter += 1;
      const label = customLabel ?? `#${taskCounter}`;
      laneState.switch.tasks.push({ label, status: 'queued' });
      laneState.merge.tasks.push({ label, status: 'queued' });
      laneState.concat.tasks.push({ label, status: 'queued' });
      renderLane('switch');
      renderLane('merge');
      renderLane('concat');
      trigger$.next(label);
    };

    const clearBurst = () => {
      for (const id of burstTimers) window.clearTimeout(id);
      burstTimers = [];
    };

    byId(container, 'map-emit-one').addEventListener('click', () => emitTask());

    byId(container, 'map-emit-burst').addEventListener('click', () => {
      clearBurst();
      const round = Math.floor(taskCounter / 3) + 1;
      const prefix = round > 1 ? `${round}-` : '';
      taskCounter += 3;
      emitTask(`${prefix}A`);
      burstTimers.push(window.setTimeout(() => emitTask(`${prefix}B`), 320));
      burstTimers.push(window.setTimeout(() => emitTask(`${prefix}C`), 640));
    });

    const resetAll = () => {
      clearBurst();
      subscribePipelines();
      laneState.switch = { tasks: [], output: [] };
      laneState.merge = { tasks: [], output: [] };
      laneState.concat = { tasks: [], output: [] };
      taskCounter = 0;
      renderLane('switch');
      renderLane('merge');
      renderLane('concat');

      allOpen = false;
      qaListEl.querySelectorAll<HTMLElement>('[data-qa-ans]').forEach((el) => {
        el.classList.add('hidden');
      });
    };

    byId(container, 'map-reset-btn').addEventListener('click', resetAll);
    byId(container, 'boundaries-reset-btn').addEventListener('click', resetAll);

    // Q&A Accordion
    let allOpen = false;
    const qaListEl = byId(container, 'qa-list');
    qaListEl.addEventListener('click', (event) => {
      const btn = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-qa-btn]');
      if (!btn) return;
      const idx = btn.dataset.qaBtn;
      const ansEl = qaListEl.querySelector<HTMLElement>(`[data-qa-ans="${idx}"]`);
      ansEl?.classList.toggle('hidden');
    });

    byId(container, 'qa-toggle-all').addEventListener('click', () => {
      allOpen = !allOpen;
      qaListEl.querySelectorAll<HTMLElement>('[data-qa-ans]').forEach((el) => {
        el.classList.toggle('hidden', !allOpen);
      });
    });

    renderLane('switch');
    renderLane('merge');
    renderLane('concat');

    return () => {
      clearBurst();
      for (const sub of subs) sub.unsubscribe();
      trigger$.complete();
    };
  },
};
