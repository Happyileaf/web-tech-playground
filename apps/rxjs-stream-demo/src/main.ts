import './style.css';
import { conceptsDemo, type DemoModule } from './demos/00-concepts';
import { searchDemo } from './demos/01-search';
import { dashboardDemo } from './demos/02-dashboard';
import { autoSaveDemo } from './demos/03-autosave';
import { boundariesDemo } from './demos/04-boundaries';
import { byId, escapeHtml } from './utils/dom';

type RouteId = 'concepts' | 'search' | 'dashboard' | 'autosave' | 'boundaries';

interface RouteMeta {
  id: RouteId;
  navLabel: string;
  stage: string;
  duration: string;
  title: string;
  module: DemoModule;
}

const ROUTES: RouteMeta[] = [
  {
    id: 'concepts',
    navLabel: '概念沙盒',
    stage: '第一 & 二部分',
    duration: '15 分钟',
    title: '为什么需要 RxJS · Observable / Observer / Subscription / Operator / Subject',
    module: conceptsDemo,
  },
  {
    id: 'search',
    navLabel: '搜索系统',
    stage: '第三部分 · 案例一',
    duration: '12 分钟',
    title: '单一事件源中的复杂异步：防抖、去重与 switchMap 防竞态',
    module: searchDemo,
  },
  {
    id: 'dashboard',
    navLabel: '实时监控',
    stage: '第四部分 · 案例二',
    duration: '12 分钟',
    title: '多数据源组合与高频批处理：combineLatest 与 bufferTime',
    module: dashboardDemo,
  },
  {
    id: 'autosave',
    navLabel: '自动保存',
    stage: '第五部分 · 案例三',
    duration: '12 分钟',
    title: '多事件汇聚与任务队列编排：merge 与 concatMap',
    module: autoSaveDemo,
  },
  {
    id: 'boundaries',
    navLabel: '操作符与边界',
    stage: '第六部分',
    duration: '9 分钟',
    title: '三大 Map 并发对比、选型边界与听众自测问答',
    module: boundariesDemo,
  },
];

function getInitialRoute(): RouteId {
  const hash = window.location.hash.replace(/^#/, '') as RouteId;
  if (ROUTES.some((r) => r.id === hash)) {
    return hash;
  }
  return 'concepts';
}

const appRoot = document.getElementById('app');
if (!appRoot) {
  throw new Error('Missing #app root element');
}

appRoot.innerHTML = `
  <div class="min-h-screen flex flex-col bg-slate-50 text-slate-900">
    <!-- Strict 3-Zone Top Bar -->
    <header class="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
      <div class="max-w-[1320px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
        <!-- Zone 1: Single-line Wordmark -->
        <a href="#concepts" id="brand-home-link" class="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 hover:text-rose-700 transition-colors">
          RxJS Stream Lab
        </a>

        <!-- Zone 2: 5 concise single-line nav links -->
        <nav class="hidden md:flex items-center gap-7 text-sm font-medium" aria-label="演示模块导航">
          ${ROUTES.map(
            (r) => `
            <a
              href="#${r.id}"
              data-nav-route="${r.id}"
              class="py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 border-transparent text-slate-600 hover:text-slate-900"
            >
              ${escapeHtml(r.navLabel)}
            </a>
          `,
          ).join('')}
        </nav>

        <!-- Zone 3: 1 Primary Action -->
        <div class="flex items-center shrink-0">
          <button id="open-agenda-btn" class="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer">
            分享议程
          </button>
        </div>
      </div>

      <!-- Mobile Horizontal Nav Fallback -->
      <div class="md:hidden border-t border-slate-100 px-4 py-2 flex items-center gap-4 overflow-x-auto text-xs font-medium">
        ${ROUTES.map(
          (r) => `
          <a
            href="#${r.id}"
            data-nav-route="${r.id}"
            class="py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 border-transparent text-slate-600"
          >
            ${escapeHtml(r.navLabel)}
          </a>
        `,
        ).join('')}
      </div>
    </header>

    <!-- Main Stage -->
    <main id="demo-stage" class="flex-1 max-w-[1320px] w-full mx-auto px-6 py-8"></main>

    <!-- Clean Editorial Footer -->
    <footer class="border-t border-slate-200 bg-white mt-12">
      <div class="max-w-[1320px] mx-auto px-6 py-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs text-slate-500">
        <span>RxJS 技术分享演示工程 · 从原生事件监听到响应式数据流</span>
        <span>TypeScript · Vite · RxJS</span>
      </div>
    </footer>

    <!-- Presentation Agenda Modal -->
    <div id="agenda-modal" class="hidden fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[1px] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="agenda-title">
      <div class="bg-white border border-slate-200 rounded-xl max-w-2xl w-full shadow-lg overflow-hidden">
        <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 id="agenda-title" class="text-base font-semibold text-slate-900">60 分钟技术分享议程与现场切换</h2>
            <p class="text-xs text-slate-500 mt-0.5">问题引入 → 基础概念 → 业务案例 → 核心原理 → 适用边界</p>
          </div>
          <button id="close-agenda-btn" class="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer">
            关闭
          </button>
        </div>

        <div class="divide-y divide-slate-100">
          ${ROUTES.map(
            (r) => `
            <button data-agenda-jump="${r.id}" class="w-full px-6 py-3.5 text-left hover:bg-slate-50 transition-colors flex items-center justify-between gap-4 cursor-pointer">
              <div class="space-y-0.5">
                <div class="text-xs font-medium text-rose-700">${escapeHtml(r.stage)} · ${escapeHtml(r.duration)}</div>
                <div class="text-sm font-semibold text-slate-900">${escapeHtml(r.navLabel)} — ${escapeHtml(r.title)}</div>
              </div>
              <span class="text-xs font-medium text-slate-500 shrink-0">前往演示 →</span>
            </button>
          `,
          ).join('')}
        </div>

        <div class="px-6 py-4 bg-slate-50 border-t border-slate-200 text-xs text-slate-600 leading-relaxed">
          核心观点：RxJS 的核心价值不是替代事件监听，而是提供一种统一的方式来组织、组合和控制异步数据流。不要为了使用 RxJS 而使用 RxJS。
        </div>
      </div>
    </div>
  </div>
`;

const stageEl = byId(appRoot, 'demo-stage');
const agendaModalEl = byId(appRoot, 'agenda-modal');
let activeRoute: RouteId | null = null;
let currentCleanup: (() => void) | null = null;

function navigate(routeId: RouteId, updateHash = true): void {
  const meta = ROUTES.find((r) => r.id === routeId) ?? ROUTES[0];
  if (activeRoute === meta.id) return;

  currentCleanup?.();
  currentCleanup = null;

  activeRoute = meta.id;
  if (updateHash && window.location.hash !== `#${meta.id}`) {
    window.history.replaceState(null, '', `#${meta.id}`);
  }

  document.querySelectorAll<HTMLAnchorElement>('[data-nav-route]').forEach((link) => {
    const isActive = link.dataset.navRoute === meta.id;
    link.className = isActive
      ? 'py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 border-rose-600 text-slate-900 font-semibold'
      : 'py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 border-transparent text-slate-600 hover:text-slate-900';
  });

  currentCleanup = meta.module.mount(stageEl);
}

document.addEventListener('click', (event) => {
  const navLink = (event.target as HTMLElement).closest<HTMLAnchorElement>('[data-nav-route]');
  if (navLink) {
    event.preventDefault();
    const id = navLink.dataset.navRoute as RouteId;
    navigate(id);
    return;
  }

  const jumpBtn = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-agenda-jump]');
  if (jumpBtn) {
    const id = jumpBtn.dataset.agendaJump as RouteId;
    agendaModalEl.classList.add('hidden');
    navigate(id);
  }
});

byId(appRoot, 'brand-home-link').addEventListener('click', (event) => {
  event.preventDefault();
  navigate('concepts');
});

byId(appRoot, 'open-agenda-btn').addEventListener('click', () => {
  agendaModalEl.classList.remove('hidden');
});

byId(appRoot, 'close-agenda-btn').addEventListener('click', () => {
  agendaModalEl.classList.add('hidden');
});

agendaModalEl.addEventListener('click', (event) => {
  if (event.target === agendaModalEl) {
    agendaModalEl.classList.add('hidden');
  }
});

window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !agendaModalEl.classList.contains('hidden')) {
    agendaModalEl.classList.add('hidden');
  }
});

window.addEventListener('hashchange', () => {
  navigate(getInitialRoute(), false);
});

navigate(getInitialRoute(), true);
