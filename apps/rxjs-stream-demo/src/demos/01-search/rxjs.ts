import {
  catchError,
  debounceTime,
  distinctUntilChanged,
  filter,
  fromEvent,
  map,
  of,
  switchMap,
  tap,
} from 'rxjs';
import { mockSearch$, type SearchResponse } from '../../common/mock-api';
import type { SearchEngineHooks } from './native';

export function mountRxjsSearch(
  input: HTMLInputElement,
  hooks: SearchEngineHooks,
): () => void {
  const search$ = fromEvent(input, 'input').pipe(
    map((event) => (event.target as HTMLInputElement).value.trim()),
    tap((keyword) => {
      if (!keyword) {
        hooks.onEmpty();
        hooks.onDebounceCancel();
        hooks.logger.log('RXJS', 'filter() 拦截空关键词', 'muted');
      } else {
        hooks.onDebounceStart(keyword);
      }
    }),
    filter((keyword) => keyword.length > 0),
    debounceTime(500),
    tap((keyword) => {
      hooks.onDebounceCancel();
      hooks.logger.log('RXJS', `debounceTime(500) 通过 "${keyword}"`, 'info');
    }),
    distinctUntilChanged(),
    tap((keyword) => {
      hooks.logger.log('RXJS', `distinctUntilChanged() 确认新关键词 "${keyword}"`, 'info');
      hooks.onLoadingChange(true, keyword);
    }),
    switchMap((keyword) =>
      mockSearch$(keyword, hooks.getConfig(), hooks.requestCallbacks).pipe(
        catchError((err: unknown) => {
          const msg = err instanceof Error ? err.message : '未知错误';
          hooks.onError(keyword, msg);
          hooks.logger.log('RXJS', `catchError() 捕获错误并回退空结果，主流保持存活`, 'warn');
          return of<SearchResponse | null>(null);
        }),
      ),
    ),
  );

  const subscription = search$.subscribe({
    next: (response) => {
      if (response) {
        hooks.onLoadingChange(false, response.keyword);
        hooks.onResult(response);
      } else {
        hooks.onLoadingChange(false, '');
      }
    },
  });

  hooks.logger.log('RXJS', '已建立 search$.subscribe() 响应式订阅', 'info');

  return () => {
    subscription.unsubscribe();
    hooks.onDebounceCancel();
    hooks.logger.log('SYSTEM', '调用 subscription.unsubscribe()：自动解绑事件、取消定时器与在途请求', 'warn');
  };
}
