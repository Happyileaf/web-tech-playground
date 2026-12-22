import type { ReactNode } from 'react';

type MetricTone = 'cyan' | 'emerald' | 'violet' | 'amber' | 'rose' | 'slate';

interface MetricCardProps {
  title: string;
  value: string;
  unit?: string;
  subtitle?: string;
  hint?: string;
  icon?: ReactNode;
  tone?: MetricTone;
  tag?: string;
}

const TONE_STYLES: Record<MetricTone, { icon: string }> = {
  cyan: {
    icon: 'border-[#f8c69a] bg-[#fff4e8] text-[#c2410c]',
  },
  emerald: {
    icon: 'border-[#bbf7d0] bg-[#ecfdf3] text-[#166534]',
  },
  violet: {
    icon: 'border-[#c7daf5] bg-[#e8f0fb] text-[#0051c3]',
  },
  amber: {
    icon: 'border-[#fde68a] bg-[#fffbeb] text-[#92400e]',
  },
  rose: {
    icon: 'border-[#fecaca] bg-[#fef2f2] text-[#b91c1c]',
  },
  slate: {
    icon: 'border-[#e3e3df] bg-[#fafaf9] text-[#5f5f59]',
  },
};

export const MetricCard = ({
  title,
  value,
  unit,
  subtitle,
  hint,
  icon,
  tone = 'slate',
  tag,
}: MetricCardProps) => {
  const styles = TONE_STYLES[tone];
  return (
    <div className="bnml-card p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          {icon ? (
            <span
              className={`flex h-8 w-8 items-center justify-center rounded-md border ${styles.icon}`}
            >
              {icon}
            </span>
          ) : null}
          <div>
            <p className="text-xs font-medium text-[#5f5f59]">{title}</p>
            {tag ? <p className="mt-0.5 text-[10px] text-[#8c8c85]">{tag}</p> : null}
          </div>
        </div>
      </div>
      <div className="mt-4 flex items-baseline gap-1.5">
        <span className="bnml-mono text-3xl font-semibold tracking-tight text-[#1d1d1b]">
          {value}
        </span>
        {unit ? <span className="text-xs text-[#73736c]">{unit}</span> : null}
      </div>
      {subtitle ? <p className="mt-2 text-xs text-[#5f5f59]">{subtitle}</p> : null}
      {hint ? <p className="mt-1 text-[11px] text-[#8c8c85]">{hint}</p> : null}
    </div>
  );
};
