import { escapeHtml, formatTimestamp } from './dom';

export type LogLevel = 'info' | 'success' | 'warn' | 'error' | 'muted';
export type LogSource = 'NATIVE' | 'RXJS' | 'API' | 'WS' | 'OBSERVER' | 'SYSTEM';

export interface LogEntry {
  id: number;
  time: string;
  source: LogSource;
  level: LogLevel;
  message: string;
  detail?: string;
}

export class StreamLogger {
  private entries: LogEntry[] = [];
  private seq = 0;
  private listeners = new Set<(entries: LogEntry[]) => void>();
  private readonly maxEntries: number;

  constructor(maxEntries = 80) {
    this.maxEntries = maxEntries;
  }

  log(source: LogSource, message: string, level: LogLevel = 'info', detail?: string): void {
    this.seq += 1;
    const entry: LogEntry = {
      id: this.seq,
      time: formatTimestamp(),
      source,
      level,
      message,
      detail,
    };
    this.entries = [entry, ...this.entries].slice(0, this.maxEntries);
    this.notify();
  }

  clear(): void {
    this.entries = [];
    this.notify();
  }

  getEntries(): LogEntry[] {
    return this.entries;
  }

  subscribe(listener: (entries: LogEntry[]) => void): () => void {
    this.listeners.add(listener);
    listener(this.entries);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    for (const listener of this.listeners) {
      listener(this.entries);
    }
  }
}

const sourceColorMap: Record<LogSource, string> = {
  NATIVE: 'text-sky-700',
  RXJS: 'text-rose-700',
  API: 'text-amber-700',
  WS: 'text-indigo-700',
  OBSERVER: 'text-emerald-700',
  SYSTEM: 'text-slate-600',
};

const levelRowClassMap: Record<LogLevel, string> = {
  info: 'text-slate-700',
  success: 'text-emerald-800 bg-emerald-50/50',
  warn: 'text-amber-800 bg-amber-50/50',
  error: 'text-red-800 bg-red-50/60',
  muted: 'text-slate-400',
};

export function renderLogList(container: HTMLElement, entries: LogEntry[]): void {
  if (entries.length === 0) {
    container.innerHTML = `
      <div class="py-8 text-center text-xs text-slate-400">
        暂无运行日志 · 触发左侧交互后将实时记录数据流事件
      </div>
    `;
    return;
  }

  container.innerHTML = entries
    .map((entry) => {
      const srcClass = sourceColorMap[entry.source];
      const rowClass = levelRowClassMap[entry.level];
      const detailHtml = entry.detail
        ? `<span class="text-slate-400 ml-1.5">${escapeHtml(entry.detail)}</span>`
        : '';

      return `
        <div class="flex items-start gap-2.5 px-3 py-1.5 border-b border-slate-100 text-xs font-mono leading-relaxed ${rowClass}">
          <span class="text-slate-400 shrink-0 tabular-nums">${entry.time}</span>
          <span class="font-semibold shrink-0 w-16 ${srcClass}">${entry.source}</span>
          <span class="min-w-0 break-words flex-1">${escapeHtml(entry.message)}${detailHtml}</span>
        </div>
      `;
    })
    .join('');
}
