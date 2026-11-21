import {
  mockSaveDocumentFetch,
  type SaveApiConfig,
  type SaveCallbacks,
  type SavePayload,
  type SaveResult,
} from '../../common/mock-api';
import type { StreamLogger } from '../../utils/logger';

export type SaveConcurrencyStrategy = 'concatMap' | 'switchMap' | 'mergeMap';

export interface AutoSaveHooks {
  getApiConfig: () => SaveApiConfig;
  consumeFailFlag: () => boolean;
  getPeriodicMs: () => number;
  getStrategy: () => SaveConcurrencyStrategy;
  getNextPayload: (source: SavePayload['triggerSource']) => SavePayload;
  onQueued: (payload: SavePayload) => void;
  onDebounceSchedule: () => void;
  onDebounceCancel: () => void;
  onPeriodicWindowActive: (active: boolean) => void;
  onSaveSuccess: (result: SaveResult) => void;
  onSaveError: (payload: SavePayload, message: string) => void;
  saveCallbacks: SaveCallbacks;
  logger: StreamLogger;
}

export function mountNativeAutoSave(
  editor: HTMLTextAreaElement,
  saveBtn: HTMLButtonElement,
  hooks: AutoSaveHooks,
): () => void {
  let debounceTimer: number | undefined;
  let periodicTimer: number | undefined;
  let isSaving = false;
  let destroyed = false;
  const queue: SavePayload[] = [];

  const flushQueue = async () => {
    if (destroyed || isSaving || queue.length === 0) return;
    isSaving = true;
    const task = queue.shift()!;

    try {
      const result = await mockSaveDocumentFetch(
        task,
        hooks.getApiConfig,
        hooks.consumeFailFlag,
        undefined,
        hooks.saveCallbacks,
      );
      if (!destroyed) {
        hooks.onSaveSuccess(result);
      }
    } catch (err: unknown) {
      if (!destroyed) {
        const msg = err instanceof Error ? err.message : '保存失败';
        hooks.onSaveError(task, msg);
      }
    } finally {
      isSaving = false;
      if (!destroyed && queue.length > 0) {
        void flushQueue();
      }
    }
  };

  const enqueueSave = (source: SavePayload['triggerSource']) => {
    if (destroyed) return;
    const payload = hooks.getNextPayload(source);
    hooks.onQueued(payload);
    queue.push(payload);
    hooks.logger.log('NATIVE', `触发保存 [${source}] -> 加入手动队列 (队列长度: ${queue.length})`, 'info');
    void flushQueue();
  };

  const onInput = () => {
    if (destroyed) return;
    if (debounceTimer !== undefined) {
      window.clearTimeout(debounceTimer);
    }
    hooks.onDebounceSchedule();

    debounceTimer = window.setTimeout(() => {
      debounceTimer = undefined;
      hooks.onDebounceCancel();
      if (periodicTimer !== undefined) {
        window.clearTimeout(periodicTimer);
        periodicTimer = undefined;
        hooks.onPeriodicWindowActive(false);
      }
      enqueueSave('debounce');
    }, 2000);

    if (periodicTimer === undefined) {
      hooks.onPeriodicWindowActive(true);
      periodicTimer = window.setTimeout(() => {
        periodicTimer = undefined;
        hooks.onPeriodicWindowActive(false);
        enqueueSave('periodic');
      }, hooks.getPeriodicMs());
    }
  };

  const onManualSave = () => {
    if (destroyed) return;
    if (debounceTimer !== undefined) {
      window.clearTimeout(debounceTimer);
      debounceTimer = undefined;
      hooks.onDebounceCancel();
    }
    enqueueSave('manual');
  };

  editor.addEventListener('input', onInput);
  saveBtn.addEventListener('click', onManualSave);
  hooks.logger.log('NATIVE', '已启动原生自动保存（双定时器 + 手动队列）', 'info');

  return () => {
    destroyed = true;
    if (debounceTimer !== undefined) window.clearTimeout(debounceTimer);
    if (periodicTimer !== undefined) window.clearTimeout(periodicTimer);
    hooks.onDebounceCancel();
    hooks.onPeriodicWindowActive(false);
    editor.removeEventListener('input', onInput);
    saveBtn.removeEventListener('click', onManualSave);
    hooks.logger.log('SYSTEM', '原生自动保存实例已清理', 'warn');
  };
}
