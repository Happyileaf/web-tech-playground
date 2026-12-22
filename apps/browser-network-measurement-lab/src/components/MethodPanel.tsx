import { AlertTriangle, Radio } from 'lucide-react';
import type { MethodSnapshot } from '../core/data-analysis/summarize';
import type { MethodCategory } from '../core/measurement-model/types';
import { formatMetricValue } from '../utils/format';
import { StatusBadge } from './StatusBadge';

interface MethodPanelProps {
  snapshot: MethodSnapshot;
}

const CATEGORY_STYLES: Record<MethodCategory, string> = {
  active: 'border-[#f8c69a] bg-[#fff4e8] text-[#c2410c]',
  passive: 'border-[#bbf7d0] bg-[#ecfdf3] text-[#166534]',
  native: 'border-[#c7daf5] bg-[#e8f0fb] text-[#0051c3]',
  'third-party': 'border-[#fde68a] bg-[#fffbeb] text-[#92400e]',
};

interface MetricItem {
  label: string;
  value: string;
  note?: string;
}

export const MethodPanel = ({ snapshot }: MethodPanelProps) => {
  const metrics: MetricItem[] = [];
  if (snapshot.downloadMbps !== null) {
    metrics.push({
      label: '下载',
      value: formatMetricValue(snapshot.downloadMbps, 'Mbps'),
      note: snapshot.annotations.download,
    });
  }
  if (snapshot.uploadMbps !== null) {
    metrics.push({
      label: '上传',
      value: formatMetricValue(snapshot.uploadMbps, 'Mbps'),
      note: snapshot.annotations.upload,
    });
  }
  if (snapshot.rttMs !== null) {
    metrics.push({
      label: 'RTT',
      value: formatMetricValue(snapshot.rttMs, 'ms'),
      note: snapshot.annotations.rtt,
    });
  }
  if (snapshot.jitterMs !== null) {
    metrics.push({
      label: '抖动',
      value: formatMetricValue(snapshot.jitterMs, 'ms'),
      note: snapshot.annotations.jitter,
    });
  }
  if (snapshot.packetLossPercent !== null) {
    metrics.push({
      label: '丢包',
      value: formatMetricValue(snapshot.packetLossPercent, '%'),
      note: snapshot.annotations.packetLoss,
    });
  }

  const isActiveStatus =
    snapshot.status === 'running' ||
    snapshot.status === 'initializing' ||
    snapshot.status === 'paused';

  return (
    <div
      className={`bnml-card flex flex-col gap-3 p-4 transition-colors ${
        isActiveStatus ? 'border-[#f8c69a]' : ''
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="bnml-mono rounded-md border border-[#d4d4d0] bg-[#fafaf9] px-1.5 py-0.5 text-[11px] font-semibold text-[#4a4a45]">
            {snapshot.methodId}
          </span>
          <span
            className={`rounded-md border px-1.5 py-0.5 text-[10px] font-medium ${CATEGORY_STYLES[snapshot.category]}`}
          >
            {snapshot.categoryLabel}
          </span>
        </div>
        <StatusBadge status={snapshot.status} />
      </div>

      <div>
        <h3 className="text-sm font-semibold text-[#1d1d1b]">{snapshot.name}</h3>
        <p className="mt-0.5 flex items-center gap-1 text-[11px] text-[#73736c]">
          <Radio className="h-3 w-3" />
          {snapshot.semanticLabel}
        </p>
      </div>

      {metrics.length > 0 ? (
        <div className="grid grid-cols-2 gap-2">
          {metrics.slice(0, 4).map((item) => (
            <div
              key={item.label}
              className="rounded-lg border border-[#e3e3df] bg-[#fafaf9] px-2.5 py-2"
            >
              <p className="text-[10px] text-[#73736c]">{item.label}</p>
              <p className="bnml-mono mt-0.5 text-sm font-medium text-[#1d1d1b]">{item.value}</p>
              {item.note ? <p className="mt-0.5 truncate text-[10px] text-[#8c8c85]">{item.note}</p> : null}
            </div>
          ))}
        </div>
      ) : (
        <div className="rounded-lg border border-dashed border-[#e3e3df] bg-[#fafaf9] px-2.5 py-2 text-xs text-[#8c8c85]">
          {snapshot.annotations.status ?? '等待数据'}
        </div>
      )}

      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-[#e3e3df] pt-2.5 text-[11px] text-[#73736c]">
        <div className="flex flex-wrap items-center gap-1.5">
          {snapshot.stats.effectiveType ? (
            <span className="bnml-chip">effectiveType: {snapshot.stats.effectiveType}</span>
          ) : null}
          {snapshot.stats.saveData !== null && snapshot.stats.saveData !== undefined ? (
            <span className="bnml-chip">省流：{snapshot.stats.saveData ? '开启' : '关闭'}</span>
          ) : null}
          {snapshot.stats.supported === false ? (
            <span className="bnml-chip border-[#fde68a] text-[#92400e]">API 不支持</span>
          ) : null}
          {snapshot.stats.currentlyStalled ? (
            <span className="bnml-chip border-[#fecaca] text-[#b91c1c]">上传停滞中</span>
          ) : null}
          {snapshot.annotations.status && metrics.length > 0 ? (
            <span>{snapshot.annotations.status}</span>
          ) : null}
        </div>
        <div className="flex items-center gap-2 whitespace-nowrap">
          <span>样本 {snapshot.sampleCount}</span>
          {snapshot.errorCount > 0 ? (
            <span className="flex items-center gap-1 text-[#dc2626]">
              <AlertTriangle className="h-3 w-3" />
              {snapshot.errorCount}
            </span>
          ) : null}
        </div>
      </div>
    </div>
  );
};
