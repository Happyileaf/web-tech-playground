import type { MethodSnapshot } from '../core/data-analysis/summarize';
import type { MethodCategory } from '../core/measurement-model/types';
import { formatMetricValue } from '../utils/format';
import { StatusBadge } from './StatusBadge';

interface ComparisonTableProps {
  snapshots: MethodSnapshot[];
}

const CATEGORY_TAG_STYLES: Record<MethodCategory, string> = {
  active: 'border-[#f8c69a] bg-[#fff4e8] text-[#c2410c]',
  passive: 'border-[#bbf7d0] bg-[#ecfdf3] text-[#166534]',
  native: 'border-[#c7daf5] bg-[#e8f0fb] text-[#0051c3]',
  'third-party': 'border-[#fde68a] bg-[#fffbeb] text-[#92400e]',
};

const MetricCell = ({
  value,
  unit,
  annotation,
}: {
  value: number | null;
  unit: string;
  annotation?: string;
}) => (
  <div>
    <span className="bnml-mono text-sm text-[#1d1d1b]">
      {value === null ? '—' : formatMetricValue(value, unit)}
    </span>
    {value !== null && annotation ? (
      <p className="mt-0.5 text-[11px] text-[#73736c]">{annotation}</p>
    ) : null}
  </div>
);

export const ComparisonTable = ({ snapshots }: ComparisonTableProps) => (
  <div className="overflow-x-auto">
    <table className="bnml-table min-w-[980px]">
      <thead>
        <tr>
          <th>测量方法</th>
          <th>分类</th>
          <th>数据语义</th>
          <th>下载速度</th>
          <th>上传速度</th>
          <th>RTT / 延迟</th>
          <th>状态</th>
          <th>样本 / 异常</th>
        </tr>
      </thead>
      <tbody>
        {snapshots.map((snapshot) => (
          <tr key={snapshot.methodId}>
            <td>
              <div className="flex items-center gap-2">
                <span className="bnml-mono rounded-md border border-[#d4d4d0] bg-[#fafaf9] px-1.5 py-0.5 text-[11px] font-semibold text-[#4a4a45]">
                  {snapshot.methodId}
                </span>
                <div>
                  <p className="text-sm font-medium text-[#1d1d1b]">{snapshot.name}</p>
                  {snapshot.annotations.status && snapshot.category !== 'native' ? (
                    <p className="text-[11px] text-[#73736c]">{snapshot.annotations.status}</p>
                  ) : null}
                </div>
              </div>
            </td>
            <td>
              <span
                className={`rounded-md border px-1.5 py-0.5 text-[10px] font-medium ${CATEGORY_TAG_STYLES[snapshot.category]}`}
              >
                {snapshot.categoryLabel}
              </span>
            </td>
            <td>
              <span className="text-xs text-[#5f5f59]">{snapshot.semanticLabel}</span>
            </td>
            <td>
              <MetricCell
                value={snapshot.downloadMbps}
                unit="Mbps"
                annotation={snapshot.annotations.download}
              />
            </td>
            <td>
              <MetricCell
                value={snapshot.uploadMbps}
                unit="Mbps"
                annotation={snapshot.annotations.upload}
              />
            </td>
            <td>
              <MetricCell
                value={snapshot.rttMs}
                unit="ms"
                annotation={snapshot.annotations.rtt}
              />
            </td>
            <td>
              <div className="space-y-1">
                <StatusBadge status={snapshot.status} />
                {snapshot.annotations.status ? (
                  <p className="text-[11px] text-[#73736c]">{snapshot.annotations.status}</p>
                ) : null}
                {snapshot.stats.failureRatePercent !== null &&
                snapshot.stats.failureRatePercent !== undefined ? (
                  <p className="text-[11px] text-[#73736c]">
                    失败率 {snapshot.stats.failureRatePercent.toFixed(1)}%
                  </p>
                ) : null}
              </div>
            </td>
            <td>
              <span className="bnml-mono text-xs text-[#5f5f59]">
                {snapshot.sampleCount} / {snapshot.errorCount}
              </span>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);
