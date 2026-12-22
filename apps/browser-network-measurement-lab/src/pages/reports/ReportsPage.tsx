import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Clock,
  Database,
  Download,
  FileText,
  Info,
  ListChecks,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { ComparisonTable } from '../../components/ComparisonTable';
import { StatusBadge } from '../../components/StatusBadge';
import { TimeSeriesPanel } from '../../components/TimeSeriesPanel';
import {
  buildMethodSnapshots,
  buildReportInsights,
  deriveStatusesFromRecords,
} from '../../core/data-analysis/summarize';
import type { NumericStats } from '../../core/data-analysis/statistics';
import {
  exportExperimentAsCsv,
  exportExperimentAsJson,
} from '../../core/data-analysis/export';
import type {
  Experiment,
  ExperimentError,
  Measurement,
  Observation,
} from '../../core/measurement-model/types';
import { bnmlLogError } from '../../core/shared/logger';
import {
  getErrorsByExperiment,
  getExperimentById,
  getMeasurementsByExperiment,
  getObservationsByExperiment,
} from '../../core/storage/repository';
import { useExperimentStore } from '../../stores/experiment-store';
import {
  EXECUTION_MODE_LABELS,
  formatBytes,
  formatDateTime,
  formatDuration,
  formatJsonPreview,
  formatMetricValue,
  formatNumber,
} from '../../utils/format';

interface ReportData {
  experiment: Experiment;
  measurements: Measurement[];
  observations: Observation[];
  errors: ExperimentError[];
}

interface StatRow {
  key: string;
  methodId: string;
  methodName: string;
  metricLabel: string;
  unit: string;
  stats: NumericStats;
}

const InfoRow = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="rounded-lg border border-[#e3e3df] bg-[#fafaf9] px-3.5 py-3">
    <p className="text-[11px] text-[#73736c]">{label}</p>
    <div className="mt-1 text-sm text-[#2c2c28]">{children}</div>
  </div>
);

const SectionCard = ({
  icon,
  title,
  subtitle,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) => (
  <section className="bnml-card">
    <div className="bnml-card-header">
      <div>
        <h2 className="bnml-card-title">
          {icon}
          {title}
        </h2>
        {subtitle ? <p className="bnml-card-subtitle">{subtitle}</p> : null}
      </div>
    </div>
    <div className="bnml-card-body">{children}</div>
  </section>
);

export const ReportsPage = () => {
  const history = useExperimentStore((state) => state.history);
  const refreshHistory = useExperimentStore((state) => state.refreshHistory);
  const deleteHistoryExperiment = useExperimentStore((state) => state.deleteHistoryExperiment);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [report, setReport] = useState<ReportData | null>(null);
  const [loading, setLoading] = useState(false);

  const loadReport = async (experimentId: string): Promise<void> => {
    setLoading(true);
    try {
      const [experiment, measurements, observations, errors] = await Promise.all([
        getExperimentById(experimentId),
        getMeasurementsByExperiment(experimentId),
        getObservationsByExperiment(experimentId),
        getErrorsByExperiment(experimentId),
      ]);
      if (!experiment) {
        setReport(null);
        return;
      }
      setReport({ experiment, measurements, observations, errors });
    } catch (error) {
      bnmlLogError('loadReport', error);
      setReport(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void refreshHistory();
  }, [refreshHistory]);

  useEffect(() => {
    if (!selectedId && history.length > 0) {
      setSelectedId(history[0].id);
      return;
    }
    if (selectedId && !history.some((item) => item.id === selectedId)) {
      setSelectedId(history.length > 0 ? history[0].id : null);
      setReport(null);
    }
  }, [history, selectedId]);

  useEffect(() => {
    if (selectedId) {
      void loadReport(selectedId);
    }
  }, [selectedId]);

  const methodIds = report?.experiment.config.selectedMethodIds ?? [];

  const statuses = useMemo(
    () =>
      report
        ? deriveStatusesFromRecords(
            methodIds,
            report.measurements,
            report.observations,
            report.errors,
          )
        : {},
    [report, methodIds],
  );

  const snapshots = useMemo(
    () =>
      report
        ? buildMethodSnapshots({
            methodIds,
            measurements: report.measurements,
            observations: report.observations,
            errors: report.errors,
            statuses,
          })
        : [],
    [report, methodIds, statuses],
  );

  const insights = useMemo(
    () =>
      report
        ? buildReportInsights({
            experiment: report.experiment,
            snapshots,
            errors: report.errors,
          })
        : { differences: [], conclusions: [] },
    [report, snapshots],
  );

  const statRows = useMemo<StatRow[]>(() => {
    if (!report) return [];
    const rows: StatRow[] = [];
    for (const snapshot of snapshots) {
      const push = (metricLabel: string, unit: string, stats?: NumericStats | null): void => {
        if (!stats) return;
        rows.push({
          key: `${snapshot.methodId}-${metricLabel}`,
          methodId: snapshot.methodId,
          methodName: snapshot.name,
          metricLabel,
          unit,
          stats,
        });
      };
      push('下载', 'Mbps', snapshot.stats.download);
      push('上传', 'Mbps', snapshot.stats.upload);
      push('RTT', 'ms', snapshot.stats.rtt);
      push('抖动', 'ms', snapshot.stats.jitter);
      push('丢包率', '%', snapshot.stats.packetLoss);
      push('业务资源吞吐', 'Mbps', snapshot.stats.resourceThroughput);
      push('业务请求耗时', 'ms', snapshot.stats.requestDuration);
      push('业务上传速度', 'Mbps', snapshot.stats.uploadSpeed);
    }
    return rows;
  }, [report, snapshots]);

  const networkInfoObservations =
    report?.observations.filter((record) => record.methodId === 'N01') ?? [];
  const onlineObservations =
    report?.observations.filter((record) => record.methodId === 'N02') ?? [];
  const latestNetworkInfo = networkInfoObservations[networkInfoObservations.length - 1];
  const latestOnline = onlineObservations[onlineObservations.length - 1];
  const networkChangeEvents = networkInfoObservations
    .filter((record) => record.data.reason === 'change')
    .slice(-20);
  const onlineEvents = onlineObservations
    .filter((record) => record.data.event !== 'poll')
    .slice(-20);

  const handleRefresh = async (): Promise<void> => {
    await refreshHistory();
    if (selectedId) await loadReport(selectedId);
  };

  const handleDelete = async (
    experimentId: string,
    event: React.MouseEvent<HTMLButtonElement>,
  ): Promise<void> => {
    event.stopPropagation();
    if (!window.confirm('确定删除该实验记录及其全部测量、观测与异常数据吗？')) return;
    await deleteHistoryExperiment(experimentId);
    if (selectedId === experimentId) {
      setSelectedId(null);
      setReport(null);
    }
  };

  const handleExportJson = (): void => {
    if (!report) return;
    exportExperimentAsJson(
      report.experiment,
      report.measurements,
      report.observations,
      report.errors,
    );
  };

  const handleExportCsv = (): void => {
    if (!report) return;
    exportExperimentAsCsv(
      report.experiment,
      report.measurements,
      report.observations,
      report.errors,
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-semibold text-[#1d1d1b]">
            <FileText className="h-5 w-5 text-[#f6821f]" />
            实验报告
          </h1>
          <p className="mt-1 text-sm text-[#73736c]">
            查看历史实验记录、完整测量数据与自动分析结论，支持导出 JSON / CSV
          </p>
        </div>
        <button type="button" className="bnml-btn bnml-btn-ghost" onClick={() => void handleRefresh()}>
          <RefreshCw className="h-4 w-4" />
          刷新历史与报告
        </button>
      </div>

      <div className="grid gap-4 xl:grid-cols-[320px_minmax(0,1fr)]">
        <aside className="bnml-card h-fit">
          <div className="bnml-card-header">
            <div>
              <h2 className="bnml-card-title">
                <Database className="h-4 w-4 text-[#f6821f]" />
                历史实验
              </h2>
              <p className="bnml-card-subtitle">IndexedDB 本地持久化 · 共 {history.length} 条</p>
            </div>
          </div>
          <div className="bnml-card-body max-h-[72vh] space-y-2 overflow-y-auto">
            {history.length === 0 ? (
              <div className="rounded-lg border border-dashed border-[#e3e3df] bg-[#fafaf9] px-4 py-6 text-center text-xs text-[#73736c]">
                暂无实验记录，完成一次实验后会自动出现在这里。
                <div className="mt-3">
                  <Link to="/experiment" className="bnml-btn bnml-btn-primary">
                    去配置实验
                  </Link>
                </div>
              </div>
            ) : (
              history.map((item) => {
                const selected = item.id === selectedId;
                return (
                  <div
                    key={item.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => setSelectedId(item.id)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') setSelectedId(item.id);
                    }}
                    className={`cursor-pointer rounded-lg border p-3 transition-colors ${
                      selected
                        ? 'border-[#f6821f] bg-[#fff4e8]'
                        : 'border-[#e3e3df] bg-[#fafaf9] hover:border-[#d4d4d0]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="line-clamp-2 text-sm font-medium text-[#1d1d1b]">{item.name}</p>
                      <button
                        type="button"
                        className="rounded-md p-1 text-[#8c8c85] transition-colors hover:bg-[#fef2f2] hover:text-[#b91c1c]"
                        title="删除实验记录"
                        onClick={(event) => {
                          void handleDelete(item.id, event);
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <StatusBadge status={item.status} />
                      <span className="text-[11px] text-[#73736c]">
                        {EXECUTION_MODE_LABELS[item.executionMode]}
                      </span>
                    </div>
                    <p className="mt-2 flex items-center gap-1 text-[11px] text-[#73736c]">
                      <Clock className="h-3 w-3" />
                      {formatDateTime(item.startTime)}
                    </p>
                    <p className="mt-1 text-[11px] text-[#8c8c85]">
                      方法 {item.config.selectedMethodIds.join('、')}
                    </p>
                  </div>
                );
              })
            )}
          </div>
        </aside>

        <div className="min-w-0 space-y-4">
          {loading ? (
            <div className="bnml-card px-5 py-10 text-center text-sm text-[#73736c]">
              正在加载实验数据…
            </div>
          ) : !report ? (
            <div className="bnml-card flex flex-col items-center gap-3 px-5 py-14 text-center">
              <FileText className="h-8 w-8 text-[#a3a39c]" />
              <p className="text-sm text-[#5f5f59]">请选择左侧历史实验查看报告</p>
              <p className="max-w-md text-xs text-[#8c8c85]">
                报告包含实验基本信息、浏览器环境、网络环境信息、各方法结果、时间序列、方法间差异、失败异常与实验结论。
              </p>
            </div>
          ) : (
            <>
              <section className="bnml-card">
                <div className="bnml-card-header">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="truncate text-base font-semibold text-[#1d1d1b]">
                        {report.experiment.name}
                      </h2>
                      <StatusBadge status={report.experiment.status} />
                    </div>
                    <p className="bnml-card-subtitle bnml-mono">
                      {report.experiment.id} · {formatDateTime(report.experiment.startTime)}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className="bnml-btn bnml-btn-ghost" onClick={() => void loadReport(report.experiment.id)}>
                      <RefreshCw className="h-4 w-4" />
                      刷新
                    </button>
                    <button type="button" className="bnml-btn bnml-btn-primary" onClick={handleExportJson}>
                      <Download className="h-4 w-4" />
                      导出 JSON
                    </button>
                    <button type="button" className="bnml-btn bnml-btn-emerald" onClick={handleExportCsv}>
                      <Download className="h-4 w-4" />
                      导出 CSV
                    </button>
                  </div>
                </div>
                <div className="bnml-card-body grid gap-2.5 text-xs text-[#73736c] sm:grid-cols-3">
                  <div className="rounded-lg border border-[#e3e3df] bg-[#fafaf9] px-3 py-2">
                    Measurement：<span className="bnml-mono text-[#2c2c28]">{report.measurements.length}</span>
                  </div>
                  <div className="rounded-lg border border-[#e3e3df] bg-[#fafaf9] px-3 py-2">
                    Observation：<span className="bnml-mono text-[#2c2c28]">{report.observations.length}</span>
                  </div>
                  <div className="rounded-lg border border-[#e3e3df] bg-[#fafaf9] px-3 py-2">
                    失败 / 异常：<span className="bnml-mono text-[#2c2c28]">{report.errors.length}</span>
                  </div>
                </div>
              </section>

              <SectionCard
                icon={<Info className="h-4 w-4 text-[#f6821f]" />}
                title="实验基本信息"
                subtitle="实验配置与执行条件会作为实验记录的一部分保存"
              >
                <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  <InfoRow label="执行模式">{EXECUTION_MODE_LABELS[report.experiment.executionMode]}</InfoRow>
                  <InfoRow label="开始时间">{formatDateTime(report.experiment.startTime)}</InfoRow>
                  <InfoRow label="结束时间">{formatDateTime(report.experiment.endTime)}</InfoRow>
                  <InfoRow label="实验持续时长">
                    {report.experiment.endTime
                      ? formatDuration(report.experiment.endTime - report.experiment.startTime)
                      : '—'}
                  </InfoRow>
                  <InfoRow label="测速服务器">
                    {report.experiment.config.serverBaseUrl || '当前站点（/api 代理）'}
                  </InfoRow>
                  <InfoRow label="计划持续时间">
                    {formatDuration(report.experiment.config.durationMs)}
                  </InfoRow>
                  <InfoRow label="下载文件大小">
                    {formatMetricValue(report.experiment.config.downloadSizeBytes / 1024 / 1024, 'MB')}
                  </InfoRow>
                  <InfoRow label="上传文件大小">
                    {formatMetricValue(report.experiment.config.uploadSizeBytes / 1024 / 1024, 'MB')}
                  </InfoRow>
                  <InfoRow label="主动采样间隔">
                    {report.experiment.config.samplingIntervalMs} ms
                  </InfoRow>
                  <InfoRow label="RTT 测量间隔">{report.experiment.config.rttIntervalMs} ms</InfoRow>
                  <InfoRow label="网络信息采样间隔">
                    {report.experiment.config.networkInfoPollIntervalMs} ms
                  </InfoRow>
                  <InfoRow label="Cloudflare Speed Test">
                    {report.experiment.config.enableCloudflare
                      ? `启用（最长 ${formatDuration(report.experiment.config.cloudflareTestDurationMs)}）`
                      : '未启用'}
                  </InfoRow>
                  <InfoRow label="业务上传模拟">
                    {report.experiment.config.enableBusinessSimulation
                      ? `启用（间隔 ${report.experiment.config.businessUploadIntervalMs} ms，停滞阈值 ${report.experiment.config.stallThresholdMs} ms）`
                      : '未启用'}
                  </InfoRow>
                  <InfoRow label="参与测量方法">
                    <div className="flex flex-wrap gap-1.5">
                      {report.experiment.config.selectedMethodIds.map((methodId) => (
                        <span key={methodId} className="bnml-chip bnml-mono">
                          {methodId}
                        </span>
                      ))}
                    </div>
                  </InfoRow>
                </div>
              </SectionCard>

              <SectionCard
                icon={<Database className="h-4 w-4 text-[#f6821f]" />}
                title="浏览器与设备环境"
                subtitle="记录实验发生时的浏览器、操作系统与网络环境快照"
              >
                <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                  <InfoRow label="浏览器">{report.experiment.environment.browser ?? '—'}</InfoRow>
                  <InfoRow label="操作系统">
                    {report.experiment.environment.operatingSystem ?? '—'}
                  </InfoRow>
                  <InfoRow label="在线状态">
                    {report.experiment.environment.online ? '在线' : '离线'}
                  </InfoRow>
                  <InfoRow label="环境快照时间">
                    {formatDateTime(report.experiment.environment.timestamp)}
                  </InfoRow>
                  <div className="sm:col-span-2 lg:col-span-4">
                    <InfoRow label="User-Agent">
                      <span className="break-all text-xs text-[#5f5f59]">
                        {report.experiment.environment.userAgent || '—'}
                      </span>
                    </InfoRow>
                  </div>
                  <div className="sm:col-span-2 lg:col-span-4">
                    <InfoRow label="Network Information API 环境快照">
                      {report.experiment.environment.connection ? (
                        <div className="flex flex-wrap gap-2 text-xs">
                          <span className="bnml-chip">
                            effectiveType: {report.experiment.environment.connection.effectiveType ?? '—'}
                          </span>
                          <span className="bnml-chip">
                            downlink:{' '}
                            {formatMetricValue(
                              report.experiment.environment.connection.downlink,
                              'Mbps',
                            )}
                          </span>
                          <span className="bnml-chip">
                            rtt: {formatMetricValue(report.experiment.environment.connection.rtt, 'ms')}
                          </span>
                          <span className="bnml-chip">
                            saveData:{' '}
                            {report.experiment.environment.connection.saveData === null ||
                            report.experiment.environment.connection.saveData === undefined
                              ? '—'
                              : report.experiment.environment.connection.saveData
                                ? '开启'
                                : '关闭'}
                          </span>
                        </div>
                      ) : (
                        <span className="text-xs text-[#73736c]">浏览器未提供 Network Information API</span>
                      )}
                    </InfoRow>
                  </div>
                </div>
              </SectionCard>

              <SectionCard
                icon={<Activity className="h-4 w-4 text-[#f6821f]" />}
                title="网络环境信息"
                subtitle="来自 N01 Network Information API 与 N02 Online / Offline 的观测记录"
              >
                <div className="space-y-4">
                  <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                    <InfoRow label="最新 effectiveType">
                      {latestNetworkInfo
                        ? latestNetworkInfo.data.supported === false
                          ? '不支持'
                          : String(latestNetworkInfo.data.effectiveType ?? '—')
                        : '未记录'}
                    </InfoRow>
                    <InfoRow label="最新估算 downlink">
                      {latestNetworkInfo && latestNetworkInfo.data.supported !== false
                        ? formatMetricValue(
                            typeof latestNetworkInfo.data.downlink === 'number'
                              ? latestNetworkInfo.data.downlink
                              : null,
                            'Mbps',
                          )
                        : '—'}
                    </InfoRow>
                    <InfoRow label="最新估算 RTT">
                      {latestNetworkInfo && latestNetworkInfo.data.supported !== false
                        ? formatMetricValue(
                            typeof latestNetworkInfo.data.rtt === 'number'
                              ? latestNetworkInfo.data.rtt
                              : null,
                            'ms',
                          )
                        : '—'}
                    </InfoRow>
                    <InfoRow label="最新在线状态">
                      {latestOnline
                        ? latestOnline.data.online
                          ? '在线'
                          : '离线'
                        : '未记录'}
                    </InfoRow>
                  </div>

                  {networkChangeEvents.length > 0 ? (
                    <div>
                      <p className="mb-2 text-xs font-medium text-[#5f5f59]">
                        Network Information API change 事件（最近 {networkChangeEvents.length} 条）
                      </p>
                      <div className="overflow-x-auto">
                        <table className="bnml-table min-w-[720px]">
                          <thead>
                            <tr>
                              <th>时间</th>
                              <th>effectiveType</th>
                              <th>downlink (Mbps)</th>
                              <th>rtt (ms)</th>
                              <th>saveData</th>
                            </tr>
                          </thead>
                          <tbody>
                            {networkChangeEvents.map((record) => (
                              <tr key={record.id}>
                                <td className="bnml-mono text-xs">{formatDateTime(record.timestamp)}</td>
                                <td>{String(record.data.effectiveType ?? '—')}</td>
                                <td>{formatNumber(
                                  typeof record.data.downlink === 'number' ? record.data.downlink : null,
                                  2,
                                )}</td>
                                <td>{formatNumber(
                                  typeof record.data.rtt === 'number' ? record.data.rtt : null,
                                  2,
                                )}</td>
                                <td>
                                  {record.data.saveData === null || record.data.saveData === undefined
                                    ? '—'
                                    : record.data.saveData
                                      ? '开启'
                                      : '关闭'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-[#8c8c85]">
                      未记录到 change 事件（网络环境可能未发生变化，或浏览器不支持该事件）。
                    </p>
                  )}

                  {onlineEvents.length > 0 ? (
                    <div>
                      <p className="mb-2 text-xs font-medium text-[#5f5f59]">
                        Online / Offline 事件（最近 {onlineEvents.length} 条）
                      </p>
                      <div className="overflow-x-auto">
                        <table className="bnml-table min-w-[480px]">
                          <thead>
                            <tr>
                              <th>时间</th>
                              <th>事件</th>
                              <th>navigator.onLine</th>
                            </tr>
                          </thead>
                          <tbody>
                            {onlineEvents.map((record) => (
                              <tr key={record.id}>
                                <td className="bnml-mono text-xs">{formatDateTime(record.timestamp)}</td>
                                <td>{String(record.data.event ?? '—')}</td>
                                <td>{record.data.online ? '在线' : '离线'}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ) : null}
                </div>
              </SectionCard>

              <SectionCard
                icon={<ListChecks className="h-4 w-4 text-[#f6821f]" />}
                title="各方法测量结果"
                subtitle="保留数据来源语义，不同来源的数值不能直接等同"
              >
                <div className="space-y-5">
                  <ComparisonTable snapshots={snapshots} />
                  {statRows.length > 0 ? (
                    <div>
                      <p className="mb-2 text-xs font-medium text-[#5f5f59]">统计详情</p>
                      <div className="overflow-x-auto">
                        <table className="bnml-table min-w-[760px]">
                          <thead>
                            <tr>
                              <th>方法</th>
                              <th>指标</th>
                              <th>样本数</th>
                              <th>平均值</th>
                              <th>P50</th>
                              <th>P95</th>
                              <th>最小值</th>
                              <th>最大值</th>
                            </tr>
                          </thead>
                          <tbody>
                            {statRows.map((row) => (
                              <tr key={row.key}>
                                <td>
                                  <span className="bnml-mono mr-1.5 text-[11px] text-[#73736c]">
                                    {row.methodId}
                                  </span>
                                  {row.methodName}
                                </td>
                                <td>{row.metricLabel}</td>
                                <td className="bnml-mono">{row.stats.count}</td>
                                <td className="bnml-mono">
                                  {formatNumber(row.stats.mean, 2)} {row.unit}
                                </td>
                                <td className="bnml-mono">
                                  {formatNumber(row.stats.p50, 2)} {row.unit}
                                </td>
                                <td className="bnml-mono">
                                  {formatNumber(row.stats.p95, 2)} {row.unit}
                                </td>
                                <td className="bnml-mono">
                                  {formatNumber(row.stats.min, 2)} {row.unit}
                                </td>
                                <td className="bnml-mono">
                                  {formatNumber(row.stats.max, 2)} {row.unit}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ) : null}
                </div>
              </SectionCard>

              <TimeSeriesPanel
                key={report.experiment.id}
                measurements={report.measurements}
                observations={report.observations}
                height={340}
                title="测量结果时间序列"
                subtitle="横轴为时间，纵轴按指标单位展示；浏览器估算、主动实测与业务观测以不同曲线标注"
              />

              <SectionCard
                icon={<BarChart3 className="h-4 w-4 text-[#f6821f]" />}
                title="方法间测量差异"
                subtitle="差异分析基于已采集数据，仅用于辅助理解来源与网络路径差异"
              >
                {insights.differences.length > 0 ? (
                  <div className="grid gap-3 lg:grid-cols-2">
                    {insights.differences.map((item) => (
                      <div
                        key={item.label}
                        className="rounded-lg border border-[#e3e3df] bg-[#fafaf9] p-4"
                      >
                        <p className="text-sm font-medium text-[#1d1d1b]">{item.label}</p>
                        <p className="mt-1.5 text-xs leading-relaxed text-[#5f5f59]">{item.detail}</p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-[#8c8c85]">
                    未同时采集到可对比的方法数据，无法生成差异摘要。
                  </p>
                )}
              </SectionCard>

              <SectionCard
                icon={<AlertTriangle className="h-4 w-4 text-[#f6821f]" />}
                title="测量失败与异常"
                subtitle="保留超时、网络错误、上传中断等失败记录及原始元数据"
              >
                {report.errors.length > 0 ? (
                  <div className="overflow-x-auto">
                    <table className="bnml-table min-w-[760px]">
                      <thead>
                        <tr>
                          <th>时间</th>
                          <th>方法</th>
                          <th>失败信息</th>
                          <th>元数据</th>
                        </tr>
                      </thead>
                      <tbody>
                        {report.errors.map((error) => (
                          <tr key={error.id}>
                            <td className="bnml-mono whitespace-nowrap text-xs">
                              {formatDateTime(error.timestamp)}
                            </td>
                            <td>
                              <span className="bnml-mono text-xs">{error.methodId}</span>
                            </td>
                            <td className="text-[#b91c1c]">{error.message}</td>
                            <td className="break-all text-[11px] text-[#73736c]">
                              {formatJsonPreview(error.metadata, 220)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="rounded-lg border border-[#bbf7d0] bg-[#ecfdf3] px-4 py-3 text-xs text-[#166534]">
                    实验过程中未记录到测量失败或异常。
                  </div>
                )}
              </SectionCard>

              <SectionCard
                icon={<FileText className="h-4 w-4 text-[#f6821f]" />}
                title="实验结论"
                subtitle="根据本次实验配置与采集数据自动生成"
              >
                <ol className="space-y-2">
                  {insights.conclusions.map((conclusion, index) => (
                    <li
                      key={`${index}-${conclusion.slice(0, 12)}`}
                      className="flex gap-2.5 rounded-lg border border-[#e3e3df] bg-[#fafaf9] px-3.5 py-3 text-xs leading-relaxed text-[#4a4a45]"
                    >
                      <span className="bnml-mono mt-0.5 text-[11px] text-[#f6821f]">
                        {String(index + 1).padStart(2, '0')}
                      </span>
                      <span>{conclusion}</span>
                    </li>
                  ))}
                </ol>
                <p className="mt-3 flex items-start gap-1.5 text-[11px] leading-relaxed text-[#8c8c85]">
                  <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  实验数据规模：{formatBytes(
                    JSON.stringify(report.measurements).length +
                      JSON.stringify(report.observations).length,
                  )}{' '}
                  JSON 文本（仅供估算），完整原始数据可通过导出 JSON 获取。
                </p>
              </SectionCard>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
