import {
  EMPTY,
  auditTime,
  catchError,
  concatMap,
  debounceTime,
  fromEvent,
  map,
  merge,
  mergeMap,
  switchMap,
  tap,
} from 'rxjs';
import { mockSaveDocument$, type SavePayload } from '../../common/mock-api';
import type { AutoSaveHooks } from './native';

export function mountRxjsAutoSave(
  editor: HTMLTextAreaElement,
  saveBtn: HTMLButtonElement,
  hooks: AutoSaveHooks,
): () => void {
  const edit$ = fromEvent(editor, 'input').pipe(
    tap(() => {
      hooks.onDebounceSchedule();
      hooks.onPeriodicWindowActive(true);
    }),
  );

  const debounceSave$ = edit$.pipe(
    debounceTime(2000),
    tap(() => {
      hooks.onDebounceCancel();
    }),
    map(() => 'debounce' as const),
  );

  const periodicSave$ = edit$.pipe(
    auditTime(hooks.getPeriodicMs()),
    tap(() => {
      hooks.onPeriodicWindowActive(false);
    }),
    map(() => 'periodic' as const),
  );

  const manualSave$ = fromEvent(saveBtn, 'click').pipe(
    tap(() => {
      hooks.onDebounceCancel();
    }),
    map(() => 'manual' as const),
  );

  const saveTrigger$ = merge(debounceSave$, periodicSave$, manualSave$).pipe(
    map((source) => hooks.getNextPayload(source)),
    tap((payload) => {
      hooks.onQueued(payload);
      hooks.logger.log(
        'RXJS',
        `merge() 收到保存任务 #${payload.taskId} [来源: ${payload.triggerSource}] -> 进入 ${hooks.getStrategy()}`,
        'info',
      );
    }),
  );

  const executeSave = (payload: SavePayload) =>
    mockSaveDocument$(payload, hooks.getApiConfig, hooks.consumeFailFlag, hooks.saveCallbacks).pipe(
      catchError((err: unknown) => {
        const msg = err instanceof Error ? err.message : '保存失败';
        hooks.onSaveError(payload, msg);
        hooks.logger.log(
          'RXJS',
          `catchError() 返回 EMPTY，任务 #${payload.taskId} 失败但自动保存流保持存活`,
          'warn',
        );
        return EMPTY;
      }),
    );

  const strategy = hooks.getStrategy();
  const mapped$ =
    strategy === 'switchMap'
      ? saveTrigger$.pipe(switchMap(executeSave))
      : strategy === 'mergeMap'
        ? saveTrigger$.pipe(mergeMap(executeSave))
        : saveTrigger$.pipe(concatMap(executeSave));

  const subscription = mapped$.subscribe({
    next: (result) => {
      hooks.onSaveSuccess(result);
    },
  });

  hooks.logger.log('RXJS', `已建立自动保存流 (并发策略: ${strategy})`, 'info');

  return () => {
    subscription.unsubscribe();
    hooks.onDebounceCancel();
    hooks.onPeriodicWindowActive(false);
    hooks.logger.log('SYSTEM', '调用 saveSubscription.unsubscribe()，清理编辑器自动保存监听与定时器', 'warn');
  };
}
