import { SEARCH_NATIVE_CODE, SEARCH_RXJS_CODE } from '../../common/code-snippets';
import type { SearchDelayMode, SearchRequestConfig, SearchResponse } from '../../common/mock-api';
import type { DemoModule } from '../00-concepts';
import { byId, escapeHtml, icons } from '../../utils/dom';
import { StreamLogger, renderLogList } from '../../utils/logger';
import { mountNativeSearch, type SearchEngineHooks } from './native';
import { mountRxjsSearch } from './rxjs';

type ImplMode = 'rxjs' | 'native';

interface RequestRecord {
  reqId: number;
  impl: ImplMode;
  keyword: string;
  plannedDelayMs: number;
  elapsedMs: number | null;
  status: 'pending' | 'completed' | 'aborted' | 'error';
  message?: string;
}

export const searchDemo: DemoModule = {
  mount(container: HTMLElement): () => void {
    const logger = new StreamLogger(80);
    let implMode: ImplMode = 'rxjs';
    let isSubscribed = true;
    let useNativeAbort = true;
    let delayMode: SearchDelayMode = 'race';
    let customDelayMs = 800;
    let currentResult: SearchResponse | null = null;
    let currentError: string | null = null;
    let isLoading = false;
    let activeRequests: RequestRecord[] = [];
    let activeCleanup: (() => void) | null = null;
    let autoTimers: number[] = [];
    let debounceVisualTimer: number | undefined;

    container.innerHTML = `
      <div class="space-y-6">
        <!-- Header & Mode Switcher -->
        <section class="bg-white border border-slate-200 rounded-xl p-6">
          <div class="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
            <div class="space-y-1">
              <p class="text-xs font-medium text-slate-500">第三部分 · 案例一 · 建议讲解时长 12 分钟</p>
              <h1 class="text-2xl font-semibold tracking-tight text-slate-900">搜索系统：防抖、去重与请求竞态</h1>
              <p class="text-sm text-slate-600">
                解决单一事件源中的复杂异步问题：500ms 防抖、连续去重、旧请求取消与异常恢复。
              </p>
            </div>

            <div class="flex flex-wrap items-center gap-3 shrink-0">
              <div class="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg" role="tablist" aria-label="实现方式切换">
                <button id="search-mode-rxjs" class="px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer bg-white text-slate-900 shadow-sm">
                  RxJS (switchMap)
                </button>
                <button id="search-mode-native" class="px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer text-slate-600 hover:text-slate-900">
                  原生 JavaScript
                </button>
              </div>

              <button id="search-toggle-sub" class="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer">
                ${icons.power}
                <span id="search-toggle-sub-label">取消订阅 / 销毁</span>
              </button>

              <button id="search-reset-btn" class="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer">
                ${icons.reset}
                <span>重置演示</span>
              </button>
            </div>
          </div>
        </section>

        <!-- Main Split Workspace -->
        <div class="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <!-- Left Interactive Stage (7 cols) -->
          <div class="xl:col-span-7 space-y-6">
            <!-- Input & Delay Controls -->
            <div class="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
              <div class="space-y-2">
                <div class="flex items-center justify-between">
                  <label for="search-input" class="text-xs font-semibold text-slate-800">搜索关键词输入框</label>
                  <span id="search-lifecycle-status" class="text-xs font-medium text-emerald-700">● 订阅运行中</span>
                </div>
                <div class="relative">
                  <div class="absolute inset-y-0 left-3.5 flex items-center pointer-events-none text-slate-400">
                    ${icons.search}
                  </div>
                  <input
                    id="search-input"
                    type="text"
                    autocomplete="off"
                    placeholder="尝试输入 rxjs、switch、combine 或 error..."
                    class="w-full pl-10 pr-24 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-600 transition-colors"
                  />
                  <button id="search-clear-input" class="absolute inset-y-1.5 right-1.5 px-2.5 text-xs text-slate-500 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors cursor-pointer">
                    清空
                  </button>
                </div>

                <!-- Debounce indicator bar -->
                <div class="flex items-center justify-between text-xs text-slate-500 pt-1">
                  <span id="search-debounce-text">等待输入...</span>
                  <span class="font-mono tabular-nums">防抖阈值：500ms</span>
                </div>
                <div class="h-1 bg-slate-100 rounded-full overflow-hidden">
                  <div id="search-debounce-bar" class="h-full w-0 bg-rose-600 transition-[width] duration-75"></div>
                </div>
              </div>

              <!-- Delay & Race Presets -->
              <div class="pt-4 border-t border-slate-100 space-y-3">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <span class="text-xs font-semibold text-slate-800">Mock API 延迟策略（可控竞态）</span>
                  <button id="search-auto-race-btn" class="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-rose-600 hover:bg-rose-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer">
                    ${icons.play}
                    <span>一键演示：r → rx → rxjs 竞态</span>
                  </button>
                </div>

                <div class="grid grid-cols-2 sm:grid-cols-4 gap-2" id="search-delay-modes">
                  <button data-delay-mode="race" class="px-3 py-2 text-xs font-medium rounded-lg border text-left transition-colors cursor-pointer border-rose-600 bg-rose-50 text-rose-900">
                    制造竞态 (推荐)
                    <span class="block text-[11px] font-normal text-slate-500 mt-0.5">短词 2400ms / 长词 280ms</span>
                  </button>
                  <button data-delay-mode="normal" class="px-3 py-2 text-xs font-medium rounded-lg border text-left transition-colors cursor-pointer border-slate-200 bg-white text-slate-700 hover:bg-slate-50">
                    正常响应
                    <span class="block text-[11px] font-normal text-slate-500 mt-0.5">稳定 320ms 返回</span>
                  </button>
                  <button data-delay-mode="error" class="px-3 py-2 text-xs font-medium rounded-lg border text-left transition-colors cursor-pointer border-slate-200 bg-white text-slate-700 hover:bg-slate-50">
                    模拟接口失败
                    <span class="block text-[11px] font-normal text-slate-500 mt-0.5">触发 HTTP 500</span>
                  </button>
                  <button data-delay-mode="custom" class="px-3 py-2 text-xs font-medium rounded-lg border text-left transition-colors cursor-pointer border-slate-200 bg-white text-slate-700 hover:bg-slate-50">
                    自定义延迟
                    <span class="block text-[11px] font-normal text-slate-500 mt-0.5" id="search-custom-label">800ms</span>
                  </button>
                </div>

                <div id="search-custom-slider-wrap" class="hidden pt-1 space-y-1">
                  <div class="flex justify-between text-xs text-slate-600">
                    <span>请求延迟时间</span>
                    <span class="font-mono tabular-nums" id="search-custom-val">800 ms</span>
                  </div>
                  <input id="search-custom-slider" type="range" min="150" max="3000" step="50" value="800" class="w-full accent-rose-600" />
                </div>

                <!-- Native AbortController toggle (only visible in Native mode) -->
                <div id="search-native-options" class="hidden pt-2 border-t border-slate-100 flex items-center justify-between gap-4">
                  <div>
                    <p class="text-xs font-medium text-slate-800">原生模式 AbortController 开关</p>
                    <p class="text-xs text-slate-500">关闭后可复现忘记取消旧请求时，旧响应覆盖新结果的问题</p>
                  </div>
                  <label class="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer shrink-0">
                    <input id="search-native-abort-cb" type="checkbox" checked class="rounded border-slate-300 text-sky-600 focus:ring-sky-500" />
                    <span>启用 AbortController</span>
                  </label>
                </div>
              </div>
            </div>

            <!-- Live Status Summary + Results -->
            <div class="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div class="grid grid-cols-2 sm:grid-cols-4 gap-4 pb-4 border-b border-slate-100">
                <div>
                  <span class="text-xs text-slate-500">当前实现</span>
                  <p id="stat-impl" class="text-sm font-semibold text-rose-700 mt-0.5">RxJS switchMap</p>
                </div>
                <div>
                  <span class="text-xs text-slate-500">在途请求</span>
                  <p id="stat-pending" class="text-sm font-semibold font-mono tabular-nums text-slate-900 mt-0.5">0</p>
                </div>
                <div>
                  <span class="text-xs text-slate-500">已取消 / 中止</span>
                  <p id="stat-aborted" class="text-sm font-semibold font-mono tabular-nums text-slate-900 mt-0.5">0</p>
                </div>
                <div>
                  <span class="text-xs text-slate-500">当前渲染关键词</span>
                  <p id="stat-rendered-kw" class="text-sm font-semibold font-mono text-slate-900 mt-0.5 truncate">—</p>
                </div>
              </div>

              <div id="search-results-area" class="min-h-[180px]">
                <div class="py-10 text-center text-xs text-slate-400">
                  输入关键词或点击「一键演示：r → rx → rxjs 竞态」观察请求与结果变化
                </div>
              </div>
            </div>

            <!-- Code Comparison -->
            <div class="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div class="px-5 py-3 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between">
                <span class="text-xs font-semibold text-slate-800">核心实现代码对比</span>
                <span class="text-xs text-slate-500" id="search-code-subtitle">当前高亮：RxJS 声明式数据流管道</span>
              </div>
              <div class="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-200">
                <div class="p-4 space-y-2">
                  <div class="text-xs font-medium text-sky-700">原生 JavaScript（命令式状态管理）</div>
                  <pre class="bg-slate-900 text-slate-100 rounded-lg p-3 text-[11px] font-mono leading-relaxed overflow-x-auto max-h-64 custom-scroll"><code>${escapeHtml(SEARCH_NATIVE_CODE)}</code></pre>
                </div>
                <div class="p-4 space-y-2">
                  <div class="text-xs font-medium text-rose-700">RxJS（统一数据流管道）</div>
                  <pre class="bg-slate-900 text-slate-100 rounded-lg p-3 text-[11px] font-mono leading-relaxed overflow-x-auto max-h-64 custom-scroll"><code>${escapeHtml(SEARCH_RXJS_CODE)}</code></pre>
                </div>
              </div>
            </div>
          </div>

          <!-- Right Inspection Deck (5 cols) -->
          <div class="xl:col-span-5 space-y-6">
            <!-- Request Records Table -->
            <div class="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div class="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between">
                <span class="text-xs font-semibold text-slate-800">请求记录（观测竞态与取消）</span>
                <button id="search-clear-requests" class="text-xs text-slate-500 hover:text-slate-900 cursor-pointer">清空记录</button>
              </div>
              <div class="overflow-x-auto max-h-[260px] overflow-y-auto custom-scroll">
                <table class="w-full text-left text-xs">
                  <thead class="bg-slate-50 border-b border-slate-200 text-slate-500 sticky top-0">
                    <tr>
                      <th class="px-3 py-2 font-medium">#ID</th>
                      <th class="px-3 py-2 font-medium">关键词</th>
                      <th class="px-3 py-2 font-medium">预设延迟</th>
                      <th class="px-3 py-2 font-medium">状态</th>
                      <th class="px-3 py-2 font-medium text-right">耗时</th>
                    </tr>
                  </thead>
                  <tbody id="search-request-tbody" class="divide-y divide-slate-100 font-mono tabular-nums">
                    <tr>
                      <td colspan="5" class="px-3 py-8 text-center font-sans text-slate-400">暂无请求记录</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            <!-- Live Execution Logs -->
            <div class="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div class="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between">
                <span class="text-xs font-semibold text-slate-800">运行日志</span>
                <button id="search-clear-logs" class="text-xs text-slate-500 hover:text-slate-900 cursor-pointer">清空日志</button>
              </div>
              <div id="search-log-list" class="max-h-[340px] min-h-[240px] overflow-y-auto custom-scroll"></div>
            </div>
          </div>
        </div>
      </div>
    `;

    // Element refs
    const inputEl = byId<HTMLInputElement>(container, 'search-input');
    const debounceTextEl = byId(container, 'search-debounce-text');
    const debounceBarEl = byId(container, 'search-debounce-bar');
    const statImplEl = byId(container, 'stat-impl');
    const statPendingEl = byId(container, 'stat-pending');
    const statAbortedEl = byId(container, 'stat-aborted');
    const statRenderedKwEl = byId(container, 'stat-rendered-kw');
    const resultsAreaEl = byId(container, 'search-results-area');
    const reqTbodyEl = byId(container, 'search-request-tbody');
    const logListEl = byId(container, 'search-log-list');
    const nativeOptionsEl = byId(container, 'search-native-options');
    const nativeAbortCb = byId<HTMLInputElement>(container, 'search-native-abort-cb');
    const btnRxjs = byId<HTMLButtonElement>(container, 'search-mode-rxjs');
    const btnNative = byId<HTMLButtonElement>(container, 'search-mode-native');
    const btnToggleSub = byId<HTMLButtonElement>(container, 'search-toggle-sub');
    const toggleSubLabel = byId(container, 'search-toggle-sub-label');
    const lifecycleStatusEl = byId(container, 'search-lifecycle-status');
    const codeSubtitleEl = byId(container, 'search-code-subtitle');

    const getConfig = (): SearchRequestConfig => ({
      delayMode,
      customDelayMs,
      forceError: delayMode === 'error',
    });

    const renderStatsAndRequests = () => {
      const pendingCount = activeRequests.filter((r) => r.status === 'pending').length;
      const abortedCount = activeRequests.filter((r) => r.status === 'aborted').length;
      statPendingEl.textContent = String(pendingCount);
      statAbortedEl.textContent = String(abortedCount);

      if (activeRequests.length === 0) {
        reqTbodyEl.innerHTML = `<tr><td colspan="5" class="px-3 py-8 text-center font-sans text-slate-400">暂无请求记录</td></tr>`;
        return;
      }

      reqTbodyEl.innerHTML = activeRequests
        .slice(0, 20)
        .map((r) => {
          let statusHtml = `<span class="text-amber-700 font-medium">● 请求中</span>`;
          if (r.status === 'completed') {
            statusHtml = `<span class="text-emerald-700 font-medium">✓ 已完成</span>`;
          } else if (r.status === 'aborted') {
            statusHtml = `<span class="text-slate-500">✕ 已中止</span>`;
          } else if (r.status === 'error') {
            statusHtml = `<span class="text-red-700 font-medium">! 失败</span>`;
          }

          return `
            <tr class="${r.status === 'aborted' ? 'bg-slate-50/70 text-slate-400' : 'text-slate-800'}">
              <td class="px-3 py-2">#${r.reqId}</td>
              <td class="px-3 py-2 font-semibold">${escapeHtml(r.keyword)}</td>
              <td class="px-3 py-2">${r.plannedDelayMs}ms</td>
              <td class="px-3 py-2 font-sans">${statusHtml}</td>
              <td class="px-3 py-2 text-right">${r.elapsedMs !== null ? `${r.elapsedMs}ms` : '—'}</td>
            </tr>
          `;
        })
        .join('');
    };

    const renderResultsArea = () => {
      if (isLoading && !currentResult && !currentError) {
        resultsAreaEl.innerHTML = `
          <div class="py-10 text-center text-xs text-slate-500">正在等待搜索响应...</div>
        `;
        return;
      }

      if (currentError) {
        resultsAreaEl.innerHTML = `
          <div class="border border-red-200 bg-red-50 rounded-lg p-4 flex items-start gap-3">
            <span class="text-red-600 mt-0.5">${icons.alert}</span>
            <div class="space-y-1">
              <p class="text-xs font-semibold text-red-900">请求出错</p>
              <p class="text-xs text-red-700">${escapeHtml(currentError)}</p>
              <p class="text-xs text-red-600">提示：在 RxJS 中通过 catchError 返回安全兜底值，不会导致整个输入搜索流死亡。</p>
            </div>
          </div>
        `;
        return;
      }

      if (!currentResult) {
        resultsAreaEl.innerHTML = `
          <div class="py-10 text-center text-xs text-slate-400">
            输入关键词或点击「一键演示：r → rx → rxjs 竞态」观察请求与结果变化
          </div>
        `;
        return;
      }

      const { keyword, items, requestId, delayMs } = currentResult;
      const loadingBanner = isLoading
        ? `<div class="mb-3 text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">正在发起新搜索请求，当前暂保留上一帧有效结果...</div>`
        : '';

      if (items.length === 0) {
        resultsAreaEl.innerHTML = `
          ${loadingBanner}
          <div class="py-8 text-center text-xs text-slate-500">
            关键词 <strong class="text-slate-800">"${escapeHtml(keyword)}"</strong> 未匹配到文档条目（请求 #${requestId} · ${delayMs}ms）
          </div>
        `;
        return;
      }

      resultsAreaEl.innerHTML = `
        ${loadingBanner}
        <div class="flex items-center justify-between text-xs text-slate-500 mb-3">
          <span>匹配 <strong class="text-slate-900">${items.length}</strong> 条结果</span>
          <span class="font-mono tabular-nums">来自请求 #${requestId} · 耗时 ${delayMs}ms</span>
        </div>
        <div class="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
          ${items
            .map(
              (item) => `
              <div class="px-4 py-3 bg-white hover:bg-slate-50/60 transition-colors">
                <div class="flex items-center justify-between gap-3">
                  <span class="text-sm font-semibold text-slate-900">${escapeHtml(item.title)}</span>
                  <span class="text-xs text-slate-500 shrink-0">${escapeHtml(item.category)}</span>
                </div>
                <p class="text-xs text-slate-600 mt-1">${escapeHtml(item.summary)}</p>
              </div>
            `,
            )
            .join('')}
        </div>
      `;
    };

    const hooks: SearchEngineHooks = {
      getConfig,
      getUseNativeAbort: () => useNativeAbort,
      onLoadingChange: (loading, keyword) => {
        isLoading = loading;
        if (loading && keyword) {
          debounceTextEl.textContent = `正在请求 "${keyword}"...`;
        }
        renderResultsArea();
      },
      onResult: (response) => {
        currentError = null;
        currentResult = response;
        statRenderedKwEl.textContent = `"${response.keyword}" (#${response.requestId})`;
        debounceTextEl.textContent = `已渲染 "${response.keyword}" 的搜索结果`;
        renderResultsArea();
      },
      onError: (keyword, message) => {
        currentError = message;
        statRenderedKwEl.textContent = `"${keyword}" (失败)`;
        debounceTextEl.textContent = `请求 "${keyword}" 发生错误`;
        renderResultsArea();
      },
      onEmpty: () => {
        currentError = null;
        currentResult = null;
        isLoading = false;
        statRenderedKwEl.textContent = '—';
        debounceTextEl.textContent = '等待输入...';
        renderResultsArea();
      },
      onDebounceStart: (keyword) => {
        if (debounceVisualTimer) window.clearInterval(debounceVisualTimer);
        const start = performance.now();
        debounceTextEl.textContent = `防抖计时中 ("${keyword}")...`;
        debounceBarEl.style.width = '0%';
        debounceVisualTimer = window.setInterval(() => {
          const pct = Math.min(100, Math.round(((performance.now() - start) / 500) * 100));
          debounceBarEl.style.width = `${pct}%`;
          if (pct >= 100) {
            window.clearInterval(debounceVisualTimer);
          }
        }, 30);
      },
      onDebounceCancel: () => {
        if (debounceVisualTimer) window.clearInterval(debounceVisualTimer);
        debounceBarEl.style.width = '0%';
      },
      requestCallbacks: {
        onStart: (reqId, keyword, plannedDelayMs) => {
          activeRequests = [
            { reqId, impl: implMode, keyword, plannedDelayMs, elapsedMs: null, status: 'pending' },
            ...activeRequests,
          ];
          logger.log('API', `发起请求 #${reqId}: q="${keyword}" (预计 ${plannedDelayMs}ms)`, 'info');
          renderStatsAndRequests();
        },
        onAbort: (reqId, keyword, elapsedMs) => {
          activeRequests = activeRequests.map((r) =>
            r.reqId === reqId ? { ...r, status: 'aborted', elapsedMs } : r,
          );
          logger.log('API', `请求 #${reqId} (q="${keyword}") 已中止，耗时 ${elapsedMs}ms`, 'warn');
          renderStatsAndRequests();
        },
        onComplete: (reqId, keyword, elapsedMs) => {
          activeRequests = activeRequests.map((r) =>
            r.reqId === reqId ? { ...r, status: 'completed', elapsedMs } : r,
          );
          logger.log('API', `请求 #${reqId} (q="${keyword}") 返回结果，耗时 ${elapsedMs}ms`, 'success');
          renderStatsAndRequests();
        },
        onError: (reqId, keyword, message, elapsedMs) => {
          activeRequests = activeRequests.map((r) =>
            r.reqId === reqId ? { ...r, status: 'error', elapsedMs, message } : r,
          );
          logger.log('API', `请求 #${reqId} (q="${keyword}") 失败: ${message}`, 'error');
          renderStatsAndRequests();
        },
      },
      logger,
    };

    const remountEngine = () => {
      activeCleanup?.();
      activeCleanup = null;

      if (!isSubscribed) {
        lifecycleStatusEl.textContent = '○ 已销毁 / 未订阅';
        lifecycleStatusEl.className = 'text-xs font-medium text-slate-500';
        toggleSubLabel.textContent = '重新订阅 / 挂载';
        return;
      }

      lifecycleStatusEl.textContent = '● 订阅运行中';
      lifecycleStatusEl.className = 'text-xs font-medium text-emerald-700';
      toggleSubLabel.textContent = '取消订阅 / 销毁';

      if (implMode === 'rxjs') {
        activeCleanup = mountRxjsSearch(inputEl, hooks);
        statImplEl.textContent = 'RxJS switchMap';
        statImplEl.className = 'text-sm font-semibold text-rose-700 mt-0.5';
        nativeOptionsEl.classList.add('hidden');
        codeSubtitleEl.textContent = '当前运行：RxJS 声明式数据流管道';
      } else {
        activeCleanup = mountNativeSearch(inputEl, hooks);
        statImplEl.textContent = '原生 JavaScript';
        statImplEl.className = 'text-sm font-semibold text-sky-700 mt-0.5';
        nativeOptionsEl.classList.remove('hidden');
        codeSubtitleEl.textContent = '当前运行：原生 JS 命令式定时器 + AbortController';
      }
    };

    // Mode switching
    btnRxjs.addEventListener('click', () => {
      if (implMode === 'rxjs') return;
      implMode = 'rxjs';
      btnRxjs.className = 'px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer bg-white text-slate-900 shadow-sm';
      btnNative.className = 'px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer text-slate-600 hover:text-slate-900';
      remountEngine();
    });

    btnNative.addEventListener('click', () => {
      if (implMode === 'native') return;
      implMode = 'native';
      btnNative.className = 'px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer bg-white text-slate-900 shadow-sm';
      btnRxjs.className = 'px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer text-slate-600 hover:text-slate-900';
      remountEngine();
    });

    btnToggleSub.addEventListener('click', () => {
      isSubscribed = !isSubscribed;
      remountEngine();
    });

    nativeAbortCb.addEventListener('change', () => {
      useNativeAbort = nativeAbortCb.checked;
      logger.log('NATIVE', `AbortController 已${useNativeAbort ? '开启' : '关闭（可观察旧请求覆盖新结果）'}`, 'warn');
    });

    // Delay mode controls
    const delayModesWrap = byId(container, 'search-delay-modes');
    const customSliderWrap = byId(container, 'search-custom-slider-wrap');
    const customSlider = byId<HTMLInputElement>(container, 'search-custom-slider');
    const customValEl = byId(container, 'search-custom-val');
    const customLabelEl = byId(container, 'search-custom-label');

    delayModesWrap.addEventListener('click', (event) => {
      const btn = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-delay-mode]');
      if (!btn) return;
      const mode = btn.dataset.delayMode as SearchDelayMode;
      delayMode = mode;

      delayModesWrap.querySelectorAll<HTMLButtonElement>('[data-delay-mode]').forEach((el) => {
        const active = el.dataset.delayMode === mode;
        el.className = active
          ? 'px-3 py-2 text-xs font-medium rounded-lg border text-left transition-colors cursor-pointer border-rose-600 bg-rose-50 text-rose-900'
          : 'px-3 py-2 text-xs font-medium rounded-lg border text-left transition-colors cursor-pointer border-slate-200 bg-white text-slate-700 hover:bg-slate-50';
      });

      customSliderWrap.classList.toggle('hidden', mode !== 'custom');
      logger.log('SYSTEM', `请求延迟策略切换为: ${mode}`, 'info');
    });

    customSlider.addEventListener('input', () => {
      customDelayMs = Number(customSlider.value);
      customValEl.textContent = `${customDelayMs} ms`;
      customLabelEl.textContent = `${customDelayMs}ms`;
    });

    // Auto race condition demo sequence
    const clearAutoTimers = () => {
      for (const id of autoTimers) window.clearTimeout(id);
      autoTimers = [];
    };

    byId(container, 'search-auto-race-btn').addEventListener('click', () => {
      clearAutoTimers();
      if (!isSubscribed) {
        isSubscribed = true;
        remountEngine();
      }
      inputEl.value = '';
      inputEl.dispatchEvent(new Event('input', { bubbles: true }));
      logger.log('SYSTEM', '开始自动竞态演示：依次输入 "r" -> 等待触发慢请求 -> 输入 "rxjs"', 'info');

      const step = (val: string, delay: number) => {
        const id = window.setTimeout(() => {
          inputEl.value = val;
          inputEl.dispatchEvent(new Event('input', { bubbles: true }));
        }, delay);
        autoTimers.push(id);
      };

      step('r', 80);       // waits 500ms -> triggers 2400ms slow request at ~580ms
      step('rx', 760);     // after "r" request is in flight!
      step('rxjs', 980);   // waits 500ms -> triggers 280ms fast request at ~1480ms, while "r" is still running!
    });

    byId(container, 'search-clear-input').addEventListener('click', () => {
      clearAutoTimers();
      inputEl.value = '';
      inputEl.dispatchEvent(new Event('input', { bubbles: true }));
      inputEl.focus();
    });

    byId(container, 'search-clear-requests').addEventListener('click', () => {
      activeRequests = [];
      renderStatsAndRequests();
    });

    byId(container, 'search-clear-logs').addEventListener('click', () => logger.clear());

    byId(container, 'search-reset-btn').addEventListener('click', () => {
      clearAutoTimers();
      if (debounceVisualTimer) window.clearInterval(debounceVisualTimer);
      debounceBarEl.style.width = '0%';
      debounceTextEl.textContent = '等待输入...';

      inputEl.value = '';
      currentResult = null;
      currentError = null;
      isLoading = false;
      activeRequests = [];
      statRenderedKwEl.textContent = '—';

      implMode = 'rxjs';
      btnRxjs.className = 'px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer bg-white text-slate-900 shadow-sm';
      btnNative.className = 'px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer text-slate-600 hover:text-slate-900';

      isSubscribed = true;
      useNativeAbort = true;
      nativeAbortCb.checked = true;
      delayMode = 'race';
      customDelayMs = 800;
      customSlider.value = '800';
      customValEl.textContent = '800 ms';
      customLabelEl.textContent = '800ms';
      customSliderWrap.classList.add('hidden');
      delayModesWrap.querySelectorAll<HTMLButtonElement>('[data-delay-mode]').forEach((el) => {
        const active = el.dataset.delayMode === 'race';
        el.className = active
          ? 'px-3 py-2 text-xs font-medium rounded-lg border text-left transition-colors cursor-pointer border-rose-600 bg-rose-50 text-rose-900'
          : 'px-3 py-2 text-xs font-medium rounded-lg border text-left transition-colors cursor-pointer border-slate-200 bg-white text-slate-700 hover:bg-slate-50';
      });

      logger.clear();
      remountEngine();
      renderStatsAndRequests();
      renderResultsArea();
      logger.log('SYSTEM', '搜索系统案例已重置为初始状态', 'info');
    });

    const unsubLog = logger.subscribe((entries) => renderLogList(logListEl, entries));

    remountEngine();
    renderStatsAndRequests();

    return () => {
      clearAutoTimers();
      if (debounceVisualTimer) window.clearInterval(debounceVisualTimer);
      activeCleanup?.();
      unsubLog();
    };
  },
};
