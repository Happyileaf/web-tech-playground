import { useMemo, useState } from 'react';
import { Activity } from 'lucide-react';
import type {
  Measurement,
  MeasurementMetric,
  Observation,
} from '../core/measurement-model/types';
import { buildTimeSeries } from '../core/data-analysis/summarize';
import { RealtimeChart } from './RealtimeChart';

const METRIC_OPTIONS: Array<{ metric: MeasurementMetric; label: string; unit: string }> = [
  { metric: 'download', label: '下载速度', unit: 'Mbps' },
  { metric: 'upload', label: '上传速度', unit: 'Mbps' },
  { metric: 'rtt', label: 'RTT', unit: 'ms' },
  { metric: 'jitter', label: '抖动', unit: 'ms' },
  { metric: 'packetLoss', label: '丢包率', unit: '%' },
];

interface TimeSeriesPanelProps {
  measurements: Measurement[];
  observations: Observation[];
  initialMetric?: MeasurementMetric;
  height?: number;
  windowMs?: number;
  title?: string;
  subtitle?: string;
}

export const TimeSeriesPanel = ({
  measurements,
  observations,
  initialMetric = 'download',
  height = 320,
  windowMs,
  title = '统一时间序列对比',
  subtitle = '不同来源指标语义不同，曲线用于观察趋势、响应速度与稳定性差异，不能直接等同为同一种测量值',
}: TimeSeriesPanelProps) => {
  const [metric, setMetric] = useState<MeasurementMetric>(initialMetric);
  const series = useMemo(
    () => buildTimeSeries(metric, measurements, observations),
    [metric, measurements, observations],
  );
  const currentOption =
    METRIC_OPTIONS.find((option) => option.metric === metric) ?? METRIC_OPTIONS[0];

  return (
    <section className="bnml-card">
      <div className="bnml-card-header">
        <div className="min-w-0">
          <h2 className="bnml-card-title">
            <Activity className="h-4 w-4 text-[#f6821f]" />
            {title}
          </h2>
          <p className="bnml-card-subtitle">{subtitle}</p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {METRIC_OPTIONS.map((option) => (
            <button
              key={option.metric}
              type="button"
              onClick={() => setMetric(option.metric)}
              className={`rounded-lg border px-2.5 py-1 text-xs transition-colors ${
                metric === option.metric
                  ? 'border-[#f6821f] bg-[#fff4e8] text-[#c2410c]'
                  : 'border-[#d4d4d0] bg-[#ffffff] text-[#5f5f59] hover:border-[#c4c4bf] hover:text-[#2c2c28]'
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>
      <div className="bnml-card-body">
        <RealtimeChart
          series={series}
          metricLabel={currentOption.label}
          unit={currentOption.unit}
          height={height}
          windowMs={windowMs}
        />
        {series.length > 0 ? (
          <div className="mt-3 flex flex-wrap gap-2">
            {series.map((item) => (
              <span key={item.id} className="bnml-chip">
                {item.sourceType === 'derived-observation' ? '派生观测' : 'Measurement'} · {item.semantic}
              </span>
            ))}
          </div>
        ) : null}
      </div>
    </section>
  );
};
