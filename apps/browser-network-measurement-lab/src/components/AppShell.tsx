import { useEffect, useMemo } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import {
  Activity,
  ArrowLeftRight,
  FileText,
  FlaskConical,
  Gauge,
  Server,
} from 'lucide-react';
import { collectExperimentEnvironment } from '../core/shared/environment';
import { useServerHealth } from '../hooks/useServerHealth';
import { useExperimentStore } from '../stores/experiment-store';
import { StatusBadge } from './StatusBadge';

const NAV_ITEMS = [
  { to: '/', label: '实验控制台', description: '实时指标与引擎状态', icon: Gauge, end: true },
  {
    to: '/comparison',
    label: '方法对比',
    description: '指标对比与时间序列',
    icon: ArrowLeftRight,
    end: false,
  },
  {
    to: '/experiment',
    label: '实验配置',
    description: '方法选择与参数设置',
    icon: FlaskConical,
    end: false,
  },
  {
    to: '/reports',
    label: '实验报告',
    description: '历史记录与数据导出',
    icon: FileText,
    end: false,
  },
];

export const AppShell = () => {
  const initialize = useExperimentStore((state) => state.initialize);
  const draftConfig = useExperimentStore((state) => state.draftConfig);
  const experiment = useExperimentStore((state) => state.experiment);
  const experimentStatus = useExperimentStore((state) => state.experimentStatus);
  const health = useServerHealth(draftConfig.serverBaseUrl, 5000);
  const environment = useMemo(() => collectExperimentEnvironment(), []);

  useEffect(() => {
    void initialize();
  }, [initialize]);

  const navLinkClass = ({ isActive }: { isActive: boolean }): string =>
    `group flex items-start gap-3 rounded-md border px-3 py-2.5 transition-colors ${
      isActive
        ? 'border-[#f8c69a] bg-[#fff4e8] text-[#c2410c]'
        : 'border-transparent text-[#4a4a45] hover:border-[#e3e3df] hover:bg-[#fafaf9] hover:text-[#1d1d1b]'
    }`;

  const mobileNavClass = ({ isActive }: { isActive: boolean }): string =>
    `flex items-center gap-2 whitespace-nowrap rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
      isActive
        ? 'border-[#f8c69a] bg-[#fff4e8] text-[#c2410c]'
        : 'border-[#e3e3df] bg-white text-[#4a4a45] hover:border-[#d4d4d0]'
    }`;

  return (
    <div className="min-h-screen bg-[#f6f6f4] text-[#1d1d1b]">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-[#e3e3df] bg-white lg:flex">
        <div className="flex items-center gap-3 border-b border-[#efefec] px-5 py-4">
          <div className="flex h-9 w-9 items-center justify-center rounded-md bg-[#f6821f] text-white">
            <Activity className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-semibold tracking-wide text-[#1d1d1b]">BNML</p>
            <p className="text-[10px] leading-tight text-[#73736c]">
              Browser Network
              <br />
              Measurement Lab
            </p>
          </div>
        </div>

        <nav className="flex flex-1 flex-col gap-1 px-3 py-3">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink key={item.to} to={item.to} end={item.end} className={navLinkClass}>
                <Icon className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  <span className="block text-sm font-medium">{item.label}</span>
                  <span className="mt-0.5 block text-[11px] text-[#8c8c85]">
                    {item.description}
                  </span>
                </span>
              </NavLink>
            );
          })}
        </nav>

        <div className="border-t border-[#efefec] px-5 py-4 text-[11px] text-[#73736c]">
          <p className="flex items-center gap-1.5">
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                health.status === 'online'
                  ? 'bg-[#16a34a]'
                  : health.status === 'offline'
                    ? 'bg-[#dc2626]'
                    : 'bg-[#b0b0aa]'
              }`}
            />
            {health.status === 'online'
              ? `测速服务在线${health.region ? ` · ${health.region}` : ''}`
              : health.status === 'offline'
                ? '测速服务离线'
                : '检测测速服务…'}
          </p>
          <p className="mt-2 text-[#8c8c85]">
            {environment.browser} · {environment.operatingSystem}
          </p>
        </div>
      </aside>

      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b border-[#e3e3df] bg-white px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-md bg-[#f6821f] text-white lg:hidden">
              <Activity className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              {experiment ? (
                <div className="flex items-center gap-2">
                  <span className="truncate text-sm font-medium text-[#1d1d1b]">
                    {experiment.name}
                  </span>
                  <StatusBadge status={experimentStatus} />
                </div>
              ) : (
                <span className="text-sm text-[#73736c]">尚未开始实验</span>
              )}
              <p className="hidden text-[11px] text-[#8c8c85] sm:block">
                浏览器网络测速与质量检测实验平台
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2 text-xs">
            <span
              className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1 ${
                health.status === 'online'
                  ? 'border-[#bbf7d0] bg-[#ecfdf3] text-[#166534]'
                  : health.status === 'offline'
                    ? 'border-[#fecaca] bg-[#fef2f2] text-[#b91c1c]'
                    : 'border-[#e3e3df] bg-[#fafaf9] text-[#73736c]'
              }`}
            >
              <Server className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">
                {health.status === 'online'
                  ? `测速服务在线${health.region ? ` · ${health.region}` : ''}`
                  : health.status === 'offline'
                    ? '测速服务离线'
                    : '检测中…'}
              </span>
              <span className="sm:hidden">
                {health.status === 'online' ? '服务在线' : health.status === 'offline' ? '服务离线' : '…'}
              </span>
            </span>
          </div>
        </header>

        <div className="flex gap-1.5 overflow-x-auto border-b border-[#e3e3df] bg-white px-4 py-2 lg:hidden">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink key={item.to} to={item.to} end={item.end} className={mobileNavClass}>
                <Icon className="h-3.5 w-3.5" />
                {item.label}
              </NavLink>
            );
          })}
        </div>

        <main className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
};
