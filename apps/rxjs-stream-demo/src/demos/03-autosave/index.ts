import { AUTOSAVE_NATIVE_CODE, AUTOSAVE_RXJS_CODE } from '../../common/code-snippets';
import type { SaveApiConfig, SavePayload, SaveResult } from '../../common/mock-api';
import type { DemoModule } from '../00-concepts';
import { byId, escapeHtml, icons } from '../../utils/dom';
import { StreamLogger, renderLogList } from '../../utils/logger';
import {
  mountNativeAutoSave,
  type AutoSaveHooks,
  type SaveConcurrencyStrategy,
} from './native';
import { mountRxjsAutoSave } from './rxjs';

type ImplMode = 'rxjs' | 'native';

interface SaveTaskRow {
  taskId: number;
  version: number;
  triggerSource: SavePayload['triggerSource'];
  charCount: number;
  status: 'queued' | 'saving' | 'saved' | 'aborted' | 'error';
  elapsedMs: number | null;
  note: string;
}

export const autoSaveDemo: DemoModule = {
  mount(container: HTMLElement): () => void {
    const logger = new StreamLogger(80);
    let implMode: ImplMode = 'rxjs';
    let strategy: SaveConcurrencyStrategy = 'concatMap';
    let isSubscribed = true;
    let delayMs = 1800;
    let periodicMs = 10000;
    let failNextSave = false;
    let docVersion = 0;
    let taskSeq = 0;
    let lastSavedResult: SaveResult | null = null;
    let lastErrorMsg: string | null = null;
    let taskRows: SaveTaskRow[] = [];
    let activeCleanup: (() => void) | null = null;
    let debounceTimerBar: number | undefined;
    let burstTimers: number[] = [];

    container.innerHTML = `
      <div class="space-y-6">
        <!-- Header -->
        <section class="bg-white border border-slate-200 rounded-xl p-6">
          <div class="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
            <div class="space-y-1">
              <p class="text-xs font-medium text-slate-500">第五部分 · 案例三 · 建议讲解时长 12 分钟</p>
              <h1 class="text-2xl font-semibold tracking-tight text-slate-900">在线文档自动保存：多事件汇聚与任务队列编排</h1>
              <p class="text-sm text-slate-600">
                使用 <code class="font-mono text-rose-700">merge</code> 汇聚停止输入 2s 防抖、持续编辑周期保存与手动点击保存，并通过 <code class="font-mono text-rose-700">concatMap</code> / <code class="font-mono text-rose-700">switchMap</code> / <code class="font-mono text-rose-700">mergeMap</code> 控制并发策略。
              </p>
            </div>

            <div class="flex flex-wrap items-center gap-3 shrink-0">
              <div class="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg" role="tablist">
                <button id="save-mode-rxjs" class="px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer bg-white text-slate-900 shadow-sm">
                  RxJS 实现
                </button>
                <button id="save-mode-native" class="px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer text-slate-600 hover:text-slate-900">
                  原生 JavaScript
                </button>
              </div>

              <button id="save-toggle-sub" class="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer">
                ${icons.power}
                <span id="save-toggle-sub-label">取消订阅</span>
              </button>

              <button id="autosave-reset-btn" class="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer">
                ${icons.reset}
                <span>重置演示</span>
              </button>
            </div>
          </div>
        </section>

        <!-- Main Workspace -->
        <div class="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <!-- Left Editor & Controls (7 cols) -->
          <div class="xl:col-span-7 space-y-6">
            <!-- Document Editor Card -->
            <div class="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div class="flex flex-wrap items-center justify-between gap-3">
                <div class="space-y-0.5">
                  <label for="autosave-editor" class="text-sm font-semibold text-slate-900">文档编辑区</label>
                  <p id="autosave-status-text" class="text-xs text-slate-500">等待编辑触发自动保存...</p>
                </div>

                <div class="flex items-center gap-2.5 shrink-0">
                  <button id="autosave-burst-btn" class="px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer">
                    连续触发 3 次保存
                  </button>
                  <button id="autosave-manual-btn" class="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-rose-600 hover:bg-rose-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer">
                    ${icons.save}
                    <span>立即保存</span>
                  </button>
                </div>
              </div>

              <textarea
                id="autosave-editor"
                rows="6"
                placeholder="在此输入文档内容... 停止输入 2 秒后自动保存；持续编辑时按周期自动保存；点击「立即保存」立刻提交。"
                class="w-full p-4 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-rose-500/20 focus:border-rose-600 leading-relaxed transition-colors"
              >RxJS 核心价值在于使用统一的数据流方式组织复杂异步任务。当多个触发来源（防抖、周期采样、手动保存）汇入同一管道时，我们可以通过操作符声明清晰地控制请求并发策略。</textarea>

              <!-- Debounce + Periodic Feedback Bars -->
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                <div class="space-y-1">
                  <div class="flex justify-between text-xs text-slate-500">
                    <span>停止编辑防抖 (2000ms)</span>
                    <span id="autosave-debounce-state" class="font-mono">空闲</span>
                  </div>
                  <div class="h-1 bg-slate-100 rounded-full overflow-hidden">
                    <div id="autosave-debounce-bar" class="h-full w-0 bg-rose-600 transition-[width] duration-75"></div>
                  </div>
                </div>
                <div class="space-y-1">
                  <div class="flex justify-between text-xs text-slate-500">
                    <span>持续编辑周期 (<span id="autosave-periodic-label">10s</span> auditTime)</span>
                    <span id="autosave-periodic-state" class="font-mono">未激活</span>
                  </div>
                  <div class="text-xs text-slate-400 font-mono tabular-nums" id="autosave-char-count">当前字数：84 字符</div>
                </div>
              </div>

              <!-- Error Banner with Retry -->
              <div id="autosave-error-banner" class="hidden bg-red-50 border border-red-200 rounded-lg px-4 py-3 flex items-center justify-between gap-3">
                <div class="text-xs text-red-800">
                  <strong class="font-semibold">最近一次保存失败：</strong>
                  <span id="autosave-error-msg"></span>
                </div>
                <button id="autosave-retry-btn" class="px-3 py-1.5 text-xs font-medium text-white bg-red-600 hover:bg-red-700 rounded-md whitespace-nowrap shrink-0 cursor-pointer">
                  立即重试
                </button>
              </div>
            </div>

            <!-- Concurrency Strategy & Mock API Controls -->
            <div class="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
              <div id="autosave-strategy-section" class="space-y-2.5">
                <div class="flex items-center justify-between">
                  <span class="text-xs font-semibold text-slate-800">RxJS 并发策略选择（重点对比）</span>
                  <span class="text-xs text-slate-500">配合「连续触发 3 次保存」观察泳道变化</span>
                </div>
                <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5" id="autosave-strategy-group">
                  <button data-strategy="concatMap" class="px-3.5 py-2.5 text-xs font-medium rounded-lg border text-left transition-colors cursor-pointer border-rose-600 bg-rose-50 text-rose-900">
                    concatMap (推荐)
                    <span class="block text-[11px] font-normal text-slate-600 mt-0.5">顺序排队，保证版本不乱序</span>
                  </button>
                  <button data-strategy="switchMap" class="px-3.5 py-2.5 text-xs font-medium rounded-lg border text-left transition-colors cursor-pointer border-slate-200 bg-white text-slate-700 hover:bg-slate-50">
                    switchMap
                    <span class="block text-[11px] font-normal text-slate-500 mt-0.5">新保存取消旧保存请求</span>
                  </button>
                  <button data-strategy="mergeMap" class="px-3.5 py-2.5 text-xs font-medium rounded-lg border text-left transition-colors cursor-pointer border-slate-200 bg-white text-slate-700 hover:bg-slate-50">
                    mergeMap
                    <span class="block text-[11px] font-normal text-slate-500 mt-0.5">并发执行，不保证完成顺序</span>
                  </button>
                </div>
              </div>

              <div class="grid grid-cols-1 md:grid-cols-2 gap-5 pt-3 border-t border-slate-100">
                <div class="space-y-1.5">
                  <div class="flex justify-between text-xs text-slate-700">
                    <span class="font-medium">保存接口延迟</span>
                    <span id="autosave-delay-val" class="font-mono tabular-nums font-semibold">1800 ms</span>
                  </div>
                  <input id="autosave-delay-slider" type="range" min="400" max="3500" step="100" value="1800" class="w-full accent-rose-600" />
                </div>

                <div class="flex flex-wrap items-center justify-between gap-3">
                  <label class="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                    <input id="autosave-fail-cb" type="checkbox" class="rounded border-slate-300 text-red-600 focus:ring-red-500" />
                    <span>让下次保存模拟失败 (503)</span>
                  </label>
                  <label class="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                    <input id="autosave-fast-periodic-cb" type="checkbox" class="rounded border-slate-300 text-rose-600 focus:ring-rose-500" />
                    <span>周期加速为 4s (演示用)</span>
                  </label>
                </div>
              </div>
            </div>

            <!-- Code Comparison -->
            <div class="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div class="px-5 py-3 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between">
                <span class="text-xs font-semibold text-slate-800">自动保存代码对比</span>
                <span class="text-xs text-slate-500">merge + auditTime + debounceTime + concatMap</span>
              </div>
              <div class="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-200">
                <div class="p-4 space-y-2">
                  <div class="text-xs font-medium text-sky-700">原生 JavaScript（双定时器 + 手动队列）</div>
                  <pre class="bg-slate-900 text-slate-100 rounded-lg p-3 text-[11px] font-mono leading-relaxed overflow-x-auto max-h-64 custom-scroll"><code>${escapeHtml(AUTOSAVE_NATIVE_CODE)}</code></pre>
                </div>
                <div class="p-4 space-y-2">
                  <div class="text-xs font-medium text-rose-700">RxJS（多事件汇聚 + 顺序管道）</div>
                  <pre class="bg-slate-900 text-slate-100 rounded-lg p-3 text-[11px] font-mono leading-relaxed overflow-x-auto max-h-64 custom-scroll"><code>${escapeHtml(AUTOSAVE_RXJS_CODE)}</code></pre>
                </div>
              </div>
            </div>
          </div>

          <!-- Right Inspection Column (5 cols) -->
          <div class="xl:col-span-5 space-y-6">
            <!-- Save Queue & Task Status -->
            <div class="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div class="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between">
                <span class="text-xs font-semibold text-slate-800">保存任务队列与执行状态</span>
                <button id="autosave-clear-tasks" class="text-xs text-slate-500 hover:text-slate-900 cursor-pointer">清空任务</button>
              </div>
              <div class="overflow-x-auto max-h-[280px] overflow-y-auto custom-scroll">
                <table class="w-full text-left text-xs">
                  <thead class="bg-slate-50 border-b border-slate-200 text-slate-500 sticky top-0">
                    <tr>
                      <th class="px-3 py-2 font-medium">任务 / 版本</th>
                      <th class="px-3 py-2 font-medium">触发来源</th>
                      <th class="px-3 py-2 font-medium">状态</th>
                      <th class="px-3 py-2 font-medium text-right">耗时</th>
                    </tr>
                  </thead>
                  <tbody id="autosave-task-tbody" class="divide-y divide-slate-100 font-mono tabular-nums">
                    <tr>
                      <td colspan="4" class="px-3 py-8 text-center font-sans text-slate-400">暂无保存任务</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            <!-- Logs -->
            <div class="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div class="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between">
                <span class="text-xs font-semibold text-slate-800">运行日志</span>
                <button id="autosave-clear-logs" class="text-xs text-slate-500 hover:text-slate-900 cursor-pointer">清空日志</button>
              </div>
              <div id="autosave-log-list" class="max-h-[340px] min-h-[240px] overflow-y-auto custom-scroll"></div>
            </div>
          </div>
        </div>
      </div>
    `;

    // Element Refs
    const editorEl = byId<HTMLTextAreaElement>(container, 'autosave-editor');
    const manualBtn = byId<HTMLButtonElement>(container, 'autosave-manual-btn');
    const burstBtn = byId<HTMLButtonElement>(container, 'autosave-burst-btn');
    const statusTextEl = byId(container, 'autosave-status-text');
    const debounceStateEl = byId(container, 'autosave-debounce-state');
    const debounceBarEl = byId(container, 'autosave-debounce-bar');
    const periodicLabelEl = byId(container, 'autosave-periodic-label');
    const periodicStateEl = byId(container, 'autosave-periodic-state');
    const charCountEl = byId(container, 'autosave-char-count');
    const errorBannerEl = byId(container, 'autosave-error-banner');
    const errorMsgEl = byId(container, 'autosave-error-msg');
    const retryBtn = byId<HTMLButtonElement>(container, 'autosave-retry-btn');

    const btnRxjs = byId<HTMLButtonElement>(container, 'save-mode-rxjs');
    const btnNative = byId<HTMLButtonElement>(container, 'save-mode-native');
    const btnToggleSub = byId<HTMLButtonElement>(container, 'save-toggle-sub');
    const toggleSubLabel = byId(container, 'save-toggle-sub-label');
    const strategySectionEl = byId(container, 'autosave-strategy-section');
    const strategyGroupEl = byId(container, 'autosave-strategy-group');

    const delaySlider = byId<HTMLInputElement>(container, 'autosave-delay-slider');
    const delayValEl = byId(container, 'autosave-delay-val');
    const failCb = byId<HTMLInputElement>(container, 'autosave-fail-cb');
    const fastPeriodicCb = byId<HTMLInputElement>(container, 'autosave-fast-periodic-cb');
    const taskTbodyEl = byId(container, 'autosave-task-tbody');
    const logListEl = byId(container, 'autosave-log-list');

    const renderTasks = () => {
      if (taskRows.length === 0) {
        taskTbodyEl.innerHTML = `<tr><td colspan="4" class="px-3 py-8 text-center font-sans text-slate-400">暂无保存任务</td></tr>`;
        return;
      }

      const sourceLabel: Record<SavePayload['triggerSource'], string> = {
        debounce: '停止输入 2s',
        periodic: '周期采样',
        manual: '手动保存',
      };

      taskTbodyEl.innerHTML = taskRows
        .slice(0, 20)
        .map((row) => {
          let statusHtml = `<span class="text-slate-600">排队等待</span>`;
          if (row.status === 'saving') {
            statusHtml = `<span class="text-amber-700 font-medium">● 保存中</span>`;
          } else if (row.status === 'saved') {
            statusHtml = `<span class="text-emerald-700 font-medium">✓ 已保存</span>`;
          } else if (row.status === 'aborted') {
            statusHtml = `<span class="text-slate-500">✕ 已中止</span>`;
          } else if (row.status === 'error') {
            statusHtml = `<span class="text-red-700 font-medium">! 失败</span>`;
          }

          return `
            <tr class="${row.status === 'aborted' ? 'bg-slate-50/60 text-slate-400' : 'text-slate-800'}">
              <td class="px-3 py-2">#${row.taskId} · v${row.version}</td>
              <td class="px-3 py-2 font-sans">${sourceLabel[row.triggerSource]}</td>
              <td class="px-3 py-2 font-sans">${statusHtml}</td>
              <td class="px-3 py-2 text-right">${row.elapsedMs !== null ? `${row.elapsedMs}ms` : '—'}</td>
            </tr>
          `;
        })
        .join('');
    };

    const syncStatusText = () => {
      const savingCount = taskRows.filter((r) => r.status === 'saving').length;
      const queuedCount = taskRows.filter((r) => r.status === 'queued').length;
      if (savingCount > 0) {
        statusTextEl.textContent = `正在保存 (${savingCount} 个进行中，${queuedCount} 个排队)...`;
        statusTextEl.className = 'text-xs font-medium text-amber-700';
      } else if (lastErrorMsg) {
        statusTextEl.textContent = `上次保存异常，但自动保存流仍处于监听状态`;
        statusTextEl.className = 'text-xs font-medium text-red-700';
      } else if (lastSavedResult) {
        statusTextEl.textContent = `已保存 v${lastSavedResult.version} · 时间 ${lastSavedResult.savedAt} (${lastSavedResult.durationMs}ms)`;
        statusTextEl.className = 'text-xs font-medium text-emerald-700';
      } else {
        statusTextEl.textContent = '等待编辑触发自动保存...';
        statusTextEl.className = 'text-xs text-slate-500';
      }
    };

    const updateCharCount = () => {
      charCountEl.textContent = `当前字数：${editorEl.value.length} 字符`;
    };
    editorEl.addEventListener('input', updateCharCount);

    const hooks: AutoSaveHooks = {
      getApiConfig: (): SaveApiConfig => ({ delayMs, failNext: failNextSave }),
      consumeFailFlag: () => {
        if (!failNextSave) return false;
        failNextSave = false;
        failCb.checked = false;
        return true;
      },
      getPeriodicMs: () => periodicMs,
      getStrategy: () => strategy,
      getNextPayload: (source) => {
        taskSeq += 1;
        docVersion += 1;
        return {
          taskId: taskSeq,
          version: docVersion,
          triggerSource: source,
          content: editorEl.value,
          charCount: editorEl.value.length,
        };
      },
      onQueued: (payload) => {
        taskRows = [
          {
            taskId: payload.taskId,
            version: payload.version,
            triggerSource: payload.triggerSource,
            charCount: payload.charCount,
            status: 'queued',
            elapsedMs: null,
            note: '等待执行',
          },
          ...taskRows,
        ];
        renderTasks();
        syncStatusText();
      },
      onDebounceSchedule: () => {
        if (debounceTimerBar) window.clearInterval(debounceTimerBar);
        const start = performance.now();
        debounceStateEl.textContent = '计时中...';
        debounceTimerBar = window.setInterval(() => {
          const pct = Math.min(100, Math.round(((performance.now() - start) / 2000) * 100));
          debounceBarEl.style.width = `${pct}%`;
          if (pct >= 100) window.clearInterval(debounceTimerBar);
        }, 50);
      },
      onDebounceCancel: () => {
        if (debounceTimerBar) window.clearInterval(debounceTimerBar);
        debounceBarEl.style.width = '0%';
        debounceStateEl.textContent = '空闲';
      },
      onPeriodicWindowActive: (active) => {
        periodicStateEl.textContent = active ? '窗口开启' : '未激活';
      },
      onSaveSuccess: (result) => {
        lastErrorMsg = null;
        lastSavedResult = result;
        errorBannerEl.classList.add('hidden');
        syncStatusText();
      },
      onSaveError: (_payload, message) => {
        lastErrorMsg = message;
        errorMsgEl.textContent = message;
        errorBannerEl.classList.remove('hidden');
        syncStatusText();
      },
      saveCallbacks: {
        onStart: (payload, planned) => {
          taskRows = taskRows.map((r) => (r.taskId === payload.taskId ? { ...r, status: 'saving' } : r));
          logger.log('API', `开始保存 #${payload.taskId} (v${payload.version}, 预计 ${planned}ms)`, 'info');
          renderTasks();
          syncStatusText();
        },
        onAbort: (payload, elapsed) => {
          taskRows = taskRows.map((r) =>
            r.taskId === payload.taskId ? { ...r, status: 'aborted', elapsedMs: elapsed } : r,
          );
          logger.log('API', `保存 #${payload.taskId} (v${payload.version}) 被新任务取消 (${elapsed}ms)`, 'warn');
          renderTasks();
          syncStatusText();
        },
        onSuccess: (payload, elapsed) => {
          taskRows = taskRows.map((r) =>
            r.taskId === payload.taskId ? { ...r, status: 'saved', elapsedMs: elapsed } : r,
          );
          logger.log('API', `保存 #${payload.taskId} (v${payload.version}) 成功，耗时 ${elapsed}ms`, 'success');
          renderTasks();
          syncStatusText();
        },
        onError: (payload, errMsg, elapsed) => {
          taskRows = taskRows.map((r) =>
            r.taskId === payload.taskId ? { ...r, status: 'error', elapsedMs: elapsed } : r,
          );
          logger.log('API', `保存 #${payload.taskId} 失败: ${errMsg}`, 'error');
          renderTasks();
          syncStatusText();
        },
      },
      logger,
    };

    const remount = () => {
      activeCleanup?.();
      activeCleanup = null;

      if (!isSubscribed) {
        toggleSubLabel.textContent = '重新订阅';
        return;
      }

      toggleSubLabel.textContent = '取消订阅';
      strategySectionEl.classList.toggle('opacity-50', implMode === 'native');

      if (implMode === 'rxjs') {
        activeCleanup = mountRxjsAutoSave(editorEl, manualBtn, hooks);
      } else {
        activeCleanup = mountNativeAutoSave(editorEl, manualBtn, hooks);
      }
    };

    btnRxjs.addEventListener('click', () => {
      if (implMode === 'rxjs') return;
      implMode = 'rxjs';
      btnRxjs.className = 'px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer bg-white text-slate-900 shadow-sm';
      btnNative.className = 'px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer text-slate-600 hover:text-slate-900';
      remount();
    });

    btnNative.addEventListener('click', () => {
      if (implMode === 'native') return;
      implMode = 'native';
      btnNative.className = 'px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer bg-white text-slate-900 shadow-sm';
      btnRxjs.className = 'px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer text-slate-600 hover:text-slate-900';
      remount();
    });

    btnToggleSub.addEventListener('click', () => {
      isSubscribed = !isSubscribed;
      remount();
    });

    strategyGroupEl.addEventListener('click', (event) => {
      const btn = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-strategy]');
      if (!btn) return;
      strategy = btn.dataset.strategy as SaveConcurrencyStrategy;
      strategyGroupEl.querySelectorAll<HTMLButtonElement>('[data-strategy]').forEach((el) => {
        const active = el.dataset.strategy === strategy;
        el.className = active
          ? 'px-3.5 py-2.5 text-xs font-medium rounded-lg border text-left transition-colors cursor-pointer border-rose-600 bg-rose-50 text-rose-900'
          : 'px-3.5 py-2.5 text-xs font-medium rounded-lg border text-left transition-colors cursor-pointer border-slate-200 bg-white text-slate-700 hover:bg-slate-50';
      });
      if (implMode === 'rxjs') remount();
    });

    delaySlider.addEventListener('input', () => {
      delayMs = Number(delaySlider.value);
      delayValEl.textContent = `${delayMs} ms`;
    });

    failCb.addEventListener('change', () => {
      failNextSave = failCb.checked;
      logger.log('SYSTEM', failNextSave ? '已设置下次保存模拟失败 (503)' : '已取消模拟失败标记', 'warn');
    });

    fastPeriodicCb.addEventListener('change', () => {
      periodicMs = fastPeriodicCb.checked ? 4000 : 10000;
      periodicLabelEl.textContent = fastPeriodicCb.checked ? '4s' : '10s';
      remount();
    });

    retryBtn.addEventListener('click', () => {
      manualBtn.click();
    });

    const clearBurstTimers = () => {
      for (const id of burstTimers) window.clearTimeout(id);
      burstTimers = [];
    };

    burstBtn.addEventListener('click', () => {
      clearBurstTimers();
      if (!isSubscribed) {
        isSubscribed = true;
        remount();
      }
      logger.log('SYSTEM', '连续触发 3 次保存（间隔 260ms），观察不同并发策略行为', 'info');
      manualBtn.click();
      burstTimers.push(window.setTimeout(() => manualBtn.click(), 260));
      burstTimers.push(window.setTimeout(() => manualBtn.click(), 520));
    });

    byId(container, 'autosave-clear-tasks').addEventListener('click', () => {
      taskRows = [];
      renderTasks();
    });

    byId(container, 'autosave-clear-logs').addEventListener('click', () => logger.clear());

    const DEFAULT_DOC_TEXT =
      'RxJS 核心价值在于使用统一的数据流方式组织复杂异步任务。当多个触发来源（防抖、周期采样、手动保存）汇入同一管道时，我们可以通过操作符声明清晰地控制请求并发策略。';

    byId(container, 'autosave-reset-btn').addEventListener('click', () => {
      clearBurstTimers();
      if (debounceTimerBar) window.clearInterval(debounceTimerBar);
      debounceBarEl.style.width = '0%';
      debounceStateEl.textContent = '空闲';
      periodicStateEl.textContent = '未激活';

      editorEl.value = DEFAULT_DOC_TEXT;
      updateCharCount();

      implMode = 'rxjs';
      btnRxjs.className = 'px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer bg-white text-slate-900 shadow-sm';
      btnNative.className = 'px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer text-slate-600 hover:text-slate-900';

      strategy = 'concatMap';
      strategyGroupEl.querySelectorAll<HTMLButtonElement>('[data-strategy]').forEach((el) => {
        const active = el.dataset.strategy === 'concatMap';
        el.className = active
          ? 'px-3.5 py-2.5 text-xs font-medium rounded-lg border text-left transition-colors cursor-pointer border-rose-600 bg-rose-50 text-rose-900'
          : 'px-3.5 py-2.5 text-xs font-medium rounded-lg border text-left transition-colors cursor-pointer border-slate-200 bg-white text-slate-700 hover:bg-slate-50';
      });

      isSubscribed = true;
      delayMs = 1800;
      delaySlider.value = '1800';
      delayValEl.textContent = '1800 ms';
      periodicMs = 10000;
      fastPeriodicCb.checked = false;
      periodicLabelEl.textContent = '10s';
      failNextSave = false;
      failCb.checked = false;

      docVersion = 0;
      taskSeq = 0;
      lastSavedResult = null;
      lastErrorMsg = null;
      taskRows = [];
      errorBannerEl.classList.add('hidden');
      renderTasks();
      syncStatusText();

      logger.clear();
      remount();
      logger.log('SYSTEM', '自动保存案例已重置为初始状态', 'info');
    });

    const unsubLog = logger.subscribe((entries) => renderLogList(logListEl, entries));
    remount();
    updateCharCount();

    return () => {
      clearBurstTimers();
      if (debounceTimerBar) window.clearInterval(debounceTimerBar);
      activeCleanup?.();
      unsubLog();
    };
  },
};
