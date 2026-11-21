import { DASHBOARD_NATIVE_CODE, DASHBOARD_RXJS_CODE } from '../../common/code-snippets';
import type { DashboardAlert } from '../../common/mock-api';
import type { DemoModule } from '../00-concepts';
import { byId, escapeHtml, icons } from '../../utils/dom';
import { StreamLogger, renderLogList } from '../../utils/logger';
import {
  mountNativeDashboard,
  type DashboardHooks,
  type DashboardSnapshot,
  type DashboardSourceState,
} from './native';
import { mountRxjsDashboard } from './rxjs';

type ImplMode = 'rxjs' | 'native';

export const dashboardDemo: DemoModule = {
  mount(container: HTMLElement): () => void {
    const logger = new StreamLogger(80);
    let implMode: ImplMode = 'rxjs';
    let isSubscribed = true;
    let useCpuBuffer = false;
    let renderCount = 0;
    let cpuHistory: number[] = [];
    let alertHistory: DashboardAlert[] = [];
    let manualAlertTrigger: (() => void) | null = null;
    let activeCleanup: (() => void) | null = null;

    const sourceState: DashboardSourceState = {
      cpuActive: true,
      memoryActive: true,
      usersActive: true,
      alertsActive: true,
    };

    const rawCounts = {
      cpu: 0,
      memory: 0,
      users: 0,
      alerts: 0,
    };

    container.innerHTML = `
      <div class="space-y-6">
        <!-- Header -->
        <section class="bg-white border border-slate-200 rounded-xl p-6">
          <div class="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
            <div class="space-y-1">
              <p class="text-xs font-medium text-slate-500">第四部分 · 案例二 · 建议讲解时长 12 分钟</p>
              <h1 class="text-2xl font-semibold tracking-tight text-slate-900">实时监控大屏：多数据源组合与高频批处理</h1>
              <p class="text-sm text-slate-600">
                4 个更新频率完全独立的异步数据源（CPU 1s、内存 3s、在线人数与告警 WebSocket），展示 <code class="font-mono text-rose-700">combineLatest</code> 与 <code class="font-mono text-rose-700">bufferTime(5000)</code>。
              </p>
            </div>

            <div class="flex flex-wrap items-center gap-3 shrink-0">
              <div class="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg" role="tablist">
                <button id="dash-mode-rxjs" class="px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer bg-white text-slate-900 shadow-sm">
                  RxJS (combineLatest)
                </button>
                <button id="dash-mode-native" class="px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer text-slate-600 hover:text-slate-900">
                  原生 JavaScript
                </button>
              </div>

              <button id="dash-toggle-sub" class="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer">
                ${icons.power}
                <span id="dash-toggle-sub-label">暂停 / 取消订阅</span>
              </button>

              <button id="dash-reset-btn" class="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer">
                ${icons.reset}
                <span>重置演示</span>
              </button>
            </div>
          </div>
        </section>

        <!-- Control Strip: Independent Data Sources + BufferTime Toggle -->
        <section class="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div class="space-y-1">
              <span class="text-xs font-semibold text-slate-800">独立数据源开关（验证每个源独立运行）</span>
              <p class="text-xs text-slate-500">可单独暂停任意数据源，观察其余数据源变化时大屏如何组合最新快照。</p>
            </div>

            <div class="flex flex-wrap items-center gap-2.5">
              <button id="src-toggle-cpu" class="px-3 py-1.5 text-xs font-medium rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 cursor-pointer whitespace-nowrap">
                CPU 1s：运行中
              </button>
              <button id="src-toggle-mem" class="px-3 py-1.5 text-xs font-medium rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 cursor-pointer whitespace-nowrap">
                内存 3s：运行中
              </button>
              <button id="src-toggle-users" class="px-3 py-1.5 text-xs font-medium rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 cursor-pointer whitespace-nowrap">
                在线人数 WS：运行中
              </button>
              <button id="src-toggle-alerts" class="px-3 py-1.5 text-xs font-medium rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 cursor-pointer whitespace-nowrap">
                告警 WS：运行中
              </button>
            </div>
          </div>

          <div class="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div class="flex flex-wrap items-center gap-4">
              <label class="inline-flex items-center gap-2 text-xs font-medium text-slate-800 cursor-pointer">
                <input id="dash-buffer-cb" type="checkbox" class="rounded border-slate-300 text-rose-600 focus:ring-rose-500" />
                <span>启用高频批处理：CPU <code class="font-mono text-rose-700">bufferTime(5000)</code> 每 5 秒计算均值</span>
              </label>
              <span class="text-xs text-slate-500 font-mono tabular-nums">
                CPU 原始采样 <strong id="dash-raw-cpu" class="text-slate-900">0</strong> 次 vs 大屏渲染 <strong id="dash-render-count" class="text-rose-700">0</strong> 次
              </span>
            </div>

            <button id="dash-push-alert-btn" class="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer">
              ${icons.alert}
              <span>手动注入一条系统告警</span>
            </button>
          </div>
        </section>

        <!-- Waiting Banner (for combineLatest initial emission demonstration) -->
        <div id="dash-wait-banner" class="hidden bg-amber-50 border border-amber-200 rounded-xl px-5 py-3 text-xs text-amber-800">
          <strong class="font-semibold">combineLatest 等待首次齐备：</strong>
          <span id="dash-wait-text">等待各数据源发出首次数据...</span>
        </div>

        <!-- 4 Metric Cards -->
        <section class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
          <div class="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
            <div class="flex items-center justify-between text-xs text-slate-500">
              <span>CPU 使用率</span>
              <span class="font-mono">1s / 均值</span>
            </div>
            <div class="flex items-baseline justify-between gap-2">
              <span id="metric-cpu" class="text-3xl font-semibold font-mono tabular-nums text-slate-900">--%</span>
              <span id="metric-cpu-avg" class="text-xs font-mono tabular-nums text-slate-500">累积均值: --%</span>
            </div>
            <div class="h-1.5 bg-slate-100 rounded-full overflow-hidden">
              <div id="metric-cpu-bar" class="h-full w-0 bg-rose-600 transition-[width] duration-200"></div>
            </div>
          </div>

          <div class="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
            <div class="flex items-center justify-between text-xs text-slate-500">
              <span>内存使用率</span>
              <span class="font-mono">3s 轮询</span>
            </div>
            <div class="flex items-baseline justify-between gap-2">
              <span id="metric-mem" class="text-3xl font-semibold font-mono tabular-nums text-slate-900">--%</span>
              <span class="text-xs font-mono tabular-nums text-slate-500">采样 <span id="dash-raw-mem">0</span> 次</span>
            </div>
            <div class="h-1.5 bg-slate-100 rounded-full overflow-hidden">
              <div id="metric-mem-bar" class="h-full w-0 bg-sky-600 transition-[width] duration-200"></div>
            </div>
          </div>

          <div class="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
            <div class="flex items-center justify-between text-xs text-slate-500">
              <span>在线用户数</span>
              <span class="font-mono">WebSocket</span>
            </div>
            <div class="flex items-baseline justify-between gap-2">
              <span id="metric-users" class="text-3xl font-semibold font-mono tabular-nums text-slate-900">---</span>
              <span class="text-xs font-mono tabular-nums text-slate-500">推送 <span id="dash-raw-users">0</span> 次</span>
            </div>
            <p class="text-xs text-slate-500 truncate" id="dash-last-reason">等待首次组合快照...</p>
          </div>

          <div class="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
            <div class="flex items-center justify-between text-xs text-slate-500">
              <span>最新告警状态</span>
              <span class="font-mono">WebSocket</span>
            </div>
            <p id="metric-alert-level" class="text-sm font-semibold text-slate-900">等待告警流...</p>
            <p id="metric-alert-msg" class="text-xs text-slate-600 line-clamp-2">尚未收到告警事件</p>
          </div>
        </section>

        <!-- Main Split: Trend Chart + Alerts & Logs -->
        <div class="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <div class="xl:col-span-7 space-y-6">
            <!-- CPU Sparkline SVG -->
            <div class="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div class="flex items-center justify-between">
                <div>
                  <h2 class="text-base font-semibold text-slate-900">CPU 渲染趋势图（受 bufferTime 开关影响）</h2>
                  <p class="text-xs text-slate-500 mt-0.5">关闭批处理时每 1 秒重绘一次；开启 bufferTime(5000) 后每 5 秒聚合重绘一次</p>
                </div>
                <span id="dash-spark-mode" class="text-xs font-mono text-rose-700 font-medium">实时直出</span>
              </div>

              <div class="bg-slate-50 border border-slate-200 rounded-lg p-4">
                <svg id="dash-sparkline" viewBox="0 0 600 160" class="w-full h-40 overflow-visible" role="img" aria-label="CPU 趋势折线图">
                  <line x1="0" y1="40" x2="600" y2="40" stroke="#e2e8f0" stroke-dasharray="4 4" />
                  <line x1="0" y1="80" x2="600" y2="80" stroke="#e2e8f0" stroke-dasharray="4 4" />
                  <line x1="0" y1="120" x2="600" y2="120" stroke="#e2e8f0" stroke-dasharray="4 4" />
                  <polyline id="dash-spark-line" fill="none" stroke="#e11d48" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" points="" />
                </svg>
              </div>
            </div>

            <!-- Code Comparison -->
            <div class="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div class="px-5 py-3 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between">
                <span class="text-xs font-semibold text-slate-800">多流聚合代码对比</span>
                <span class="text-xs text-slate-500">combineLatest + bufferTime</span>
              </div>
              <div class="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-200">
                <div class="p-4 space-y-2">
                  <div class="text-xs font-medium text-sky-700">原生 JavaScript</div>
                  <pre class="bg-slate-900 text-slate-100 rounded-lg p-3 text-[11px] font-mono leading-relaxed overflow-x-auto max-h-60 custom-scroll"><code>${escapeHtml(DASHBOARD_NATIVE_CODE)}</code></pre>
                </div>
                <div class="p-4 space-y-2">
                  <div class="text-xs font-medium text-rose-700">RxJS</div>
                  <pre class="bg-slate-900 text-slate-100 rounded-lg p-3 text-[11px] font-mono leading-relaxed overflow-x-auto max-h-60 custom-scroll"><code>${escapeHtml(DASHBOARD_RXJS_CODE)}</code></pre>
                </div>
              </div>
            </div>
          </div>

          <!-- Right Column: Alerts Stream + Execution Logs -->
          <div class="xl:col-span-5 space-y-6">
            <div class="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div class="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between">
                <span class="text-xs font-semibold text-slate-800">系统告警实时流</span>
                <span class="text-xs font-mono text-slate-500 tabular-nums">共 <span id="dash-alert-total">0</span> 条</span>
              </div>
              <div id="dash-alert-list" class="max-h-[200px] overflow-y-auto divide-y divide-slate-100 custom-scroll">
                <div class="py-8 text-center text-xs text-slate-400">等待 WebSocket 告警事件...</div>
              </div>
            </div>

            <div class="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div class="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between">
                <span class="text-xs font-semibold text-slate-800">数据流运行日志</span>
                <button id="dash-clear-logs" class="text-xs text-slate-500 hover:text-slate-900 cursor-pointer">清空日志</button>
              </div>
              <div id="dash-log-list" class="max-h-[300px] min-h-[220px] overflow-y-auto custom-scroll"></div>
            </div>
          </div>
        </div>
      </div>
    `;

    // Element Refs
    const btnRxjs = byId<HTMLButtonElement>(container, 'dash-mode-rxjs');
    const btnNative = byId<HTMLButtonElement>(container, 'dash-mode-native');
    const btnToggleSub = byId<HTMLButtonElement>(container, 'dash-toggle-sub');
    const toggleSubLabel = byId(container, 'dash-toggle-sub-label');
    const bufferCb = byId<HTMLInputElement>(container, 'dash-buffer-cb');

    const waitBannerEl = byId(container, 'dash-wait-banner');
    const waitTextEl = byId(container, 'dash-wait-text');

    const rawCpuEl = byId(container, 'dash-raw-cpu');
    const rawMemEl = byId(container, 'dash-raw-mem');
    const rawUsersEl = byId(container, 'dash-raw-users');
    const renderCountEl = byId(container, 'dash-render-count');

    const metricCpuEl = byId(container, 'metric-cpu');
    const metricCpuAvgEl = byId(container, 'metric-cpu-avg');
    const metricCpuBarEl = byId(container, 'metric-cpu-bar');
    const metricMemEl = byId(container, 'metric-mem');
    const metricMemBarEl = byId(container, 'metric-mem-bar');
    const metricUsersEl = byId(container, 'metric-users');
    const lastReasonEl = byId(container, 'dash-last-reason');
    const alertLevelEl = byId(container, 'metric-alert-level');
    const alertMsgEl = byId(container, 'metric-alert-msg');

    const sparkLineEl = byId<SVGPolylineElement>(container, 'dash-spark-line');
    const sparkModeEl = byId(container, 'dash-spark-mode');
    const alertListEl = byId(container, 'dash-alert-list');
    const alertTotalEl = byId(container, 'dash-alert-total');
    const logListEl = byId(container, 'dash-log-list');

    const drawSparkline = () => {
      if (cpuHistory.length === 0) {
        sparkLineEl.setAttribute('points', '');
        return;
      }
      const maxPoints = 24;
      const pts = cpuHistory.slice(-maxPoints);
      const stepX = pts.length > 1 ? 600 / (pts.length - 1) : 600;
      const pointsAttr = pts
        .map((val, idx) => {
          const x = Math.round(idx * stepX);
          const y = Math.round(150 - (val / 100) * 140);
          return `${x},${y}`;
        })
        .join(' ');
      sparkLineEl.setAttribute('points', pointsAttr);
    };

    const renderAlertList = () => {
      alertTotalEl.textContent = String(alertHistory.length);
      if (alertHistory.length === 0) {
        alertListEl.innerHTML = `<div class="py-8 text-center text-xs text-slate-400">等待 WebSocket 告警事件...</div>`;
        return;
      }
      alertListEl.innerHTML = alertHistory
        .slice(0, 12)
        .map((a) => {
          const levelClass =
            a.level === 'CRITICAL'
              ? 'text-red-700'
              : a.level === 'WARN'
                ? 'text-amber-700'
                : 'text-sky-700';
          return `
            <div class="px-4 py-2.5 flex items-start justify-between gap-3 text-xs">
              <div class="space-y-0.5 min-w-0">
                <span class="font-mono font-semibold ${levelClass}">${a.level}</span>
                <p class="text-slate-700 break-words">${escapeHtml(a.message)}</p>
              </div>
              <span class="text-slate-400 font-mono tabular-nums shrink-0">${a.time}</span>
            </div>
          `;
        })
        .join('');
    };

    const hooks: DashboardHooks = {
      getSourceState: () => sourceState,
      getUseCpuBuffer: () => useCpuBuffer,
      onCpuRawSample: () => {
        rawCounts.cpu += 1;
        rawCpuEl.textContent = String(rawCounts.cpu);
      },
      onMemoryRawSample: () => {
        rawCounts.memory += 1;
        rawMemEl.textContent = String(rawCounts.memory);
      },
      onUsersRawSample: () => {
        rawCounts.users += 1;
        rawUsersEl.textContent = String(rawCounts.users);
      },
      onAlertRawSample: (alert) => {
        rawCounts.alerts += 1;
        alertHistory = [alert, ...alertHistory].slice(0, 20);
        renderAlertList();
      },
      onWaitNotice: (missing) => {
        waitBannerEl.classList.remove('hidden');
        waitTextEl.textContent = `尚未收到来自 [ ${missing.join(' · ')} ] 的首条数据，暂不输出组合快照`;
      },
      onSnapshot: (snap: DashboardSnapshot) => {
        waitBannerEl.classList.add('hidden');
        renderCount += 1;
        renderCountEl.textContent = String(renderCount);

        metricCpuEl.textContent = `${snap.cpu}%`;
        metricCpuBarEl.style.width = `${snap.cpu}%`;
        const avg = snap.cpuSampleCount > 0 ? Math.round(snap.cpuCumulativeSum / snap.cpuSampleCount) : snap.cpu;
        metricCpuAvgEl.textContent = `scan 累积均值: ${avg}%`;

        metricMemEl.textContent = `${snap.memory}%`;
        metricMemBarEl.style.width = `${snap.memory}%`;

        metricUsersEl.textContent = snap.onlineUsers.toLocaleString();
        lastReasonEl.textContent = `最近触发: ${snap.sourceReason}`;

        alertLevelEl.textContent = `[${snap.latestAlert.level}] · ${snap.latestAlert.time}`;
        alertLevelEl.className =
          snap.latestAlert.level === 'CRITICAL'
            ? 'text-sm font-semibold text-red-700'
            : snap.latestAlert.level === 'WARN'
              ? 'text-sm font-semibold text-amber-700'
              : 'text-sm font-semibold text-slate-900';
        alertMsgEl.textContent = snap.latestAlert.message;

        cpuHistory = [...cpuHistory, snap.cpu].slice(-30);
        drawSparkline();
      },
      registerManualAlertTrigger: (fn) => {
        manualAlertTrigger = fn;
      },
      logger,
    };

    const remount = () => {
      activeCleanup?.();
      activeCleanup = null;
      manualAlertTrigger = null;

      if (!isSubscribed) {
        toggleSubLabel.textContent = '恢复 / 建立订阅';
        return;
      }

      toggleSubLabel.textContent = '暂停 / 取消订阅';
      sparkModeEl.textContent = useCpuBuffer ? 'bufferTime(5000) 均值批处理' : '实时直出';

      if (implMode === 'rxjs') {
        activeCleanup = mountRxjsDashboard(hooks);
      } else {
        activeCleanup = mountNativeDashboard(hooks);
      }
    };

    // Source toggle helpers
    const syncSourceButtons: Array<() => void> = [];
    const setupSourceToggle = (btnId: string, key: keyof DashboardSourceState, label: string) => {
      const btn = byId<HTMLButtonElement>(container, btnId);
      const syncBtn = () => {
        const active = sourceState[key];
        btn.textContent = `${label}：${active ? '运行中' : '已暂停'}`;
        btn.className = active
          ? 'px-3 py-1.5 text-xs font-medium rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 cursor-pointer whitespace-nowrap'
          : 'px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-slate-100 text-slate-500 cursor-pointer whitespace-nowrap';
      };
      syncSourceButtons.push(syncBtn);
      btn.addEventListener('click', () => {
        sourceState[key] = !sourceState[key];
        syncBtn();
        logger.log('SYSTEM', `数据源 [${label}] 已${sourceState[key] ? '恢复' : '暂停'}`, 'warn');
      });
    };

    setupSourceToggle('src-toggle-cpu', 'cpuActive', 'CPU 1s');
    setupSourceToggle('src-toggle-mem', 'memoryActive', '内存 3s');
    setupSourceToggle('src-toggle-users', 'usersActive', '在线人数 WS');
    setupSourceToggle('src-toggle-alerts', 'alertsActive', '告警 WS');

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

    bufferCb.addEventListener('change', () => {
      useCpuBuffer = bufferCb.checked;
      remount();
    });

    byId(container, 'dash-push-alert-btn').addEventListener('click', () => {
      manualAlertTrigger?.();
    });

    byId(container, 'dash-clear-logs').addEventListener('click', () => logger.clear());

    byId(container, 'dash-reset-btn').addEventListener('click', () => {
      activeCleanup?.();
      activeCleanup = null;

      implMode = 'rxjs';
      btnRxjs.className = 'px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer bg-white text-slate-900 shadow-sm';
      btnNative.className = 'px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer text-slate-600 hover:text-slate-900';

      isSubscribed = true;
      useCpuBuffer = false;
      bufferCb.checked = false;

      sourceState.cpuActive = true;
      sourceState.memoryActive = true;
      sourceState.usersActive = true;
      sourceState.alertsActive = true;
      for (const fn of syncSourceButtons) fn();

      renderCount = 0;
      rawCounts.cpu = 0;
      rawCounts.memory = 0;
      rawCounts.users = 0;
      rawCounts.alerts = 0;
      rawCpuEl.textContent = '0';
      rawMemEl.textContent = '0';
      rawUsersEl.textContent = '0';
      renderCountEl.textContent = '0';

      cpuHistory = [];
      alertHistory = [];
      drawSparkline();
      renderAlertList();

      metricCpuEl.textContent = '--%';
      metricCpuAvgEl.textContent = 'scan 累积均值: --%';
      metricCpuBarEl.style.width = '0%';
      metricMemEl.textContent = '--%';
      metricMemBarEl.style.width = '0%';
      metricUsersEl.textContent = '---';
      lastReasonEl.textContent = '等待首次组合快照...';
      alertLevelEl.textContent = '等待告警流...';
      alertLevelEl.className = 'text-sm font-semibold text-slate-900';
      alertMsgEl.textContent = '尚未收到告警事件';

      logger.clear();
      remount();
      logger.log('SYSTEM', '实时监控大屏案例已重置', 'info');
    });

    const unsubLog = logger.subscribe((entries) => renderLogList(logListEl, entries));
    remount();

    return () => {
      activeCleanup?.();
      unsubLog();
    };
  },
};
