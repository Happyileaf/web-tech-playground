import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowLeftRight,
  Download,
  FlaskConical,
  Gauge,
  Radio,
  Timer,
  Upload,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { ExperimentControls } from '../../components/ExperimentControls';
import { MethodPanel } from '../../components/MethodPanel';
import { MetricCard } from '../../components/MetricCard';
import { StatusBadge } from '../../components/StatusBadge';
import { TimeSeriesPanel } from '../../components/TimeSeriesPanel';
import { buildMethodSnapshots } from '../../core/data-analysis/summarize';
import { useNow } from '../../hooks/useNow';
import { useExperimentStore } from '../../stores/experiment-store';
import {
  EXECUTION_MODE_LABELS,
  formatDuration,
  formatMetricValue,
  formatNumber,
} from '../../utils/format';

export const DashboardPage = () => {
  const experiment = useExperimentStore((state) => state.experiment);
  const experimentStatus = useExperimentStore((state) => state.experimentStatus);
  const methodStatuses = useExperimentStore((state) => state.methodStatuses);
  const measurements = useExperimentStore((state) => state.measurements);
  const observations = useExperimentStore((state) => state.observations);
  const errors = useExperimentStore((state) => state.errors);
  const draftConfig = useExperimentStore((state) => state.draftConfig);

  const now = useNow(500, experimentStatus === 'running');

  const snapshots = useMemo(
    () =>
      buildMethodSnapshots({
        measurements,
        observations,
        errors,
        statuses: methodStatuses,
      }),
    [measurements, observations, errors, methodStatuses],
  );

  const snapshotMap = useMemo(
    () => new Map(snapshots.map((snapshot) => [snapshot.methodId, snapshot])),
    [snapshots],
  );

  const a01 = snapshotMap.get('A01');
  const a02 = snapshotMap.get('A02');
  const a03 = snapshotMap.get('A03');
  const p03 = snapshotMap.get('P03');
  const n01 = snapshotMap.get('N01');
  const n02 = snapshotMap.get('N02');

  const elapsedMs = experiment ? Math.max(0, (experiment.endTime ?? now) - experiment.startTime) : 0;
  const durationMs = experiment?.config.durationMs ?? draftConfig.durationMs;
  const progressPercent = experiment
    ? experimentStatus === 'completed'
      ? 100
      : Math.min(100, durationMs > 0 ? (elapsedMs / durationMs) * 100 : 0)
    : 0;

  const online =
    n02?.stats.online !== null && n02?.stats.online !== undefined
      ? n02.stats.online
      : typeof navigator !== 'undefined'
        ? navigator.onLine
        : null;

  const n01Supported = n01?.stats.supported;
  const uploadStallValue = p03?.sampleCount
    ? p03.stats.currentlyStalled
      ? '停滞'
      : '正常'
    : '—';
  const uploadStallTone = p03?.stats.currentlyStalled ? 'rose' : p03?.sampleCount ? 'emerald' : 'slate';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-semibold text-[#1d1d1b]">
            <Gauge className="h-5 w-5 text-[#f6821f]" />
            实验控制台
          </h1>
          <p className="mt-1 text-sm text-[#73736c]">
            实时观察网络状态、各测量引擎运行情况与关键网络指标
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/comparison" className="bnml-btn bnml-btn-ghost">
            <ArrowLeftRight className="h-4 w-4" />
            方法对比
          </Link>
          <Link to="/experiment" className="bnml-btn bnml-btn-ghost">
            <FlaskConical className="h-4 w-4" />
            实验配置
          </Link>
        </div>
      </div>

      {!experiment ? (
        <div className="bnml-card flex flex-wrap items-center justify-between gap-4 px-5 py-4">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-8 w-8 items-center justify-center rounded-lg border border-[#f8c69a] bg-[#fff4e8] text-[#c2410c]">
              <Activity className="h-4 w-4" />
            </div>
            <div>
              <p className="text-sm font-medium text-[#1d1d1b]">尚未开始实验</p>
              <p className="mt-1 text-xs text-[#5f5f59]">
                默认配置已选择主动测速、被动观测与浏览器原生 API。点击「开始实验」即可运行；如需调整方法、参数或执行模式，请前往「实验配置」。
              </p>
            </div>
          </div>
          <Link to="/experiment" className="bnml-btn bnml-btn-primary">
            <FlaskConical className="h-4 w-4" />
            调整实验配置
          </Link>
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-3">
        <section className="bnml-card">
          <div className="bnml-card-header">
            <div>
              <h2 className="bnml-card-title">
                <Radio className="h-4 w-4 text-[#f6821f]" />
                网络状态
              </h2>
              <p className="bnml-card-subtitle">来自浏览器原生 API 与在线状态观察</p>
            </div>
            <StatusBadge
              status={online ? 'online' : 'offline'}
              label={online ? '浏览器在线' : '浏览器离线'}
            />
          </div>
          <div className="bnml-card-body space-y-3">
            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-lg border border-[#e3e3df] bg-[#fafaf9] px-3 py-2.5">
                <p className="text-[11px] text-[#73736c]">effectiveType</p>
                <p className="bnml-mono mt-1 text-sm text-[#1d1d1b]">
                  {n01Supported === false
                    ? '不支持'
                    : n01?.stats.effectiveType ?? '—'}
                </p>
              </div>
              <div className="rounded-lg border border-[#e3e3df] bg-[#fafaf9] px-3 py-2.5">
                <p className="text-[11px] text-[#73736c]">估算下行带宽</p>
                <p className="bnml-mono mt-1 text-sm text-[#1d1d1b]">
                  {n01?.stats.downlink !== null && n01?.stats.downlink !== undefined
                    ? formatMetricValue(n01.stats.downlink, 'Mbps')
                    : '—'}
                </p>
              </div>
              <div className="rounded-lg border border-[#e3e3df] bg-[#fafaf9] px-3 py-2.5">
                <p className="text-[11px] text-[#73736c]">估算 RTT</p>
                <p className="bnml-mono mt-1 text-sm text-[#1d1d1b]">
                  {n01?.stats.networkRtt !== null && n01?.stats.networkRtt !== undefined
                    ? formatMetricValue(n01.stats.networkRtt, 'ms')
                    : '—'}
                </p>
              </div>
              <div className="rounded-lg border border-[#e3e3df] bg-[#fafaf9] px-3 py-2.5">
                <p className="text-[11px] text-[#73736c]">省流模式</p>
                <p className="bnml-mono mt-1 text-sm text-[#1d1d1b]">
                  {n01?.stats.saveData === null || n01?.stats.saveData === undefined
                    ? '—'
                    : n01.stats.saveData
                      ? '开启'
                      : '关闭'}
                </p>
              </div>
            </div>
            <p className="flex items-center gap-1.5 text-[11px] text-[#8c8c85]">
              {online ? (
                <Wifi className="h-3.5 w-3.5 text-[#16a34a]" />
              ) : (
                <WifiOff className="h-3.5 w-3.5 text-[#dc2626]" />
              )}
              {n01Supported === undefined
                ? 'N01 尚未采集，Network Information API 估算值不可用时不解释为 0'
                : n01Supported === false
                  ? '当前浏览器不支持 Network Information API'
                  : 'downlink / rtt 为浏览器估算值，不是精确测量结果'}
            </p>
          </div>
        </section>

        <section className="bnml-card lg:col-span-2">
          <div className="bnml-card-header">
            <div>
              <h2 className="bnml-card-title">
                <FlaskConical className="h-4 w-4 text-[#f6821f]" />
                实验控制
              </h2>
              <p className="bnml-card-subtitle">创建、暂停、恢复、停止与重置当前实验</p>
            </div>
            {experiment ? <StatusBadge status={experimentStatus} /> : null}
          </div>
          <div className="bnml-card-body space-y-4">
            <ExperimentControls />

            {experiment ? (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#73736c]">
                  <span>
                    运行进度 · {EXECUTION_MODE_LABELS[experiment.executionMode]} · 已运行{' '}
                    {formatDuration(elapsedMs)} / 计划 {formatDuration(durationMs)}
                  </span>
                  <span className="bnml-mono text-[#5f5f59]">
                    {progressPercent.toFixed(1)}%
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-[#f0f0ed]">
                  <div
                    className="h-full rounded-full bg-[#f6821f]"
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>
                <div className="flex flex-wrap gap-2 pt-1">
                  {experiment.config.selectedMethodIds.map((methodId) => (
                    <span key={methodId} className="bnml-chip">
                      <span className="bnml-mono">{methodId}</span>
                      <StatusBadge status={methodStatuses[methodId] ?? 'idle'} />
                    </span>
                  ))}
                </div>
              </div>
            ) : (
              <div className="rounded-lg border border-[#e3e3df] bg-[#fafaf9] px-4 py-3 text-xs text-[#73736c]">
                默认配置：{draftConfig.selectedMethodIds.join('、')} ·{' '}
                {EXECUTION_MODE_LABELS[draftConfig.executionMode]} · 持续{' '}
                {formatDuration(draftConfig.durationMs)}
              </div>
            )}
          </div>
        </section>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <MetricCard
          title="下载速度"
          value={formatNumber(a01?.downloadMbps ?? null, 2)}
          unit="Mbps"
          icon={<Download className="h-4 w-4" />}
          tone="cyan"
          tag="A01 · 主动实测吞吐"
          subtitle={`均值 ${formatNumber(a01?.stats.download?.mean ?? null, 2)} Mbps · 样本 ${a01?.stats.download?.count ?? 0}`}
          hint={`测速服务：${draftConfig.serverBaseUrl || '当前站点（/api 代理）'}`}
        />
        <MetricCard
          title="上传速度"
          value={formatNumber(a02?.uploadMbps ?? null, 2)}
          unit="Mbps"
          icon={<Upload className="h-4 w-4" />}
          tone="emerald"
          tag="A02 · 主动实测吞吐"
          subtitle={`均值 ${formatNumber(a02?.stats.upload?.mean ?? null, 2)} Mbps · 样本 ${a02?.stats.upload?.count ?? 0}`}
          hint={`上传大小：${formatMetricValue(draftConfig.uploadSizeBytes / 1024 / 1024, 'MB')}`}
        />
        <MetricCard
          title="HTTP RTT"
          value={formatNumber(a03?.rttMs ?? null, 2)}
          unit="ms"
          icon={<Timer className="h-4 w-4" />}
          tone="violet"
          tag="A03 · 主动实测延迟"
          subtitle={`P50 ${formatNumber(a03?.stats.rtt?.p50 ?? null, 2)} ms · P95 ${formatNumber(a03?.stats.rtt?.p95 ?? null, 2)} ms`}
          hint="HTTP RTT 不等同于 ICMP Ping"
        />
        <MetricCard
          title="抖动"
          value={formatNumber(a03?.jitterMs ?? null, 2)}
          unit="ms"
          icon={<Activity className="h-4 w-4" />}
          tone="amber"
          tag="A03 · 相邻 RTT 差值"
          subtitle={`均值 ${formatNumber(a03?.stats.jitter?.mean ?? null, 2)} ms · 最大 ${formatNumber(a03?.stats.jitter?.max ?? null, 2)} ms`}
          hint="反映 RTT 波动程度"
        />
        <MetricCard
          title="请求失败率"
          value={formatNumber(a03?.stats.failureRatePercent ?? null, 1)}
          unit="%"
          icon={<AlertTriangle className="h-4 w-4" />}
          tone={(a03?.stats.failureRatePercent ?? 0) > 0 ? 'rose' : 'slate'}
          tag="A03 · 超时与网络失败"
          subtitle={`失败 ${a03?.errorCount ?? 0} 次 · 成功 ${a03?.stats.rtt?.count ?? 0} 次`}
          hint="失败率 = 失败次数 /（成功 + 失败）"
        />
        <MetricCard
          title="上传停滞状态"
          value={uploadStallValue}
          icon={<Upload className="h-4 w-4" />}
          tone={uploadStallTone}
          tag="P03 · 业务上传监控"
          subtitle={`最近速度 ${formatMetricValue(p03?.uploadMbps ?? null, 'Mbps')} · 停滞阈值 ${draftConfig.stallThresholdMs} ms`}
          hint={
            p03?.sampleCount
              ? `已完成 ${p03.stats.completedUploads ?? 0} 次 · 失败 ${p03.stats.failedUploads ?? 0} 次`
              : '启用 P03 业务上传模拟后生效'
          }
        />
      </div>

      <TimeSeriesPanel
        measurements={measurements}
        observations={observations}
        title="实时指标曲线"
        height={300}
      />

      <section className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-semibold text-[#1d1d1b]">
              <Activity className="h-4 w-4 text-[#f6821f]" />
              测量引擎状态
            </h2>
            <p className="mt-0.5 text-xs text-[#73736c]">
              九种测量方法独立运行，统一输出 Measurement / Observation 记录
            </p>
          </div>
        </div>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {snapshots.map((snapshot) => (
            <MethodPanel key={snapshot.methodId} snapshot={snapshot} />
          ))}
        </div>
      </section>
    </div>
  );
};
