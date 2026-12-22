import { getStatusLabel } from '../utils/format';

interface StatusBadgeProps {
  status: string;
  label?: string;
}

const TONE_CLASSES: Record<string, { wrapper: string; dot: string }> = {
  running: {
    wrapper: 'border-[#bbf7d0] bg-[#ecfdf3] text-[#166534]',
    dot: 'bg-[#16a34a]',
  },
  initializing: {
    wrapper: 'border-[#c7daf5] bg-[#e8f0fb] text-[#0051c3]',
    dot: 'bg-[#0051c3]',
  },
  checking: {
    wrapper: 'border-[#c7daf5] bg-[#e8f0fb] text-[#0051c3]',
    dot: 'bg-[#0051c3]',
  },
  paused: {
    wrapper: 'border-[#fde68a] bg-[#fffbeb] text-[#92400e]',
    dot: 'bg-[#d97706]',
  },
  completed: {
    wrapper: 'border-[#f8c69a] bg-[#fff4e8] text-[#c2410c]',
    dot: 'bg-[#f6821f]',
  },
  stopped: {
    wrapper: 'border-[#dcdcd7] bg-[#f5f5f3] text-[#5f5f59]',
    dot: 'bg-[#9a9a93]',
  },
  idle: {
    wrapper: 'border-[#e3e3df] bg-[#fafaf9] text-[#73736c]',
    dot: 'bg-[#b0b0aa]',
  },
  pending: {
    wrapper: 'border-[#e3e3df] bg-[#fafaf9] text-[#73736c]',
    dot: 'bg-[#b0b0aa]',
  },
  error: {
    wrapper: 'border-[#fecaca] bg-[#fef2f2] text-[#b91c1c]',
    dot: 'bg-[#dc2626]',
  },
  failed: {
    wrapper: 'border-[#fecaca] bg-[#fef2f2] text-[#b91c1c]',
    dot: 'bg-[#dc2626]',
  },
  online: {
    wrapper: 'border-[#bbf7d0] bg-[#ecfdf3] text-[#166534]',
    dot: 'bg-[#16a34a]',
  },
  offline: {
    wrapper: 'border-[#fecaca] bg-[#fef2f2] text-[#b91c1c]',
    dot: 'bg-[#dc2626]',
  },
};

export const StatusBadge = ({ status, label }: StatusBadgeProps) => {
  const tone = TONE_CLASSES[status] ?? TONE_CLASSES.idle;
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border px-2 py-0.5 text-[11px] font-medium ${tone.wrapper}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${tone.dot}`} />
      {label ?? getStatusLabel(status)}
    </span>
  );
};
