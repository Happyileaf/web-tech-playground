import {
  mockSearchFetch,
  type MockRequestCallbacks,
  type SearchRequestConfig,
  type SearchResponse,
} from '../../common/mock-api';
import type { StreamLogger } from '../../utils/logger';

export interface SearchEngineHooks {
  getConfig: () => SearchRequestConfig;
  getUseNativeAbort: () => boolean;
  onLoadingChange: (loading: boolean, keyword: string) => void;
  onResult: (response: SearchResponse) => void;
  onError: (keyword: string, message: string) => void;
  onEmpty: () => void;
  onDebounceStart: (keyword: string) => void;
  onDebounceCancel: () => void;
  requestCallbacks: MockRequestCallbacks;
  logger: StreamLogger;
}

export function mountNativeSearch(
  input: HTMLInputElement,
  hooks: SearchEngineHooks,
): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let controller: AbortController | undefined;
  let destroyed = false;

  const handleInput = (event: Event) => {
    if (destroyed) return;
    const keyword = (event.target as HTMLInputElement).value.trim();

    if (timer !== undefined) {
      clearTimeout(timer);
      hooks.onDebounceCancel();
    }

    if (!keyword) {
      hooks.onEmpty();
      hooks.logger.log('NATIVE', '输入为空，跳过搜索请求', 'muted');
      return;
    }

    hooks.onDebounceStart(keyword);
    hooks.logger.log('NATIVE', `检测到输入 "${keyword}"，重置 500ms 防抖定时器`, 'info');

    timer = window.setTimeout(async () => {
      if (destroyed) return;
      hooks.onDebounceCancel();

      const useAbort = hooks.getUseNativeAbort();
      if (useAbort && controller) {
        controller.abort();
        hooks.logger.log('NATIVE', '手动调用 controller.abort() 中止旧请求', 'warn');
      }

      controller = useAbort ? new AbortController() : undefined;
      hooks.onLoadingChange(true, keyword);

      try {
        const data = await mockSearchFetch(
          keyword,
          hooks.getConfig(),
          controller?.signal,
          hooks.requestCallbacks,
        );
        if (!destroyed) {
          hooks.onLoadingChange(false, keyword);
          hooks.onResult(data);
        }
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        if (!destroyed) {
          hooks.onLoadingChange(false, keyword);
          const msg = err instanceof Error ? err.message : '未知错误';
          hooks.onError(keyword, msg);
        }
      }
    }, 500);
  };

  input.addEventListener('input', handleInput);
  hooks.logger.log('NATIVE', '已绑定原生 input 事件监听与定时器管理', 'info');

  return () => {
    destroyed = true;
    if (timer !== undefined) {
      clearTimeout(timer);
    }
    controller?.abort();
    input.removeEventListener('input', handleInput);
    hooks.onDebounceCancel();
    hooks.logger.log('SYSTEM', '原生搜索实例已清理 (removeEventListener + clearTimeout + abort)', 'warn');
  };
}
