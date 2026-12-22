import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeftRight, FlaskConical, Info, ListChecks } from 'lucide-react';
import { ComparisonTable } from '../../components/ComparisonTable';
import { StatusBadge } from '../../components/StatusBadge';
import { TimeSeriesPanel } from '../../components/TimeSeriesPanel';
import { buildMethodSnapshots, buildReportInsights } from '../../core/data-analysis/summarize';
import { useExperimentStore } from '../../stores/experiment-store';
import { EXECUTION_MODE_LABELS, formatDateTime } from '../../utils/format';

export const ComparisonPage = () => {
  const experiment = useExperimentStore((state) => state.experiment);
  const experimentStatus = useExperimentStore((state) => state.experimentStatus);
  const methodStatuses = useExperimentStore((state) => state.methodStatuses);
  const measurements = useExperimentStore((state) => state.measurements);
  const observations = useExperimentStore((state) => state.observations);
  const errors = useExperimentStore((state) => state.errors);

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

  const insights = useMemo(
    () =>
      experiment
        ? buildReportInsights({ experiment, snapshots, errors })
        : { differences: [], conclusions: [] },
    [experiment, snapshots, errors],
  );

  const selectedCount = experiment?.config.selectedMethodIds.length ?? 0;
  const runningCount = Object.values(methodStatuses).filter(
    (status) => status === 'running' || status === 'initializing',
  ).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-semibold text-[#1d1d1b]">
            <ArrowLeftRight className="h-5 w-5 text-[#f6821f]" />
            方法对比
          </h1>
          <p className="mt-1 text-sm text-[#73736c]">
            在同一实验与网络环境下横向比较不同测量方法的结果，并观察时间序列响应差异
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/experiment" className="bnml-btn bnml-btn-ghost">
            <FlaskConical className="h-4 w-4" />
            调整实验配置
          </Link>
        </div>
      </div>

      {experiment ? (
        <div className="bnml-card flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-xs text-[#73736c]">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="flex items-center gap-2 text-sm text-[#2c2c28]">
              <span className="font-medium">{experiment.name}</span>
              <StatusBadge status={experimentStatus} />
            </span>
            <span>执行模式：{EXECUTION_MODE_LABELS[experiment.executionMode]}</span>
            <span>开始时间：{formatDateTime(experiment.startTime)}</span>
            <span>
              参与方法 {selectedCount} 个 · 运行中 {runningCount} 个
            </span>
          </div>
          <div className="flex items-center gap-3">
            <span>Measurement {measurements.length} 条</span>
            <span>Observation {observations.length} 条</span>
            <span>异常 {errors.length} 条</span>
          </div>
        </div>
      ) : (
        <div className="bnml-card flex flex-wrap items-center justify-between gap-4 px-5 py-4">
          <div className="flex items-start gap-3">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#f6821f]" />
            <p className="text-sm text-[#4a4a45]">
              当前还没有实验数据。请在「实验配置」中选择多种测量方法并开始实验，对比表与时间序列图会实时更新。
            </p>
          </div>
          <Link to="/experiment" className="bnml-btn bnml-btn-primary">
            <FlaskConical className="h-4 w-4" />
            去配置实验
          </Link>
        </div>
      )}

      <section className="bnml-card">
        <div className="bnml-card-header">
          <div>
            <h2 className="bnml-card-title">
              <ListChecks className="h-4 w-4 text-[#f6821f]" />
              指标对比表
            </h2>
            <p className="bnml-card-subtitle">
              表格保留数据语义标注：浏览器估算、主动实测吞吐、业务观测值与请求耗时不可直接等同
            </p>
          </div>
        </div>
        <div className="bnml-card-body pt-1">
          <ComparisonTable snapshots={snapshots} />
        </div>
      </section>

      <TimeSeriesPanel
        measurements={measurements}
        observations={observations}
        height={360}
        title="时间序列对比"
        subtitle="支持选择下载速度、上传速度、RTT、抖动与丢包率，将不同测量方法绘制到同一张图中"
      />

      <section className="bnml-card">
        <div className="bnml-card-header">
          <div>
            <h2 className="bnml-card-title">
              <ArrowLeftRight className="h-4 w-4 text-[#f6821f]" />
              当前方法差异摘要
            </h2>
            <p className="bnml-card-subtitle">
              基于当前已采集数据自动生成，仅用于辅助观察差异来源
            </p>
          </div>
        </div>
        <div className="bnml-card-body">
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
            <div className="rounded-lg border border-dashed border-[#e3e3df] bg-[#fafaf9] px-4 py-6 text-center text-sm text-[#73736c]">
              同时采集多种方法的数据后，会在此展示主动测速、浏览器估算与业务观测之间的差异摘要。
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
